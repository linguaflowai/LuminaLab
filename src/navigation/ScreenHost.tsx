import type { ReactElement } from 'react';

import { HomeScreen } from '../screens/HomeScreen';
import { LanguageScreen } from '../screens/LanguageScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { ThemeEditorScreen } from '../screens/ThemeEditorScreen';
import { useNavigation, type ScreenName } from './NavigationContext';

const SCREENS: Readonly<Record<ScreenName, () => ReactElement>> = {
  home: HomeScreen,
  settings: SettingsScreen,
  themeEditor: ThemeEditorScreen,
  language: LanguageScreen,
};

export function ScreenHost(): ReactElement {
  const { current } = useNavigation();
  const Screen = SCREENS[current];
  return <Screen />;
}
