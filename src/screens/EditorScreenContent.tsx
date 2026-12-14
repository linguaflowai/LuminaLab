import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import * as Crypto from 'expo-crypto';
import { useImage } from '@shopify/react-native-skia';

import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { EditedImage } from '../components/EditedImage';
import { IconButton } from '../components/IconButton';
import { ScreenContainer } from '../components/ScreenContainer';
import { Slider } from '../components/Slider';
import { ZoomImageModal } from '../components/ZoomImageModal';
import { addMediaItems, getMedia, saveEditState } from '../db/projectsRepository';
import {
  ASPECT_IDS,
  DEFAULT_IMAGE_EDIT,
  isDefaultImageEdit,
  parseImageEdit,
  type AspectId,
  type ImageEditState,
  type Rotation,
} from '../editor/editState';
import { renderEditedJpeg } from '../editor/imageRender';
import { useNavigation } from '../navigation/NavigationContext';
import { safeFilename } from '../services/filenames';
import { writeBytesToProject } from '../services/mediaStorage';
import { useTheme } from '../theme/ThemeContext';
import type { MediaItem } from '../types/project';

type LoadState = { status: 'loading' } | { status: 'unavailable' } | { status: 'ready'; item: MediaItem; uri: string };

type SliderKey = 'brightness' | 'contrast' | 'saturation';
const SLIDERS: readonly SliderKey[] = ['brightness', 'contrast', 'saturation'];
const PREVIEW_PADDING = 16;

function sliderPatch(key: SliderKey, value: number): Partial<ImageEditState> {
  switch (key) {
    case 'brightness':
      return { brightness: value };
    case 'contrast':
      return { contrast: value };
    case 'saturation':
      return { saturation: value };
  }
}

function nextRotation(current: Rotation, direction: 1 | -1): Rotation {
  const index = (current / 90 + direction + 4) % 4;
  return (index * 90) as Rotation;
}

function baseName(filename: string): string {
  const withoutExtension = filename.replace(/\.[A-Za-z0-9]{1,5}$/, '');
  return withoutExtension.length > 0 ? withoutExtension : 'image';
}

/** Wartet einen Zeichenzyklus, damit die Ladeanzeige vor der schweren Berechnung erscheint. */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 60));
}

export function EditorScreenContent(): ReactElement {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { params, pop } = useNavigation();
  const { height: windowHeight } = useWindowDimensions();
  const mediaId = params['id'];

  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [edit, setEdit] = useState<ImageEditState>({ ...DEFAULT_IMAGE_EDIT });
  const [box, setBox] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const [busy, setBusy] = useState<'save' | 'export' | null>(null);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const [zoomVisible, setZoomVisible] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    let active = true;
    if (mediaId === undefined) {
      setLoad({ status: 'unavailable' });
      return undefined;
    }
    getMedia(mediaId)
      .then((item) => {
        if (!active) {
          return;
        }
        if (item === null || item.kind !== 'image' || item.fileUri === null) {
          setLoad({ status: 'unavailable' });
          return;
        }
        setEdit(parseImageEdit(item.editState));
        setLoad({ status: 'ready', item, uri: item.fileUri });
      })
      .catch(() => {
        if (active) {
          setLoad({ status: 'unavailable' });
        }
      });
    return () => {
      active = false;
    };
  }, [mediaId]);

  const handleImageFailed = useCallback((): void => setImageFailed(true), []);
  const image = useImage(load.status === 'ready' ? load.uri : null, handleImageFailed);

  const onPreviewLayout = (event: LayoutChangeEvent): void => {
    const { width, height } = event.nativeEvent.layout;
    setBox({
      width: Math.max(0, Math.floor(width) - PREVIEW_PADDING * 2),
      height: Math.max(0, Math.floor(height) - PREVIEW_PADDING * 2),
    });
  };

  const update = useCallback((patch: Partial<ImageEditState>): void => {
    setNotice(null);
    setEdit((prev) => ({ ...prev, ...patch }));
  }, []);

  if (load.status === 'loading') {
    return (
      <ScreenContainer title={t('editor.title')} scroll={false}>
        <View style={styles.center}>
          <ActivityIndicator color={theme.colors.accent} />
        </View>
      </ScreenContainer>
    );
  }

  if (load.status === 'unavailable') {
    return (
      <ScreenContainer title={t('editor.title')} scroll={false}>
        <View style={styles.center}>
          <AppText style={styles.centerText}>{t('editor.unavailable')}</AppText>
        </View>
      </ScreenContainer>
    );
  }

  const { item } = load;
  const unchanged = isDefaultImageEdit(edit);
  const previewHeight = Math.round(windowHeight * 0.4);

  const runBusy = async (kind: 'save' | 'export', action: () => Promise<string>, failedText: string): Promise<void> => {
    if (busyRef.current) {
      return;
    }
    busyRef.current = true;
    setBusy(kind);
    setNotice(null);
    try {
      await nextFrame();
      const text = await action();
      setNotice({ text, error: false });
    } catch {
      setNotice({ text: failedText, error: true });
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  const handleSave = (): void => {
    void runBusy(
      'save',
      async () => {
        await saveEditState(item.id, unchanged ? null : JSON.stringify(edit));
        return t('editor.saved');
      },
      t('editor.saveFailed'),
    );
  };

  const handleExport = (): void => {
    if (image === null) {
      return;
    }
    void runBusy(
      'export',
      async () => {
        const rendered = renderEditedJpeg(image, edit);
        const filename = `${baseName(item.filename)}-edited.jpg`;
        const stored = await writeBytesToProject(item.projectId, safeFilename(Crypto.randomUUID(), filename), rendered.bytes);
        await addMediaItems(item.projectId, [
          {
            kind: 'image',
            source: 'local',
            filename,
            mimeType: 'image/jpeg',
            width: rendered.width,
            height: rendered.height,
            fileUri: stored,
            takenAt: item.takenAt,
          },
        ]);
        return t('editor.exported');
      },
      t('editor.exportFailed'),
    );
  };

  const percentLabel = (value: number): string => `${value > 0 ? '+' : ''}${Math.round(value * 100)}`;

  return (
    <ScreenContainer title={t('editor.title')} scroll={false}>
      <View style={[styles.preview, { height: previewHeight }]} onLayout={onPreviewLayout}>
        {imageFailed ? (
          <AppText style={styles.centerText} tone="danger">
            {t('editor.loadFailed')}
          </AppText>
        ) : image === null || box.width <= 0 || box.height <= 0 ? (
          <ActivityIndicator color={theme.colors.accent} />
        ) : (
          <View style={{ width: box.width, height: box.height }}>
            <View
              accessible
              accessibilityRole="image"
              accessibilityLabel={t('editor.previewLabel', { name: item.filename })}
              style={{ width: box.width, height: box.height, overflow: 'hidden', borderRadius: theme.radius }}
            >
              <EditedImage image={image} edit={edit} width={box.width} height={box.height} />
            </View>
            <Pressable
              accessible={false}
              importantForAccessibility="no"
              onPress={() => setZoomVisible(true)}
              style={StyleSheet.absoluteFill}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('editor.zoomPreview')}
              onPress={() => setZoomVisible(true)}
              style={styles.zoomBadge}
              hitSlop={12}
            >
              <Ionicons name="expand-outline" size={22} color="#FFFFFF" />
            </Pressable>
          </View>
        )}
      </View>
      <ZoomImageModal
        visible={zoomVisible}
        uri={load.uri}
        editState={JSON.stringify(edit)}
        accessibilityLabel={item.filename}
        onClose={() => setZoomVisible(false)}
      />

      <ScrollView contentContainerStyle={styles.controls} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {SLIDERS.map((key) => (
          <View key={key} style={styles.group}>
            <View style={styles.labelRow}>
              <AppText variant="heading">{t(`editor.${key}`)}</AppText>
              <AppText variant="caption">{percentLabel(edit[key])}</AppText>
            </View>
            <Slider
              value={edit[key]}
              min={-1}
              max={1}
              step={0.05}
              onChange={(value) => update(sliderPatch(key, value))}
              accessibilityLabel={t(`editor.${key}`)}
            />
          </View>
        ))}

        <View style={styles.group}>
          <AppText variant="heading">{t('editor.rotation')}</AppText>
          <View style={styles.rowGap}>
            <IconButton
              icon="arrow-undo-outline"
              label={t('editor.rotateLeft')}
              onPress={() => update({ rotation: nextRotation(edit.rotation, -1) })}
            />
            <IconButton
              icon="arrow-redo-outline"
              label={t('editor.rotateRight')}
              onPress={() => update({ rotation: nextRotation(edit.rotation, 1) })}
            />
            <AppText variant="caption">{`${edit.rotation}\u00B0`}</AppText>
          </View>
        </View>

        <View style={styles.group}>
          <AppText variant="heading">{t('editor.aspect')}</AppText>
          <View style={styles.wrapRow}>
            {ASPECT_IDS.map((id: AspectId) => {
              const selected = edit.aspect === id;
              return (
                <Pressable
                  key={id}
                  accessibilityRole="button"
                  accessibilityLabel={t(`editor.aspects.${id}`)}
                  accessibilityState={{ selected }}
                  onPress={() => update({ aspect: id })}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: selected ? theme.colors.accent : theme.colors.surface,
                      borderColor: selected ? theme.colors.accent : theme.colors.border,
                      borderRadius: theme.radius,
                    },
                  ]}
                >
                  <AppText style={{ color: selected ? theme.colors.accentText : theme.colors.textPrimary }}>
                    {t(`editor.aspects.${id}`)}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        </View>

        {notice !== null ? (
          <AppText tone={notice.error ? 'danger' : 'success'} accessibilityLiveRegion="polite">
            {notice.text}
          </AppText>
        ) : null}

        <AppButton label={t('editor.save')} onPress={handleSave} disabled={busy !== null || imageFailed} />
        <AppButton
          label={busy === 'export' ? t('editor.exporting') : t('editor.exportCopy')}
          variant="secondary"
          onPress={handleExport}
          disabled={busy !== null || image === null || imageFailed}
          accessibilityHint={t('editor.exportHint')}
        />
        <AppButton label={t('common.reset')} variant="secondary" onPress={() => update({ ...DEFAULT_IMAGE_EDIT })} disabled={busy !== null || unchanged} />
        <AppButton label={t('common.close')} variant="secondary" onPress={pop} disabled={busy !== null} />
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  centerText: { textAlign: 'center' },
  preview: { width: '100%', alignItems: 'center', justifyContent: 'center', padding: PREVIEW_PADDING },
  zoomBadge: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    backgroundColor: 'rgba(15, 15, 25, 0.72)',
    borderRadius: 20,
    padding: 8,
  },
  controls: { padding: 16, gap: 16 },
  group: { gap: 6 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 16, justifyContent: 'center', borderWidth: 1 },
});
