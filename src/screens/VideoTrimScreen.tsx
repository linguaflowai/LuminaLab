import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { ActivityIndicator, StyleSheet, Switch, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import * as Crypto from 'expo-crypto';

import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { ScreenContainer } from '../components/ScreenContainer';
import { Slider } from '../components/Slider';
import { VideoPlayerView } from '../components/VideoPlayerView';
import { addMediaItems, getMedia } from '../db/projectsRepository';
import { isVideoTrimAvailable, probeVideo, trimVideo, type VideoProbe } from '../../modules/luminalab-video';
import { useNavigation } from '../navigation/NavigationContext';
import { safeFilename } from '../services/filenames';
import { newProjectFileUri } from '../services/mediaStorage';
import { useTheme } from '../theme/ThemeContext';
import type { MediaItem } from '../types/project';

type LoadState =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'ready'; item: MediaItem; uri: string; probe: VideoProbe };

interface Notice {
  text: string;
  error: boolean;
  detail: string | null;
}

/** Kuerzester erlaubter Ausschnitt in Sekunden */
const MIN_CLIP_SECONDS = 0.5;
const SLIDER_STEP = 0.1;
const SCREEN_PADDING = 32;

function formatTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const rest = safe - minutes * 60;
  return `${minutes}:${rest.toFixed(1).padStart(4, '0')}`;
}

function baseName(filename: string): string {
  const withoutExtension = filename.replace(/\.[A-Za-z0-9]{1,5}$/, '');
  return withoutExtension.length > 0 ? withoutExtension : 'video';
}

export function VideoTrimScreen(): ReactElement {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { params, pop } = useNavigation();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const mediaId = params['id'];

  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [startSeconds, setStartSeconds] = useState(0);
  const [endSeconds, setEndSeconds] = useState(0);
  const [removeAudio, setRemoveAudio] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    let active = true;
    if (mediaId === undefined || !isVideoTrimAvailable) {
      setLoad({ status: 'unavailable' });
      return undefined;
    }
    const run = async (): Promise<void> => {
      const item = await getMedia(mediaId);
      if (item === null || item.kind !== 'video' || item.fileUri === null) {
        throw new Error('Kein schneidbares Video.');
      }
      const probe = await probeVideo(item.fileUri);
      if (probe.durationMs < MIN_CLIP_SECONDS * 2000) {
        throw new Error('Das Video ist zu kurz.');
      }
      if (!active) {
        return;
      }
      setStartSeconds(0);
      setEndSeconds(probe.durationMs / 1000);
      setLoad({ status: 'ready', item, uri: item.fileUri, probe });
    };
    run().catch(() => {
      if (active) {
        setLoad({ status: 'unavailable' });
      }
    });
    return () => {
      active = false;
    };
  }, [mediaId]);

  const handleStartChange = useCallback(
    (value: number): void => {
      setNotice(null);
      setStartSeconds(Math.max(0, Math.min(value, endSeconds - MIN_CLIP_SECONDS)));
    },
    [endSeconds],
  );

  const handleEndChange = useCallback(
    (value: number): void => {
      setNotice(null);
      setEndSeconds(Math.max(value, startSeconds + MIN_CLIP_SECONDS));
    },
    [startSeconds],
  );

  if (load.status === 'loading') {
    return (
      <ScreenContainer title={t('videoTrim.title')} scroll={false}>
        <View style={styles.center}>
          <ActivityIndicator color={theme.colors.accent} />
        </View>
      </ScreenContainer>
    );
  }

  if (load.status === 'unavailable') {
    return (
      <ScreenContainer title={t('videoTrim.title')} scroll={false}>
        <View style={styles.center}>
          <AppText style={styles.centerText}>{t('videoTrim.unavailable')}</AppText>
        </View>
      </ScreenContainer>
    );
  }

  const { item, uri, probe } = load;
  const durationSeconds = probe.durationMs / 1000;
  const previewWidth = Math.max(1, Math.round(windowWidth) - SCREEN_PADDING);
  const aspect = probe.width > 0 && probe.height > 0 ? probe.height / probe.width : 9 / 16;
  const previewHeight = Math.round(Math.min(windowHeight * 0.4, previewWidth * aspect));
  const unchanged = startSeconds <= 0 && endSeconds >= durationSeconds - 0.05 && !removeAudio;

  const handleExport = (): void => {
    if (busyRef.current) {
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setNotice(null);

    const run = async (): Promise<void> => {
      const filename = `${baseName(item.filename)}-trimmed.mp4`;
      const stored = safeFilename(Crypto.randomUUID(), filename);
      const outputUri = newProjectFileUri(item.projectId, stored);
      await trimVideo(uri, Math.round(startSeconds * 1000), Math.round(endSeconds * 1000), outputUri, removeAudio);

      let width: number | null = null;
      let height: number | null = null;
      try {
        const result = await probeVideo(outputUri);
        width = result.width > 0 ? Math.round(result.width) : null;
        height = result.height > 0 ? Math.round(result.height) : null;
      } catch {
        // Abmessungen sind nur eine Zusatzinformation; das Video selbst ist bereits gespeichert
      }

      await addMediaItems(item.projectId, [
        {
          kind: 'video',
          source: 'local',
          filename,
          mimeType: 'video/mp4',
          width,
          height,
          fileUri: outputUri,
          takenAt: item.takenAt,
        },
      ]);
    };

    run()
      .then(() => setNotice({ text: t('videoTrim.saved'), error: false, detail: null }))
      .catch((error: unknown) =>
        setNotice({
          text: t('videoTrim.exportFailed'),
          error: true,
          detail: error instanceof Error ? error.message : String(error),
        }),
      )
      .finally(() => {
        busyRef.current = false;
        setBusy(false);
      });
  };

  return (
    <ScreenContainer title={t('videoTrim.title')}>
      <VideoPlayerView uri={uri} width={previewWidth} height={previewHeight} accessibilityLabel={item.filename} />

      <View style={styles.group}>
        <View style={styles.labelRow}>
          <AppText variant="heading">{t('videoTrim.start')}</AppText>
          <AppText variant="caption">{formatTime(startSeconds)}</AppText>
        </View>
        <Slider
          value={startSeconds}
          min={0}
          max={durationSeconds}
          step={SLIDER_STEP}
          onChange={handleStartChange}
          accessibilityLabel={t('videoTrim.start')}
        />
      </View>

      <View style={styles.group}>
        <View style={styles.labelRow}>
          <AppText variant="heading">{t('videoTrim.end')}</AppText>
          <AppText variant="caption">{formatTime(endSeconds)}</AppText>
        </View>
        <Slider
          value={endSeconds}
          min={0}
          max={durationSeconds}
          step={SLIDER_STEP}
          onChange={handleEndChange}
          accessibilityLabel={t('videoTrim.end')}
        />
      </View>

      <AppText variant="caption">{t('videoTrim.length', { time: formatTime(endSeconds - startSeconds) })}</AppText>

      <View style={styles.labelRow}>
        <AppText variant="heading">{t('videoTrim.removeAudio')}</AppText>
        <Switch
          value={removeAudio}
          onValueChange={setRemoveAudio}
          trackColor={{ true: theme.colors.accent }}
          accessibilityLabel={t('videoTrim.removeAudio')}
        />
      </View>

      {notice !== null ? (
        <View style={styles.group}>
          <AppText tone={notice.error ? 'danger' : 'success'} accessibilityLiveRegion="polite">
            {notice.text}
          </AppText>
          {notice.detail !== null ? (
            <AppText variant="caption" selectable>
              {notice.detail}
            </AppText>
          ) : null}
        </View>
      ) : null}

      <AppButton
        label={busy ? t('videoTrim.saving') : t('videoTrim.save')}
        onPress={handleExport}
        disabled={busy || unchanged}
      />
      <AppButton label={t('common.close')} variant="secondary" onPress={pop} disabled={busy} />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  centerText: { textAlign: 'center' },
  group: { gap: 6 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
