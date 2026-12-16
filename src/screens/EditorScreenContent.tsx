import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  ActivityIndicator,
  PanResponder,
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
import { IconButton, type IconName } from '../components/IconButton';
import { ScreenContainer } from '../components/ScreenContainer';
import { Slider } from '../components/Slider';
import { ZoomImageModal } from '../components/ZoomImageModal';
import { addMediaItems, getMedia, saveEditState } from '../db/projectsRepository';
import {
  ASPECT_IDS,
  DEFAULT_IMAGE_EDIT,
  isDefaultImageEdit,
  parseImageEdit,
  previewPointToNormalized,
  type AspectId,
  type DrawTool,
  type ImageAnnotation,
  type ImageEditState,
  type RedactStyle,
  type Rotation,
} from '../editor/editState';
import { renderEditedJpeg } from '../editor/imageRender';
import { useNavigation } from '../navigation/NavigationContext';
import { safeFilename } from '../services/filenames';
import { writeBytesToProject } from '../services/mediaStorage';
import { useTheme } from '../theme/ThemeContext';
import type { MediaItem } from '../types/project';

type LoadState = { status: 'loading' } | { status: 'unavailable' } | { status: 'ready'; item: MediaItem; uri: string };
type EditorTab = 'adjust' | 'markup';
type SliderKey = 'brightness' | 'contrast' | 'saturation';

const SLIDERS: readonly SliderKey[] = ['brightness', 'contrast', 'saturation'];
const PREVIEW_PADDING = 16;

const DRAW_COLORS: readonly string[] = ['#EF4444', '#F59E0B', '#22C55E', '#3B82F6', '#FFFFFF', '#0A0A0F'];
const STROKE_SIZES: readonly { id: 'thin' | 'medium' | 'thick'; value: number }[] = [
  { id: 'thin', value: 0.005 },
  { id: 'medium', value: 0.01 },
  { id: 'thick', value: 0.018 },
];

const TOOL_ITEMS: readonly { tool: DrawTool; icon: IconName; labelKey: string }[] = [
  { tool: 'pen', icon: 'brush-outline', labelKey: 'editor.toolPen' },
  { tool: 'arrow', icon: 'arrow-forward-outline', labelKey: 'editor.toolArrow' },
  { tool: 'rect', icon: 'square-outline', labelKey: 'editor.toolRect' },
  { tool: 'redact', icon: 'eye-off-outline', labelKey: 'editor.toolRedact' },
];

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
  const [edit, setEdit] = useState<ImageEditState>({ ...DEFAULT_IMAGE_EDIT, annotations: [] });
  const [tab, setTab] = useState<EditorTab>('adjust');
  const [tool, setTool] = useState<DrawTool>('pen');
  const [drawColor, setDrawColor] = useState<string>('#EF4444');
  const [strokeWidth, setStrokeWidth] = useState<number>(0.01);
  const [redactStyle, setRedactStyle] = useState<RedactStyle>('pixelate');
  const [draftAnnotation, setDraftAnnotation] = useState<ImageAnnotation | null>(null);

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

  const drawContextRef = useRef({
    tab,
    tool,
    drawColor,
    strokeWidth,
    redactStyle,
    edit,
    box,
    srcW: 0,
    srcH: 0,
  });
  drawContextRef.current = {
    tab,
    tool,
    drawColor,
    strokeWidth,
    redactStyle,
    edit,
    box,
    srcW: image?.width() ?? 0,
    srcH: image?.height() ?? 0,
  };
  const draftRef = useRef<ImageAnnotation | null>(null);
    const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => drawContextRef.current.tab === 'markup' && drawContextRef.current.srcW > 0,
        onMoveShouldSetPanResponder: () => drawContextRef.current.tab === 'markup' && drawContextRef.current.srcW > 0,
        onPanResponderGrant: (evt) => {
          const ctx = drawContextRef.current;
          if (ctx.tab !== 'markup' || ctx.srcW <= 0 || ctx.srcH <= 0 || ctx.box.width <= 0 || ctx.box.height <= 0) {
            return;
          }
          const pt = previewPointToNormalized(
            evt.nativeEvent.locationX,
            evt.nativeEvent.locationY,
            ctx.srcW,
            ctx.srcH,
            ctx.edit,
            ctx.box.width,
            ctx.box.height,
          );
          let nextDraft: ImageAnnotation;
          if (ctx.tool === 'pen') {
            nextDraft = { kind: 'pen', color: ctx.drawColor, strokeWidth: ctx.strokeWidth, points: [pt] };
          } else if (ctx.tool === 'arrow') {
            nextDraft = { kind: 'arrow', color: ctx.drawColor, strokeWidth: ctx.strokeWidth, start: pt, end: pt };
          } else if (ctx.tool === 'rect') {
            nextDraft = { kind: 'rect', color: ctx.drawColor, strokeWidth: ctx.strokeWidth, start: pt, end: pt };
          } else {
            nextDraft = { kind: 'redact', style: ctx.redactStyle, start: pt, end: pt };
          }
          draftRef.current = nextDraft;
          setDraftAnnotation(nextDraft);
          setNotice(null);
        },
        onPanResponderMove: (evt) => {
          const current = draftRef.current;
          const ctx = drawContextRef.current;
          if (current === null || ctx.srcW <= 0 || ctx.srcH <= 0 || ctx.box.width <= 0 || ctx.box.height <= 0) {
            return;
          }
          const pt = previewPointToNormalized(
            evt.nativeEvent.locationX,
            evt.nativeEvent.locationY,
            ctx.srcW,
            ctx.srcH,
            ctx.edit,
            ctx.box.width,
            ctx.box.height,
          );
          let updated: ImageAnnotation;
          if (current.kind === 'pen') {
            updated = { ...current, points: [...current.points, pt] };
          } else {
            updated = { ...current, end: pt };
          }
          draftRef.current = updated;
          setDraftAnnotation(updated);
        },
        onPanResponderRelease: () => {
          const finished = draftRef.current;
          draftRef.current = null;
          setDraftAnnotation(null);
          if (finished !== null) {
            setEdit((prev) => ({ ...prev, annotations: [...prev.annotations, finished] }));
          }
        },
        onPanResponderTerminate: () => {
          draftRef.current = null;
          setDraftAnnotation(null);
        },
      }),
    [],
  );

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
  const displayEdit: ImageEditState =
    draftAnnotation !== null ? { ...edit, annotations: [...edit.annotations, draftAnnotation] } : edit;
  const unchanged = isDefaultImageEdit(edit);
  const previewHeight = Math.round(windowHeight * 0.42);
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

  const handleUndoAnnotation = (): void => {
    if (edit.annotations.length === 0) {
      return;
    }
    update({ annotations: edit.annotations.slice(0, -1) });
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
          <View style={{ width: box.width, height: box.height }} {...(tab === 'markup' ? panResponder.panHandlers : {})}>
            <View
              accessible
              accessibilityRole="image"
              accessibilityLabel={t('editor.previewLabel', { name: item.filename })}
              style={{ width: box.width, height: box.height, overflow: 'hidden', borderRadius: theme.radius }}
            >
              <EditedImage image={image} edit={displayEdit} width={box.width} height={box.height} />
            </View>
            {tab === 'adjust' ? (
              <>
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
              </>
            ) : null}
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

      <View style={styles.tabRow}>
        {(['adjust', 'markup'] as const).map((entry) => {
          const selected = tab === entry;
          return (
            <Pressable
              key={entry}
              accessibilityRole="button"
              accessibilityLabel={t(entry === 'adjust' ? 'editor.tabAdjust' : 'editor.tabMarkup')}
              accessibilityState={{ selected }}
              onPress={() => setTab(entry)}
              style={[
                styles.tabButton,
                {
                  backgroundColor: selected ? theme.colors.accent : theme.colors.surface,
                  borderColor: selected ? theme.colors.accent : theme.colors.border,
                  borderRadius: theme.radius,
                },
              ]}
            >
              <Ionicons
                name={entry === 'adjust' ? 'options-outline' : 'brush-outline'}
                size={18}
                color={selected ? theme.colors.accentText : theme.colors.textPrimary}
              />
              <AppText style={{ color: selected ? theme.colors.accentText : theme.colors.textPrimary, fontWeight: '600' }}>
                {t(entry === 'adjust' ? 'editor.tabAdjust' : 'editor.tabMarkup')}
              </AppText>
            </Pressable>
          );
        })}
      </View>
            <ScrollView contentContainerStyle={styles.controls} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {tab === 'adjust' ? (
          <>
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
          </>
        ) : (
          <>
            <AppText variant="caption">{t('editor.drawHint')}</AppText>

            <View style={styles.wrapRow}>
              {TOOL_ITEMS.map(({ tool: entryTool, icon, labelKey }) => {
                const selected = tool === entryTool;
                return (
                  <Pressable
                    key={entryTool}
                    accessibilityRole="button"
                    accessibilityLabel={t(labelKey)}
                    accessibilityState={{ selected }}
                    onPress={() => setTool(entryTool)}
                    style={[
                      styles.toolChip,
                      {
                        backgroundColor: selected ? theme.colors.accent : theme.colors.surface,
                        borderColor: selected ? theme.colors.accent : theme.colors.border,
                        borderRadius: theme.radius,
                      },
                    ]}
                  >
                    <Ionicons
                      name={icon}
                      size={18}
                      color={selected ? theme.colors.accentText : theme.colors.textPrimary}
                    />
                    <AppText style={{ color: selected ? theme.colors.accentText : theme.colors.textPrimary, fontWeight: '600' }}>
                      {t(labelKey)}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
                        {tool === 'redact' ? (
              <View style={styles.group}>
                <AppText variant="heading">{t('editor.redactMode')}</AppText>
                <View style={styles.wrapRow}>
                  {(['pixelate', 'solid'] as const).map((styleMode) => {
                    const selected = redactStyle === styleMode;
                    return (
                      <Pressable
                        key={styleMode}
                        accessibilityRole="button"
                        accessibilityLabel={t(styleMode === 'pixelate' ? 'editor.redactPixelate' : 'editor.redactSolid')}
                        accessibilityState={{ selected }}
                        onPress={() => setRedactStyle(styleMode)}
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
                          {t(styleMode === 'pixelate' ? 'editor.redactPixelate' : 'editor.redactSolid')}
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : (
              <>
                <View style={styles.group}>
                  <AppText variant="heading">{t('editor.drawColor')}</AppText>
                  <View style={styles.rowGap}>
                    {DRAW_COLORS.map((hex) => {
                      const selected = drawColor === hex;
                      return (
                        <Pressable
                          key={hex}
                          accessibilityRole="button"
                          accessibilityLabel={hex}
                          accessibilityState={{ selected }}
                          onPress={() => setDrawColor(hex)}
                          style={[
                            styles.colorSwatch,
                            {
                              backgroundColor: hex,
                              borderColor: selected ? theme.colors.accent : theme.colors.border,
                              borderWidth: selected ? 3 : 1,
                            },
                          ]}
                        />
                      );
                    })}
                  </View>
                </View>

                <View style={styles.group}>
                  <AppText variant="heading">{t('editor.strokeWidth')}</AppText>
                  <View style={styles.wrapRow}>
                    {STROKE_SIZES.map((sz) => {
                      const selected = strokeWidth === sz.value;
                      return (
                        <Pressable
                          key={sz.id}
                          accessibilityRole="button"
                          accessibilityLabel={t(`editor.stroke_${sz.id}`)}
                          accessibilityState={{ selected }}
                          onPress={() => setStrokeWidth(sz.value)}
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
                            {t(`editor.stroke_${sz.id}`)}
                          </AppText>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              </>
            )}

            <View style={styles.rowGap}>
              <AppButton
                label={t('editor.undoAnnotation')}
                variant="secondary"
                onPress={handleUndoAnnotation}
                disabled={edit.annotations.length === 0}
              />
              <AppButton
                label={t('editor.clearAnnotations')}
                variant="secondary"
                onPress={() => update({ annotations: [] })}
                disabled={edit.annotations.length === 0}
              />
            </View>
          </>
        )}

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
        <AppButton
          label={t('common.reset')}
          variant="secondary"
          onPress={() => update({ ...DEFAULT_IMAGE_EDIT, annotations: [] })}
          disabled={busy !== null || unchanged}
        />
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
  tabRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingBottom: 8 },
  tabButton: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
  },
  controls: { padding: 16, gap: 16 },
  group: { gap: 6 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowGap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 16, justifyContent: 'center', borderWidth: 1 },
  toolChip: {
    minHeight: 44,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
  },
  colorSwatch: { width: 34, height: 34, borderRadius: 17 },
});
