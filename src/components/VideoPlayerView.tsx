import { useEffect, useState, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useVideoPlayer, VideoView } from 'expo-video';

import { useTheme } from '../theme/ThemeContext';
import { AppText } from './AppText';

interface VideoPlayerViewProps {
  uri: string;
  width: number;
  height: number;
  accessibilityLabel: string;
}

/** Spielt ein lokales Video mit den eingebauten Bedienelementen des Systems ab (Abspielen, Pause, Suchen, Vollbild). */
export function VideoPlayerView({ uri, width, height, accessibilityLabel }: VideoPlayerViewProps): ReactElement {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const [failed, setFailed] = useState(false);

  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = false;
  });

  useEffect(() => {
    setFailed(false);
    const subscription = player.addListener('statusChange', ({ status }) => {
      if (status === 'error') {
        setFailed(true);
      }
    });
    return () => subscription.remove();
  }, [player]);

  const boxStyle = { width, height, borderRadius: theme.radius };

  if (failed) {
    return (
      <View style={[styles.box, styles.center, boxStyle, { backgroundColor: theme.colors.surface }]}>
        <AppText style={styles.centerText} tone="danger">
          {t('viewer.videoFailed')}
        </AppText>
      </View>
    );
  }

  return (
    <View style={[styles.box, boxStyle, { backgroundColor: '#000000' }]}>
      <VideoView
        player={player}
        style={{ width, height }}
        nativeControls
        contentFit="contain"
        allowsFullscreen
        allowsPictureInPicture={false}
        accessibilityLabel={accessibilityLabel}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden', alignSelf: 'center' },
  center: { alignItems: 'center', justifyContent: 'center', padding: 16 },
  centerText: { textAlign: 'center' },
});
