import type { ReactElement } from 'react';

import { GoogleSetupScreen } from '../screens/GoogleSetupScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { LanguageScreen } from '../screens/LanguageScreen';
import { ProjectDetailScreen } from '../screens/ProjectDetailScreen';
import { ProjectsScreen } from '../screens/ProjectsScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { ThemeEditorScreen } from '../screens/ThemeEditorScreen';
import { useNavigation, type ScreenName } from './NavigationContext';

const SCREENS: Readonly<Record<ScreenName, () => ReactElement>> = {
  home: HomeScreen,
  settings: SettingsScreen,
  themeEditor: ThemeEditorScreen,
  language: LanguageScreen,
  projects: ProjectsScreen,
  projectDetail: ProjectDetailScreen,
  googleSetup: GoogleSetupScreen,
};

export function ScreenHost(): ReactElement {
  const { current, params } = useNavigation();
  const Screen = SCREENS[current];
  // key: gleiche Bildschirmart mit anderen Parametern wird neu aufgebaut
  return <Screen key={`${current}:${JSON.stringify(params)}`} />;
}
