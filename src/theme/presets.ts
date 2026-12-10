import { BACKGROUND_DARK } from './colors';
import type { ThemeDefinition } from './types';

export type PresetId = 'dark' | 'light' | 'amoled';

export const PRESET_IDS: readonly PresetId[] = ['dark', 'light', 'amoled'];

export const DARK_THEME: ThemeDefinition = {
  name: 'LuminaLab Dark',
  colors: {
    background: BACKGROUND_DARK,
    surface: '#14141C',
    surfaceAlt: '#1D1D28',
    border: '#2A2A38',
    textPrimary: '#F2F2F7',
    textSecondary: '#9A9AA6',
    accent: '#7C5CFF',
    accentText: '#FFFFFF',
    success: '#34C759',
    warning: '#FFB020',
    danger: '#FF453A',
  },
  radius: 12,
  fontScale: 1,
};

export const LIGHT_THEME: ThemeDefinition = {
  name: 'LuminaLab Light',
  colors: {
    background: '#F6F6FA',
    surface: '#FFFFFF',
    surfaceAlt: '#ECECF3',
    border: '#D5D5E0',
    textPrimary: '#14141C',
    textSecondary: '#5E5E6E',
    accent: '#5B3FE0',
    accentText: '#FFFFFF',
    success: '#1E9E45',
    warning: '#B87400',
    danger: '#D62F26',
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
