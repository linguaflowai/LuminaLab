import { useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Sharing from 'expo-sharing';
import { useTranslation } from 'react-i18next';

import { authenticateDevice, isVideoTrimAvailable, reverseGeocode } from '../../modules/luminalab-video';
import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { AppTextInput } from '../components/AppTextInput';
import { LocationMapCard } from '../components/LocationMapCard';
import { MediaImagePreview } from '../components/MediaImagePreview';
import { MediaInfo } from '../components/MediaInfo';
import { ScreenContainer } from '../components/ScreenContainer';
import { VideoPlayerView } from '../components/VideoPlayerView';
import { ZoomImageModal } from '../components/ZoomImageModal';
import { COLOR_TAG_HEX } from '../config/colorTags';
import {
  addTag,
  deleteMediaItem,
  getMedia,
  normalizeKeyword,
  removeTag,
  setDescription,
  setHidden,
  setRating,
} from '../db/projectsRepository';
import { isDefaultImageEdit, parseImageEdit } from '../editor/editState';
import { findLanguage } from '../i18n/languages';
import { useNavigation } from '../navigation/NavigationContext';
import { AiVisionError, analyzeImageWithAi } from '../services/aiVision';
import { readMediaMetadata } from '../services/mediaMetadata';
import { useTheme } from '../theme/ThemeContext';
import { COLOR_TAGS, type ColorTag, type MediaItem } from '../types/project';

type ViewerState = { status: 'loading' } | { status: 'missing' } | { status: 'ready'; item: MediaItem };
type ViewerLocation = { latitude: number; longitude: number; placeName: string | null } | null;

const STARS = [1, 2, 3, 4, 5] as const;
const CHECK_COLOR = '#FFFFFF';

interface CollapsibleSectionProps {
  title: string;
  expanded: boolean;
  onToggle: () => void;
  summary?: ReactNode;
  children: ReactNode;
}

function CollapsibleSection({ title, expanded, onToggle, summary, children }: CollapsibleSectionProps): ReactElement {
  const { theme } = useTheme();
  return (
    <View
      style={[
        styles.accordionCard,
        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radius },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded }}
        onPress={onToggle}
        style={styles.accordionHeader}
      >
        <View style={styles.accordionTitleRow}>
          <AppText variant="heading" accessibilityRole="header">
            {title}
          </AppText>
          {!expanded && summary !== undefined ? summary : null}
        </View>
        <Ionicons name={expanded ? 'remove-circle-outline' : 'add-circle-outline'} size={24} color={theme.colors.accent} />
      </Pressable>
      {expanded ? <View style={styles.accordionBody}>{children}</View> : null}
    </View>
  );
}
export function ViewerScreen(): ReactElement {
  const { t, i18n } = useTranslation();
  const { theme } = useTheme();
  const { params, pop, push } = useNavigation();
  const { height, width } = useWindowDimensions();
  const mediaId = params['id'];

  const [state, setState] = useState<ViewerState>({ status: 'loading' });
  const [location, setLocation] = useState<ViewerLocation>(null);
  const [keywordInput, setKeywordInput] = useState('');
  const [descriptionInput, setDescriptionInput] = useState('');
  const [notice, setNotice] = useState<{ text: string; tone: 'danger' | 'success' } | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [zoomVisible, setZoomVisible] = useState(false);
  const [openSection, setOpenSection] = useState<'rating' | 'colors' | 'keywords' | 'description' | null>(null);
  const busyRef = useRef(false);

  const toggleSection = (key: 'rating' | 'colors' | 'keywords' | 'description'): void => {
    setOpenSection((prev) => (prev === key ? null : key));
  };

  useEffect(() => {
    let active = true;
    if (mediaId === undefined) {
      setState({ status: 'missing' });
      return undefined;
    }
    getMedia(mediaId)
      .then(async (item) => {
        if (!active) {
          return;
        }
        if (item === null) {
          setState({ status: 'missing' });
          return;
        }
        setDescriptionInput(item.description ?? '');
        setState({ status: 'ready', item });
        if (item.fileUri !== null) {
          const meta = await readMediaMetadata(item.fileUri, item.kind);
          if (!active) {
            return;
          }
          if (meta.latitude !== null && meta.longitude !== null) {
            const placeName = await reverseGeocode(meta.latitude, meta.longitude);
            if (active) {
              setLocation({ latitude: meta.latitude, longitude: meta.longitude, placeName });
            }
          } else {
            setLocation(null);
          }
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

  const patchItem = useCallback((patch: Partial<MediaItem>): void => {
    setState((prev) => (prev.status === 'ready' ? { status: 'ready', item: { ...prev.item, ...patch } } : prev));
  }, []);

  const runChange = useCallback(
    async (action: () => Promise<void>, onSuccess: () => void): Promise<void> => {
      if (busyRef.current) {
        return;
      }
      busyRef.current = true;
      setNotice(null);
      try {
        await action();
        onSuccess();
      } catch {
        setNotice({ text: t('viewer.saveFailed'), tone: 'danger' });
      } finally {
        busyRef.current = false;
      }
    },
    [t],
  );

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
    const handleStar = (value: number): void => {
    const next = item.rating === value ? 0 : value;
    void runChange(
      () => setRating(item.id, next),
      () => patchItem({ rating: next }),
    );
  };

  const handleColor = (color: ColorTag): void => {
    const has = item.colorTags.includes(color);
    void runChange(
      () => (has ? removeTag(item.id, 'color', color) : addTag(item.id, 'color', color)),
      () =>
        patchItem({
          colorTags: has
            ? item.colorTags.filter((entry) => entry !== color)
            : COLOR_TAGS.filter((entry) => entry === color || item.colorTags.includes(entry)),
        }),
    );
  };

  const handleAddKeyword = (): void => {
    const keyword = normalizeKeyword(keywordInput);
    if (keyword.length === 0) {
      setKeywordInput('');
      return;
    }
    if (item.keywords.includes(keyword)) {
      setKeywordInput('');
      return;
    }
    void runChange(
      () => addTag(item.id, 'keyword', keyword),
      () => {
        patchItem({ keywords: [...item.keywords, keyword] });
        setKeywordInput('');
      },
    );
  };

  const handleRemoveKeyword = (keyword: string): void => {
    void runChange(
      () => removeTag(item.id, 'keyword', keyword),
      () => patchItem({ keywords: item.keywords.filter((entry) => entry !== keyword) }),
    );
  };

  const handleSaveDescription = (): void => {
    const trimmed = descriptionInput.trim();
    const next = trimmed.length > 0 ? trimmed : null;
    void runChange(
      () => setDescription(item.id, next),
      () => {
        patchItem({ description: next });
        setNotice({ text: t('viewer.descriptionSaved'), tone: 'success' });
      },
    );
  };

  const handleAnalyzeAi = async (): Promise<void> => {
    if (item.kind !== 'image' || item.fileUri === null || aiBusy || busyRef.current) {
      return;
    }
    busyRef.current = true;
    setAiBusy(true);
    setNotice(null);
    try {
      const langEntry = findLanguage(i18n.language);
      const languageName = langEntry?.native ?? i18n.language;
      const result = await analyzeImageWithAi(item.fileUri, item.mimeType, languageName);

      const nextDescription = result.description.trim().length > 0 ? result.description.trim() : item.description;
      if (nextDescription !== item.description) {
        await setDescription(item.id, nextDescription);
        setDescriptionInput(nextDescription ?? '');
      }

      const mergedKeywords = [...item.keywords];
      for (const rawKw of result.keywords) {
        const kw = normalizeKeyword(rawKw);
        if (kw.length > 0 && !mergedKeywords.includes(kw)) {
          await addTag(item.id, 'keyword', kw);
          mergedKeywords.push(kw);
        }
      }

      patchItem({ description: nextDescription, keywords: mergedKeywords });
      setOpenSection('description');
      setNotice({ text: t('viewer.aiDone', { model: result.model }), tone: 'success' });
    } catch (error) {
      if (error instanceof AiVisionError) {
        if (error.code === 'missing_key') {
          Alert.alert(t('ai.title'), t('viewer.aiMissingKey'), [
            { text: t('common.cancel'), style: 'cancel' },
            { text: t('settings.title'), onPress: () => push('aiSettings') },
          ]);
        } else {
          const baseText =
            error.code === 'invalid_key'
              ? t('viewer.aiInvalidKey')
              : error.code === 'rate_limit'
                ? t('viewer.aiRateLimit')
                : error.code === 'region'
                  ? t('viewer.aiRegion')
                  : error.code === 'network'
                    ? t('viewer.aiNetwork')
                    : t('viewer.aiFailed');
          const fullText = error.detail.length > 0 ? `${baseText}\n${error.detail}` : baseText;
          setNotice({ text: fullText, tone: 'danger' });
        }
      } else {
        setNotice({ text: t('viewer.aiFailed'), tone: 'danger' });
      }
    } finally {
      busyRef.current = false;
      setAiBusy(false);
    }
  };
    const handleShareMedia = async (): Promise<void> => {
    if (item.fileUri === null || busyRef.current) {
      return;
    }
    busyRef.current = true;
    setNotice(null);
    try {
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        setNotice({ text: t('share.shareUnavailable'), tone: 'danger' });
        return;
      }
      await Sharing.shareAsync(item.fileUri, {
        mimeType: item.mimeType ?? undefined,
        dialogTitle: item.filename,
      });
    } catch {
      setNotice({ text: t('share.failed'), tone: 'danger' });
    } finally {
      busyRef.current = false;
    }
  };

  const handleToggleHidden = (): void => {
    const next = !item.hidden;
    void runChange(
      async () => {
        if (!next) {
          const ok = await authenticateDevice(t('viewer.unhide'), t('viewer.hiddenNotice'));
          if (!ok) {
            return;
          }
        }
        await setHidden(item.id, next);
        patchItem({ hidden: next });
      },
      () => undefined,
    );
  };

  const handleDelete = (): void => {
    Alert.alert(t('viewer.deleteTitle'), t('viewer.deleteMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('viewer.delete'),
        style: 'destructive',
        onPress: () => {
          void runChange(
            () => deleteMediaItem(item.id),
            () => pop(),
          );
        },
      },
    ]);
  };

  const imageHeight = Math.round(height * 0.42);
  const imageWidth = Math.max(1, Math.round(width) - 32);
  const isEditedImage =
    item.kind === 'image' && item.editState !== null && !isDefaultImageEdit(parseImageEdit(item.editState));

  return (
    <ScreenContainer title={item.filename}>
      {item.kind === 'image' && item.fileUri !== null ? (
        <View style={{ width: imageWidth, height: imageHeight, alignSelf: 'center' }}>
          <MediaImagePreview
            uri={item.fileUri}
            editState={item.editState}
            width={imageWidth}
            height={imageHeight}
            accessibilityLabel={item.filename}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={item.filename}
            onPress={() => setZoomVisible(true)}
            style={StyleSheet.absoluteFill}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={item.filename}
            onPress={() => setZoomVisible(true)}
            style={styles.zoomBadge}
            hitSlop={12}
          >
            <Ionicons name="expand-outline" size={22} color="#FFFFFF" />
          </Pressable>
          <ZoomImageModal
            visible={zoomVisible}
            uri={item.fileUri}
            editState={item.editState}
            accessibilityLabel={item.filename}
            onClose={() => setZoomVisible(false)}
          />
        </View>
      ) : item.kind === 'video' && item.fileUri !== null ? (
        <VideoPlayerView uri={item.fileUri} width={imageWidth} height={imageHeight} accessibilityLabel={item.filename} />
      ) : (
        <View
          style={[styles.mediaPlaceholder, { height: imageHeight, backgroundColor: theme.colors.surface, borderRadius: theme.radius }]}
        >
          <AppText style={styles.centerText}>{t('gallery.missingFile')}</AppText>
        </View>
      )}
            {notice !== null ? (
        <AppText tone={notice.tone} accessibilityLiveRegion="polite">
          {notice.text}
        </AppText>
      ) : null}
      {item.hidden ? <AppText tone="warning">{t('viewer.hiddenNotice')}</AppText> : null}
      {isEditedImage ? <AppText variant="caption">{t('viewer.editedNotice')}</AppText> : null}

      <CollapsibleSection
        title={t('viewer.rating')}
        expanded={openSection === 'rating'}
        onToggle={() => toggleSection('rating')}
        summary={
          item.rating > 0 ? (
            <AppText style={{ color: theme.colors.accent, fontWeight: '600' }}>{`\u2605 ${item.rating}`}</AppText>
          ) : undefined
        }
      >
        <View style={styles.row}>
          {STARS.map((value) => {
            const filled = value <= item.rating;
            return (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityLabel={t('viewer.starLabel', { count: value })}
                accessibilityState={{ selected: item.rating === value }}
                onPress={() => handleStar(value)}
                style={styles.touch}
              >
                <AppText style={[styles.star, { color: filled ? theme.colors.accent : theme.colors.textSecondary }]}>
                  {filled ? '\u2605' : '\u2606'}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      </CollapsibleSection>

      <CollapsibleSection
        title={t('viewer.colorTags')}
        expanded={openSection === 'colors'}
        onToggle={() => toggleSection('colors')}
        summary={
          item.colorTags.length > 0 ? (
            <View style={styles.summaryDots}>
              {item.colorTags.map((color) => (
                <View key={color} style={[styles.miniDot, { backgroundColor: COLOR_TAG_HEX[color] }]} />
              ))}
            </View>
          ) : undefined
        }
      >
        <View style={styles.row}>
          {COLOR_TAGS.map((color) => {
            const selected = item.colorTags.includes(color);
            return (
              <Pressable
                key={color}
                accessibilityRole="button"
                accessibilityLabel={t(`tags.colors.${color}`)}
                accessibilityState={{ selected }}
                onPress={() => handleColor(color)}
                style={styles.touch}
              >
                <View
                  style={[
                    styles.colorDot,
                    {
                      backgroundColor: COLOR_TAG_HEX[color],
                      borderColor: selected ? theme.colors.textPrimary : 'transparent',
                    },
                  ]}
                >
                  {selected ? <AppText style={styles.check}>{'\u2713'}</AppText> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </CollapsibleSection>

      <CollapsibleSection
        title={t('viewer.keywords')}
        expanded={openSection === 'keywords'}
        onToggle={() => toggleSection('keywords')}
        summary={
          item.keywords.length > 0 ? <AppText variant="caption">{`(${item.keywords.length})`}</AppText> : undefined
        }
      >
        {item.keywords.length > 0 ? (
          <View style={styles.wrapRow}>
            {item.keywords.map((keyword) => (
              <Pressable
                key={keyword}
                accessibilityRole="button"
                accessibilityLabel={t('viewer.removeKeyword', { name: keyword })}
                onPress={() => handleRemoveKeyword(keyword)}
                style={[
                  styles.keywordChip,
                  { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border, borderRadius: theme.radius },
                ]}
              >
                <AppText>{`${keyword}  \u00D7`}</AppText>
              </Pressable>
            ))}
          </View>
        ) : (
          <AppText variant="caption">{t('viewer.noKeywords')}</AppText>
        )}
        <AppTextInput
          value={keywordInput}
          onChangeText={setKeywordInput}
          placeholder={t('viewer.keywordPlaceholder')}
          maxLength={40}
          returnKeyType="done"
          autoCapitalize="none"
          onSubmitEditing={handleAddKeyword}
          accessibilityLabel={t('viewer.keywordPlaceholder')}
        />
        <AppButton label={t('viewer.addKeyword')} variant="secondary" onPress={handleAddKeyword} />
      </CollapsibleSection>
            <CollapsibleSection
        title={t('viewer.description')}
        expanded={openSection === 'description'}
        onToggle={() => toggleSection('description')}
        summary={
          item.description !== null && item.description.trim().length > 0 ? (
            <Ionicons name="document-text-outline" size={18} color={theme.colors.accent} />
          ) : undefined
        }
      >
        <AppTextInput
          value={descriptionInput}
          onChangeText={setDescriptionInput}
          placeholder={t('viewer.descriptionPlaceholder')}
          multiline
          maxLength={500}
          accessibilityLabel={t('viewer.description')}
        />
        <AppButton label={t('viewer.saveDescription')} variant="secondary" onPress={handleSaveDescription} />
      </CollapsibleSection>

      {location !== null ? (
        <LocationMapCard
          latitude={location.latitude}
          longitude={location.longitude}
          placeName={location.placeName}
          label={item.filename}
        />
      ) : null}

      <MediaInfo item={item} />

      <View style={styles.section}>
        {item.kind === 'image' && item.fileUri !== null ? (
          <AppButton
            label={aiBusy ? t('viewer.analyzingAi') : t('viewer.analyzeAi')}
            onPress={() => void handleAnalyzeAi()}
            disabled={aiBusy}
          />
        ) : null}
        {item.kind === 'image' && item.fileUri !== null ? (
          <AppButton label={t('viewer.edit')} variant="secondary" onPress={() => push('editor', { id: item.id })} />
        ) : null}
        {item.kind === 'video' && item.fileUri !== null && isVideoTrimAvailable ? (
          <AppButton label={t('viewer.trim')} onPress={() => push('videoTrim', { id: item.id })} />
        ) : null}
        {item.fileUri !== null ? (
          <AppButton label={t('common.share')} variant="secondary" onPress={() => void handleShareMedia()} />
        ) : null}
        <AppButton label={item.hidden ? t('viewer.unhide') : t('viewer.hide')} variant="secondary" onPress={handleToggleHidden} />
        <AppButton label={t('viewer.delete')} variant="danger" onPress={handleDelete} />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  centerText: { textAlign: 'center' },
  mediaPlaceholder: { width: '100%', alignItems: 'center', justifyContent: 'center', padding: 24 },
  zoomBadge: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    backgroundColor: 'rgba(15, 15, 25, 0.72)',
    borderRadius: 20,
    padding: 8,
  },
  accordionCard: {
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  accordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 36,
  },
  accordionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  accordionBody: {
    gap: 10,
    paddingTop: 10,
  },
  summaryDots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  miniDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  section: { gap: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  touch: { minWidth: 40, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  star: { fontSize: 32, lineHeight: 38 },
  colorDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  check: { color: CHECK_COLOR, fontWeight: '700', fontSize: 15 },
  keywordChip: { minHeight: 40, paddingHorizontal: 14, justifyContent: 'center', borderWidth: 1 },
});
