export const COLOR_TOKEN_KEYS = [
  'background',
  'surface',
  'surfaceAlt',
  'border',
  'textPrimary',
  'textSecondary',
  'accent',
  'accentText',
  'success',
  'warning',
  'danger',
] as const;

export type ColorTokenKey = (typeof COLOR_TOKEN_KEYS)[number];

export type ThemeColors = Record<ColorTokenKey, string>;

export interface ThemeDefinition {
  name: string;
  colors: ThemeColors;
  /** Eckenradius in dp. */
  radius: number;
  /** Multiplikator fuer alle Schriftgroessen. */
  fontScale: number;
}

export const THEME_FORMAT = 'luminalab-theme';
export const THEME_VERSION = 1;
export const THEME_NAME_MAX_LENGTH = 40;
export const THEME_RADIUS_MIN = 0;
export const THEME_RADIUS_MAX = 32;
export const THEME_FONT_SCALE_MIN = 0.8;
export const THEME_FONT_SCALE_MAX = 1.4;
export const THEME_JSON_MAX_LENGTH = 20000;

export interface ThemeExportFile extends ThemeDefinition {
  format: typeof THEME_FORMAT;
  version: typeof THEME_VERSION;
}
