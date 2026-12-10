import raw from './languages.json';

export interface LanguageInfo {
  readonly code: string;
  readonly name: string;
  readonly native: string;
  readonly rtl: boolean;
}

export const LANGUAGES: readonly LanguageInfo[] = raw;
export const SOURCE_LANGUAGE = 'en';
export const FALLBACK_LANGUAGE = 'en';

const CODES: ReadonlySet<string> = new Set(LANGUAGES.map((language) => language.code));

export function isSupportedLanguage(code: string): boolean {
  return CODES.has(code);
}

export function isRtlLanguage(code: string): boolean {
  return LANGUAGES.find((language) => language.code === code)?.rtl ?? false;
}

export function findLanguage(code: string): LanguageInfo | undefined {
  return LANGUAGES.find((language) => language.code === code);
}
