import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';

import {
  APP_RETURN_URI,
  getBuiltInClientId,
  getBuiltInClientSecret,
  OAUTH_REDIRECT_URI,
} from '../config/googleConfig';
import { parseQuery, PHOTOS_PICKER_SCOPE } from './googlePure';
import { deleteSecret, getSecret, hasSecret, setSecret } from './secureStorage';

WebBrowser.maybeCompleteAuthSession();

export type GoogleAuthErrorCode = 'missing_client_id' | 'cancelled' | 'failed';

export class GoogleAuthError extends Error {
  readonly code: GoogleAuthErrorCode;

  constructor(code: GoogleAuthErrorCode) {
    super(`Google auth failed: ${code}`);
    this.name = 'GoogleAuthError';
    this.code = code;
  }
}

const DISCOVERY: AuthSession.DiscoveryDocument = {
  authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenEndpoint: 'https://oauth2.googleapis.com/token',
  revocationEndpoint: 'https://oauth2.googleapis.com/revoke',
};

const EXPIRY_MARGIN_MS = 60_000;

let cached: { accessToken: string; expiresAt: number } | null = null;

interface ClientConfig {
  clientId: string;
  clientSecret: string | undefined;
}

/** Eigene Eintraege (Experten) haben Vorrang vor den beim Build eingebauten Werten. */
async function resolveClient(): Promise<ClientConfig | null> {
  const clientId = (await getSecret('googleOAuthClientIdWeb')) ?? getBuiltInClientId();
  if (clientId === null) {
    return null;
  }
  const clientSecret = (await getSecret('googleOAuthClientSecretWeb')) ?? getBuiltInClientSecret();
  return { clientId, clientSecret: clientSecret ?? undefined };
}

async function requireClient(): Promise<ClientConfig> {
  const client = await resolveClient();
  if (client === null) {
    throw new GoogleAuthError('missing_client_id');
  }
  return client;
}

/** Ist eine Client-ID verfuegbar (eingebaut oder selbst eingetragen)? */
export async function hasGoogleClientId(): Promise<boolean> {
  try {
    return (await resolveClient()) !== null;
  } catch {
    return getBuiltInClientId() !== null;
  }
}

function remember(response: AuthSession.TokenResponse): string {
  const lifetimeSeconds = response.expiresIn ?? 3600;
  cached = { accessToken: response.accessToken, expiresAt: Date.now() + lifetimeSeconds * 1000 };
  return response.accessToken;
}

async function authorize(client: ClientConfig): Promise<string> {
  const request = new AuthSession.AuthRequest({
    clientId: client.clientId,
    redirectUri: OAUTH_REDIRECT_URI,
    scopes: [PHOTOS_PICKER_SCOPE],
    responseType: AuthSession.ResponseType.Code,
    usePKCE: true,
    extraParams: { access_type: 'offline', prompt: 'consent' },
  });

  const authUrl = await request.makeAuthUrlAsync(DISCOVERY);
  // Die feste Weiterleitungsseite (GitHub Pages) leitet nach der Anmeldung zu APP_RETURN_URI zurueck
  const result = await WebBrowser.openAuthSessionAsync(authUrl, APP_RETURN_URI);
  if (result.type === 'cancel' || result.type === 'dismiss') {
    throw new GoogleAuthError('cancelled');
  }
  if (result.type !== 'success') {
    throw new GoogleAuthError('failed');
  }

  const params = parseQuery(result.url);
  if (params.error !== undefined) {
    throw new GoogleAuthError(params.error === 'access_denied' ? 'cancelled' : 'failed');
  }
  const code = params.code;
  const verifier = request.codeVerifier;
  if (code === undefined || code.length === 0 || verifier === undefined || params.state !== request.state) {
    throw new GoogleAuthError('failed');
  }

  let tokens: AuthSession.TokenResponse;
  try {
    tokens = await AuthSession.exchangeCodeAsync(
      {
        clientId: client.clientId,
        clientSecret: client.clientSecret,
        code,
        redirectUri: OAUTH_REDIRECT_URI,
        extraParams: { code_verifier: verifier },
      },
      DISCOVERY,
    );
  } catch {
    throw new GoogleAuthError('failed');
  }
  if (tokens.refreshToken !== undefined) {
    await setSecret('googleRefreshToken', tokens.refreshToken);
  }
  return remember(tokens);
}

async function refresh(client: ClientConfig, refreshToken: string): Promise<string | null> {
  try {
    const tokens = await AuthSession.refreshAsync(
      { clientId: client.clientId, clientSecret: client.clientSecret, refreshToken },
      DISCOVERY,
    );
    if (tokens.refreshToken !== undefined && tokens.refreshToken !== refreshToken) {
      await setSecret('googleRefreshToken', tokens.refreshToken);
    }
    return remember(tokens);
  } catch {
    await deleteSecret('googleRefreshToken');
    return null;
  }
}

/** Liefert ein gueltiges Zugriffstoken: aus dem Speicher, per Refresh-Token oder per Anmeldung. */
export async function getAccessToken(): Promise<string> {
  if (cached !== null && cached.expiresAt - EXPIRY_MARGIN_MS > Date.now()) {
    return cached.accessToken;
  }
  const client = await requireClient();
  const refreshToken = await getSecret('googleRefreshToken');
  if (refreshToken !== null) {
    const renewed = await refresh(client, refreshToken);
    if (renewed !== null) {
      return renewed;
    }
  }
  return authorize(client);
}

export function isGoogleConnected(): Promise<boolean> {
  return hasSecret('googleRefreshToken');
}

/** Trennt das Google-Konto: Token widerrufen (best effort) und lokal loeschen. */
export async function disconnectGoogle(): Promise<void> {
  const refreshToken = await getSecret('googleRefreshToken');
  const client = await resolveClient();
  cached = null;
  if (refreshToken !== null && client !== null) {
    try {
      await AuthSession.revokeAsync({ token: refreshToken, clientId: client.clientId }, DISCOVERY);
    } catch {
      // Lokales Loeschen genuegt, falls das Widerrufen scheitert
    }
  }
  await deleteSecret('googleRefreshToken');
}
