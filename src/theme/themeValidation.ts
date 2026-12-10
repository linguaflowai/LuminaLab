import { normalizeHex } from './colorUtils';
import {
  COLOR_TOKEN_KEYS,
  THEME_FONT_SCALE_MAX,
  THEME_FONT_SCALE_MIN,
  THEME_FORMAT,
  THEME_JSON_MAX_LENGTH,
  THEME_NAME_MAX_LENGTH,
  THEME_RADIUS_MAX,
  THEME_RADIUS_MIN,
  THEME_VERSION,
  type ColorTokenKey,
  type ThemeColors,
  type ThemeDefinition,
  type ThemeExportFile,
} from './types';

export type ThemeImportErrorCode =
  | 'invalid_json'
  | 'invalid_format'
  | 'unsupported_version'
  | 'invalid_name'
  | 'invalid_color'
  | 'invalid_radius'
  | 'invalid_font_scale'
  | 'too_large';

export class ThemeImportError extends Error {
  readonly code: ThemeImportErrorCode;
  /** Bei invalid_color: der betroffene Farb-Token. */
  readonly detail: ColorTokenKey | undefined;

  constructor(code: ThemeImportErrorCode, detail?: ColorTokenKey) {
    super(`Theme import failed: ${code}${detail !== undefined ? ` (${detail})` : ''}`);
    this.name = 'ThemeImportError';
    this.code = code;
    this.detail = detail;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Prueft einen JSON-Text strikt und liefert ein bereinigtes Theme (nur bekannte Felder). */
export function parseThemeJson(raw: string): ThemeDefinition {
  if (raw.length > THEME_JSON_MAX_LENGTH) {
    throw new ThemeImportError('too_large');
  }
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new ThemeImportError('invalid_json');
  }
  if (!isRecord(data) || data.format !== THEME_FORMAT) {
    throw new ThemeImportError('invalid_format');
  }
  if (data.version !== THEME_VERSION) {
    throw new ThemeImportError('unsupported_version');
  }

  const name = typeof data.name === 'string' ? data.name.trim() : '';
  if (name.length === 0 || name.length > THEME_NAME_MAX_LENGTH) {
    throw new ThemeImportError('invalid_name');
  }

  const rawColors = data.colors;
  if (!isRecord(rawColors)) {
    throw new ThemeImportError('invalid_format');
  }
  const colors = {} as ThemeColors;
  for (const key of COLOR_TOKEN_KEYS) {
    const value = rawColors[key];
    const normalized = typeof value === 'string' ? normalizeHex(value) : null;
    if (normalized === null) {
      throw new ThemeImportError('invalid_color', key);
    }
    colors[key] = normalized;
  }

  const radius = data.radius;
  if (
    typeof radius !== 'number' ||
    !Number.isFinite(radius) ||
    radius < THEME_RADIUS_MIN ||
    radius > THEME_RADIUS_MAX
  ) {
    throw new ThemeImportError('invalid_radius');
  }

  const fontScale = data.fontScale;
  if (
    typeof fontScale !== 'number' ||
    !Number.isFinite(fontScale) ||
    fontScale < THEME_FONT_SCALE_MIN ||
    fontScale > THEME_FONT_SCALE_MAX
  ) {
    throw new ThemeImportError('invalid_font_scale');
  }

  return { name, colors, radius, fontScale };
}

/** Erzeugt den exportierbaren JSON-Text eines Themes. */
export function serializeTheme(theme: ThemeDefinition): string {
  const file: ThemeExportFile = {
    format: THEME_FORMAT,
    version: THEME_VERSION,
    name: theme.name.trim().slice(0, THEME_NAME_MAX_LENGTH) || 'Custom',
    colors: { ...theme.colors },
    radius: theme.radius,
    fontScale: theme.fontScale,
  };
  return JSON.stringify(file, null, 2);
}
