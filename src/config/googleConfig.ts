import Constants from 'expo-constants';

/**
 * Feste Weiterleitungsadresse des OAuth-Clients (Typ "Webanwendung").
 * Es ist eine statische Seite auf GitHub Pages (Ordner docs/oauth), die zur App zurueckleitet.
 * Dieser Wert muss in der Google Cloud Console unter "Autorisierte Weiterleitungs-URIs" stehen.
 */
export const OAUTH_REDIRECT_URI = 'https://linguaflowai.github.io/LuminaLab/oauth/';

/** Adresse, auf die die statische Seite zurueckleitet; das Schema luminalab ist in app.json registriert. */
export const APP_RETURN_URI = 'luminalab://oauthredirect';

function readExtra(key: string): string | null {
  const extra = Constants.expoConfig?.extra as Record<string, unknown> | undefined;
  const value = extra?.[key];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

/** Web-Client-ID, die beim Build in diese App-Version eingebaut wurde (oder null). */
export function getBuiltInClientId(): string | null {
  return readExtra('googleWebClientId');
}

/** Client-Secret, falls beim Build eingebaut (oder null). */
export function getBuiltInClientSecret(): string | null {
  return readExtra('googleWebClientSecret');
}
