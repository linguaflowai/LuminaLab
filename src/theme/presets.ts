import type { ThemeDefinition } from './types';

export type PresetId = 'dark' | 'light' | 'amoled';

export const PRESET_IDS: readonly PresetId[] = ['dark', 'light', 'amoled'];

/** Standard-Dunkelthema, uebernommen aus der Sprachlern-App (Hintergrund entspricht dem Icon-Hintergrund). */
export const DARK_THEME: ThemeDefinition = {
  name: 'LuminaLab Dark',
  colors: {
    background: '#050914',
    surface: '#0B1426',
    surfaceAlt: '#1A2233',
    border: '#13314A',
    textPrimary: '#FFFFFF',
    textSecondary: '#94A3B8',
    accent: '#10D9A5',
    accentText: '#0D1626',
    success: '#10D9A5',
    warning: '#F59E0B',
    danger: '#EF4444',
  },
  radius: 12,
  fontScale: 1,
};

/** Standard-Hellthema, uebernommen aus der Sprachlern-App. */
export const LIGHT_THEME: ThemeDefinition = {
  name: 'LuminaLab Light',
  colors: {
    background: '#F2F5FA',
    surface: '#FFFFFF',
    surfaceAlt: '#E4EAF3',
    border: '#D5DFEC',
    textPrimary: '#0D1626',
    textSecondary: '#58697F',
    accent: '#12C294',
    accentText: '#0D1626',
    success: '#0A7A5C',
    warning: '#A16207',
    danger: '#B42318',
  },
  radius: 12,
  fontScale: 1,
};

export const AMOLED_THEME: ThemeDefinition = {
  name: 'LuminaLab AMOLED',
  colors: {
    background: '#000000',
    surface: '#0B0B0F',
    surfaceAlt: '#14141A',
    border: '#23232D',
    textPrimary: '#FFFFFF',
    textSecondary: '#8E8E9A',
    accent: '#00D1B2',
    accentText: '#00110E',
    success: '#34C759',
    warning: '#FFB020',
    danger: '#FF453A',
  },
  radius: 12,
  fontScale: 1,
};

const PRESETS: Readonly<Record<PresetId, ThemeDefinition>> = {
  dark: DARK_THEME,
  light: LIGHT_THEME,
  amoled: AMOLED_THEME,
};

/** Liefert eine unabhaengige Kopie des Presets (sicher zum Veraendern). */
export function clonePreset(id: PresetId): ThemeDefinition {
  const preset = PRESETS[id];
  return { ...preset, colors: { ...preset.colors } };
}
