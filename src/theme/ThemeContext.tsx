import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
  type ReactElement,
} from 'react';

import { normalizeHex, relativeLuminance } from './colorUtils';
import { clonePreset, type PresetId } from './presets';
import { saveTheme } from './themeStorage';
import { clamp, parseThemeJson, serializeTheme, ThemeImportError } from './themeValidation';
import {
  THEME_FONT_SCALE_MAX,
  THEME_FONT_SCALE_MIN,
  THEME_NAME_MAX_LENGTH,
  THEME_RADIUS_MAX,
  THEME_RADIUS_MIN,
  type ColorTokenKey,
  type ThemeDefinition,
} from './types';

interface ThemeContextValue {
  theme: ThemeDefinition;
  isDark: boolean;
  setColor: (key: ColorTokenKey, hex: string) => boolean;
  setName: (name: string) => void;
  setRadius: (radius: number) => void;
  setFontScale: (scale: number) => void;
  applyPreset: (id: PresetId) => void;
  resetTheme: () => void;
  exportThemeJson: () => string;
  /** Gibt null bei Erfolg zurueck, sonst den Importfehler. */
  importThemeJson: (raw: string) => ThemeImportError | null;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

interface ThemeProviderProps {
  initialTheme: ThemeDefinition;
}

export function ThemeProvider({
  initialTheme,
  children,
}: PropsWithChildren<ThemeProviderProps>): ReactElement {
  const [theme, setTheme] = useState<ThemeDefinition>(initialTheme);
  const skipFirstSave = useRef(true);

  useEffect(() => {
    if (skipFirstSave.current) {
      skipFirstSave.current = false;
      return undefined;
    }
    const timer = setTimeout(() => {
      void saveTheme(theme);
    }, 400);
    return () => clearTimeout(timer);
  }, [theme]);

  const setColor = useCallback((key: ColorTokenKey, hex: string): boolean => {
    const normalized = normalizeHex(hex);
    if (normalized === null) {
      return false;
    }
    setTheme((prev) => ({ ...prev, colors: { ...prev.colors, [key]: normalized } }));
    return true;
  }, []);

  const setName = useCallback((name: string): void => {
    setTheme((prev) => ({ ...prev, name: name.slice(0, THEME_NAME_MAX_LENGTH) }));
  }, []);

  const setRadius = useCallback((radius: number): void => {
    setTheme((prev) => ({ ...prev, radius: clamp(Math.round(radius), THEME_RADIUS_MIN, THEME_RADIUS_MAX) }));
  }, []);

  const setFontScale = useCallback((scale: number): void => {
    setTheme((prev) => ({
      ...prev,
      fontScale: clamp(Math.round(scale * 100) / 100, THEME_FONT_SCALE_MIN, THEME_FONT_SCALE_MAX),
    }));
  }, []);

  const applyPreset = useCallback((id: PresetId): void => {
    setTheme(clonePreset(id));
  }, []);

  const resetTheme = useCallback((): void => {
    setTheme(clonePreset('dark'));
  }, []);

  const exportThemeJson = useCallback((): string => serializeTheme(theme), [theme]);

  const importThemeJson = useCallback((raw: string): ThemeImportError | null => {
    try {
      setTheme(parseThemeJson(raw));
      return null;
    } catch (error) {
      if (error instanceof ThemeImportError) {
        return error;
      }
      return new ThemeImportError('invalid_format');
    }
  }, []);

  const isDark = relativeLuminance(theme.colors.background) < 0.5;

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      isDark,
      setColor,
      setName,
      setRadius,
      setFontScale,
      applyPreset,
      resetTheme,
      exportThemeJson,
      importThemeJson,
    }),
    [
      theme,
      isDark,
      setColor,
      setName,
      setRadius,
      setFontScale,
      applyPreset,
      resetTheme,
      exportThemeJson,
      importThemeJson,
    ],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (context === null) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return context;
}
