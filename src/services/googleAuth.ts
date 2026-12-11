import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

import { APP_INFO } from '../config/appInfo';
import { buildRedirectUri, PHOTOS_PICKER_SCOPE } from './googlePure';
import { deleteSecret, getSecret, hasSecret, setSecret, type SecretName } from './secureStorage';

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

function clientIdSecretName(): SecretName {
  return Platform.OS === 'ios' ? 'googleOAuthClientIdIos' : 'googleOAuthClientIdAndroid';
}

async function requireClientId(): Promise<string> {
  const clientId = await getSecret(clientIdSecretName());
  if (clientId === null) {
    throw new GoogleAuthError('missing_client_id');
  }
  return clientId;
}

function remember(response: AuthSession.TokenResponse): string {
  const lifetimeSeconds = response.expiresIn ?? 3600;
  cached = { accessToken: response.accessToken, expiresAt: Date.now() + lifetimeSeconds * 1000 };
  return response.accessToken;
}

async function authorize(clientId: string): Promise<string> {
  const redirectUri = buildRedirectUri(Platform.OS, APP_INFO.identifier, clientId);
  const request = new AuthSession.AuthRequest({
    clientId,
    redirectUri,
    scopes: [PHOTOS_PICKER_SCOPE],
    responseType: AuthSession.ResponseType.Code,
    usePKCE: true,
    extraParams: { access_type: 'offline', prompt: 'consent' },
  });

  const result = await request.promptAsync(DISCOVERY);
  if (result.type === 'cancel' || result.type === 'dismiss') {
    throw new GoogleAuthError('cancelled');
  }
  if (result.type !== 'success') {
    throw new GoogleAuthError('failed');
  }
  const code = result.params.code;
  const verifier = request.codeVerifier;
  if (typeof code !== 'string' || code.length === 0 || verifier === undefined) {
    throw new GoogleAuthError('failed');
  }

  let tokens: AuthSession.TokenResponse;
  try {
    tokens = await AuthSession.exchangeCodeAsync(
      { clientId, code, redirectUri, extraParams: { code_verifier: verifier } },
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

async function refresh(clientId: string, refreshToken: string): Promise<string | null> {
  try {
    const tokens = await AuthSession.refreshAsync({ clientId, refreshToken }, DISCOVERY);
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
  const clientId = await requireClientId();
  const refreshToken = await getSecret('googleRefreshToken');
  if (refreshToken !== null) {
    const renewed = await refresh(clientId, refreshToken);
    if (renewed !== null) {
      return renewed;
    }
  }
  return authorize(clientId);
}

export function isGoogleConnected(): Promise<boolean> {
  return hasSecret('googleRefreshToken');
}

/** Trennt das Google-Konto: Token widerrufen (best effort) und lokal loeschen. */
export async function disconnectGoogle(): Promise<void> {
  const refreshToken = await getSecret('googleRefreshToken');
  const clientId = await getSecret(clientIdSecretName());
  cached = null;
  if (refreshToken !== null && clientId !== null) {
    try {
      await AuthSession.revokeAsync({ token: refreshToken, clientId }, DISCOVERY);
    } catch {
      // Lokales Loeschen genuegt, falls das Widerrufen scheitert
    }
  }
  await deleteSecret('googleRefreshToken');
}
