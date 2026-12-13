import type { ReactElement } from 'react';

import { GalleryScreen } from '../screens/GalleryScreen';
import { GoogleSetupScreen } from '../screens/GoogleSetupScreen';
import { LanguageScreen } from '../screens/LanguageScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { ShareScreen } from '../screens/ShareScreen';
import { ThemeEditorScreen } from '../screens/ThemeEditorScreen';
import { ViewerScreen } from '../screens/ViewerScreen';
import { useNavigation, type ScreenName } from './NavigationContext';

const SCREENS: Readonly<Record<ScreenName, () => ReactElement>> = {
  gallery: GalleryScreen,
  viewer: ViewerScreen,
  settings: SettingsScreen,
  themeEditor: ThemeEditorScreen,
  language: LanguageScreen,
  googleSetup: GoogleSetupScreen,
  share: ShareScreen,
};

export function ScreenHost(): ReactElement {
  const { current, params } = useNavigation();
  const Screen = SCREENS[current];
  // key: gleiche Bildschirmart mit anderen Parametern wird neu aufgebaut
  return <Screen key={`${current}:${JSON.stringify(params)}`} />;
}
