import { useEffect, useState, type ReactElement } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '../components/AppText';
import { ScreenContainer } from '../components/ScreenContainer';
import { getMedia } from '../db/projectsRepository';
import { useNavigation } from '../navigation/NavigationContext';
import { useTheme } from '../theme/ThemeContext';
import type { MediaItem } from '../types/project';

type ViewerState = { status: 'loading' } | { status: 'missing' } | { status: 'ready'; item: MediaItem };

/** Grundgeruest des Betrachters (Anzeige). Sterne, Tags, Ausblenden und Loeschen folgen in Schritt 2. */
export function ViewerScreen(): ReactElement {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { params } = useNavigation();
  const mediaId = params['id'];
  const [state, setState] = useState<ViewerState>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    if (mediaId === undefined) {
      setState({ status: 'missing' });
      return undefined;
    }
    getMedia(mediaId)
      .then((item) => {
        if (active) {
          setState(item === null ? { status: 'missing' } : { status: 'ready', item });
        }
      })
      .catch(() => {
        if (active) {
          setState({ status: 'missing' });
        }
      });
    return () => {
      active = false;
    };
  }, [mediaId]);

  if (state.status === 'loading') {
    return (
      <ScreenContainer scroll={false}>
        <View style={styles.center}>
          <ActivityIndicator color={theme.colors.accent} />
        </View>
      </ScreenContainer>
    );
  }

  if (state.status === 'missing') {
    return (
      <ScreenContainer scroll={false}>
        <View style={styles.center}>
          <AppText>{t('viewer.notFound')}</AppText>
        </View>
      </ScreenContainer>
    );
  }

  const { item } = state;
  return (
    <ScreenContainer title={item.filename} scroll={false}>
      {item.kind === 'image' && item.fileUri !== null ? (
        <Image
          source={{ uri: item.fileUri }}
          style={styles.image}
          resizeMode="contain"
          accessibilityLabel={item.filename}
        />
      ) : (
        <View style={styles.center}>
          <AppText style={styles.text}>{item.fileUri === null ? t('gallery.missingFile') : t('viewer.videoSoon')}</AppText>
        </View>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  image: { flex: 1, width: '100%' },
  text: { textAlign: 'center' },
});
