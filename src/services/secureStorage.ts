import * as SecureStore from 'expo-secure-store';

/**
 * Zentrale, ausschliessliche Ablage fuer alle Geheimnisse der Nutzer
 * (BYOK-API-Schluessel und Google-OAuth-Client-IDs).
 *
 * Alle Werte werden ueber expo-secure-store gespeichert:
 * - iOS: Keychain (hier mit WHEN_UNLOCKED_THIS_DEVICE_ONLY, kein iCloud-/Backup-Transfer)
 * - Android: Verschluesselung mit einem Schluessel aus dem Android Keystore
 *   (hardwaregestuetzt, soweit das Geraet TEE bzw. StrongBox bereitstellt)
 *
 * Geheimnisse duerfen niemals in AsyncStorage, SQLite, Logs oder JSON-Exporten landen.
 */

export const SECRET_KEYS = {
  geminiApiKey: 'gemini_api_key',
  openaiApiKey: 'openai_api_key',
  googleOAuthClientIdAndroid: 'google_oauth_client_id_android',
  googleOAuthClientIdIos: 'google_oauth_client_id_ios',
  googleOAuthClientIdWeb: 'google_oauth_client_id_web',
  googleOAuthClientSecretWeb: 'google_oauth_client_secret_web',
  googleRefreshToken: 'google_refresh_token',
} as const;

export type SecretName = keyof typeof SECRET_KEYS;

export const SECRET_NAMES = Object.keys(SECRET_KEYS) as SecretName[];

const KEY_PREFIX = 'luminalab.secret.';
const KEYCHAIN_SERVICE = 'com.luminalab.app.secrets';
/** Konservative Obergrenze, da SecureStore fuer sehr grosse Werte plattformabhaengig fehlschlagen kann. */
export const MAX_SECRET_LENGTH = 2048;

export type SecureStorageErrorCode =
  | 'unavailable'
  | 'too_long'
  | 'invalid_value'
  | 'read_failed'
  | 'write_failed'
  | 'delete_failed';

export class SecureStorageError extends Error {
  readonly code: SecureStorageErrorCode;
  readonly originalError: unknown;

  constructor(code: SecureStorageErrorCode, message: string, originalError?: unknown) {
    super(message);
    this.name = 'SecureStorageError';
    this.code = code;
    this.originalError = originalError;
  }
}

const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainService: KEYCHAIN_SERVICE,
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

function storageKey(name: SecretName): string {
  return `${KEY_PREFIX}${SECRET_KEYS[name]}`;
}

export async function isSecureStorageAvailable(): Promise<boolean> {
  try {
    return await SecureStore.isAvailableAsync();
  } catch {
    return false;
  }
}

/** Speichert ein Geheimnis. Ein leerer Wert loescht den Eintrag. */
export async function setSecret(name: SecretName, value: string): Promise<void> {
  const cleaned = value.trim();
  if (cleaned.length === 0) {
    await deleteSecret(name);
    return;
  }
  if (/\s/.test(cleaned)) {
    throw new SecureStorageError('invalid_value', 'Secret must not contain whitespace.');
  }
  if (cleaned.length > MAX_SECRET_LENGTH) {
    throw new SecureStorageError('too_long', `Secret exceeds ${MAX_SECRET_LENGTH} characters.`);
  }
  if (!(await isSecureStorageAvailable())) {
    throw new SecureStorageError('unavailable', 'Secure storage is not available on this device.');
  }
  try {
    await SecureStore.setItemAsync(storageKey(name), cleaned, OPTIONS);
  } catch (error) {
    throw new SecureStorageError('write_failed', 'Secret could not be written.', error);
  }
}

/** Liest ein Geheimnis. Liefert null, wenn keines gespeichert ist. */
export async function getSecret(name: SecretName): Promise<string | null> {
  try {
    const value = await SecureStore.getItemAsync(storageKey(name), OPTIONS);
    return value !== null && value.length > 0 ? value : null;
  } catch (error) {
    throw new SecureStorageError('read_failed', 'Secret could not be read.', error);
  }
}

export async function hasSecret(name: SecretName): Promise<boolean> {
  return (await getSecret(name)) !== null;
}

export async function deleteSecret(name: SecretName): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(storageKey(name), OPTIONS);
  } catch (error) {
    throw new SecureStorageError('delete_failed', 'Secret could not be deleted.', error);
  }
}

export async function deleteAllSecrets(): Promise<void> {
  for (const name of SECRET_NAMES) {
    await deleteSecret(name);
  }
}

/** Maskiert ein Geheimnis fuer die Anzeige (nur die letzten vier Zeichen bleiben sichtbar). */
export function maskSecret(value: string): string {
  if (value.length <= 8) {
    return '\u2022\u2022\u2022\u2022';
  }
  return `\u2022\u2022\u2022\u2022${value.slice(-4)}`;
}

/** Formale Plausibilitaetspruefung einer Google-OAuth-Client-ID (keine Online-Validierung). */
export function isPlausibleGoogleClientId(value: string): boolean {
  return /^[0-9]+-[a-z0-9_]+\.apps\.googleusercontent\.com$/i.test(value.trim());
}
