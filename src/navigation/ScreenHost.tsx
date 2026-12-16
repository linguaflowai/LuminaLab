import type { ReactElement } from 'react';

import { AiSettingsScreen } from '../screens/AiSettingsScreen';
import { EditorScreen } from '../screens/EditorScreen';
import { GalleryScreen } from '../screens/GalleryScreen';
import { LanguageScreen } from '../screens/LanguageScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { ShareScreen } from '../screens/ShareScreen';
import { ThemeEditorScreen } from '../screens/ThemeEditorScreen';
import { VideoTrimScreen } from '../screens/VideoTrimScreen';
import { ViewerScreen } from '../screens/ViewerScreen';
import { useNavigation, type ScreenName } from './NavigationContext';

const SCREENS: Readonly<Record<ScreenName, () => ReactElement>> = {
  gallery: GalleryScreen,
  viewer: ViewerScreen,
  editor: EditorScreen,
  videoTrim: VideoTrimScreen,
  settings: SettingsScreen,
  aiSettings: AiSettingsScreen,
  themeEditor: ThemeEditorScreen,
  language: LanguageScreen,
  share: ShareScreen,
};

export function ScreenHost(): ReactElement {
  const { current, params } = useNavigation();
  const Screen = SCREENS[current];
  // key: gleiche Bildschirmart mit anderen Parametern wird neu aufgebaut
  return <Screen key={`${current}:${JSON.stringify(params)}`} />;
}

