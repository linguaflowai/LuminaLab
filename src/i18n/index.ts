import AsyncStorage from '@react-native-async-storage/async-storage';
import i18n from 'i18next';
import { getLocales } from 'expo-localization';
import { I18nManager } from 'react-native';
import { initReactI18next } from 'react-i18next';

import { FALLBACK_LANGUAGE, isRtlLanguage, isSupportedLanguage } from './languages';
import { resources } from './locales';

export type LanguagePreference = 'system' | string;

const STORAGE_KEY = 'luminalab.language.v1';

const LANGUAGE_ALIASES: Readonly<Record<string, string>> = {
  no: 'nb',
  nn: 'nb',
  tl: 'fil',
  iw: 'he',
  in: 'id',
};

function matchLocale(
  languageCode: string | null,
  scriptCode: string | null | undefined,
  regionCode: string | null,
): string | null {
  const lower = (languageCode ?? '').toLowerCase();
  const base = LANGUAGE_ALIASES[lower] ?? lower;
  if (base === 'zh') {
    const traditional =
      scriptCode === 'Hant' || ['TW', 'HK', 'MO'].includes((regionCode ?? '').toUpperCase());
    return traditional ? 'zh-Hant' : 'zh';
  }
  return isSupportedLanguage(base) ? base : null;
}

/** Ermittelt die erste unterstuetzte Sprache aus der Systemsprachenliste des Geraets. */
export function detectSystemLanguage(): string {
  try {
    for (const locale of getLocales()) {
      const match = matchLocale(locale.languageCode, locale.languageScriptCode, locale.regionCode);
      if (match !== null) {
        return match;
      }
    }
  } catch {
    // Fallback unten
  }
  return FALLBACK_LANGUAGE;
}

export function resolveLanguageCode(preference: LanguagePreference): string {
  if (preference === 'system') {
    return detectSystemLanguage();
  }
  return isSupportedLanguage(preference) ? preference : detectSystemLanguage();
}

export async function getLanguagePreference(): Promise<LanguagePreference> {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    if (stored !== null && (stored === 'system' || isSupportedLanguage(stored))) {
      return stored;
    }
  } catch {
    // Standard unten
  }
  return 'system';
}

/** Setzt die Layout-Richtung. Gibt true zurueck, wenn ein App-Neustart noetig ist. */
function applyDirection(code: string): boolean {
  const rtl = isRtlLanguage(code);
  I18nManager.allowRTL(true);
  if (I18nManager.isRTL !== rtl) {
    I18nManager.forceRTL(rtl);
    return true;
  }
  return false;
}

export async function initI18n(): Promise<void> {
  if (i18n.isInitialized) {
    return;
  }
  const preference = await getLanguagePreference();
  const code = resolveLanguageCode(preference);
  await i18n.use(initReactI18next).init({
    resources,
    lng: code,
    fallbackLng: FALLBACK_LANGUAGE,
    interpolation: { escapeValue: false },
    returnNull: false,
    react: { useSuspense: false },
  });
  applyDirection(code);
}

export async function setLanguagePreference(
  preference: LanguagePreference,
): Promise<{ code: string; restartRequired: boolean }> {
  const code = resolveLanguageCode(preference);
  try {
    await AsyncStorage.setItem(STORAGE_KEY, preference);
  } catch {
    // Die Sprache wird trotzdem fuer die laufende Sitzung gesetzt
  }
  await i18n.changeLanguage(code);
  const restartRequired = applyDirection(code);
  return { code, restartRequired };
}

export default i18n;
