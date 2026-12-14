import { useEffect, useState, type ReactElement } from 'react';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { initI18n } from './src/i18n';
import { NavigationProvider } from './src/navigation/NavigationContext';
import { ScreenHost } from './src/navigation/ScreenHost';
import { DARK_THEME } from './src/theme/presets';
import { ThemeProvider, useTheme } from './src/theme/ThemeContext';
import { loadStoredTheme } from './src/theme/themeStorage';
import type { ThemeDefinition } from './src/theme/types';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

function ThemedRoot(): ReactElement {
  const { theme, isDark } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <ScreenHost />
    </View>
  );
}

export default function App(): ReactElement | null {
  const [initialTheme, setInitialTheme] = useState<ThemeDefinition | null>(null);

  useEffect(() => {
    let active = true;
    const bootstrap = async (): Promise<void> => {
      const [theme] = await Promise.all([loadStoredTheme(), initI18n()]);
      if (active) {
        setInitialTheme(theme);
      }
    };
    bootstrap().catch(() => {
      if (active) {
        setInitialTheme(DARK_THEME);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (initialTheme !== null) {
      SplashScreen.hideAsync().catch(() => undefined);
    }
  }, [initialTheme]);

  if (initialTheme === null) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider initialTheme={initialTheme}>
          <NavigationProvider>
            <ThemedRoot />
          </NavigationProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
