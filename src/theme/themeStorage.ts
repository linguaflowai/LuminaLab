import AsyncStorage from '@react-native-async-storage/async-storage';

import { clonePreset } from './presets';
import { parseThemeJson, serializeTheme } from './themeValidation';
import type { ThemeDefinition } from './types';

const STORAGE_KEY = 'luminalab.theme.v1';

/** Laedt das gespeicherte Theme; bei Fehlern oder fehlenden Daten das dunkle Standardtheme. */
export async function loadStoredTheme(): Promise<ThemeDefinition> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw !== null) {
      return parseThemeJson(raw);
    }
  } catch {
    // Standardtheme unten
  }
  return clonePreset('dark');
}

export async function saveTheme(theme: ThemeDefinition): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, serializeTheme(theme));
  } catch {
    // Persistenzfehler duerfen die Bedienung nicht blockieren
  }
}
