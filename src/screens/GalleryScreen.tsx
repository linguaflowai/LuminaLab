import { Ionicons } from '@expo/vector-icons';
import { memo, useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type ImageSourcePropType,
  type ListRenderItemInfo,
} from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { IconButton, type IconName } from '../components/IconButton';
import { ScreenContainer } from '../components/ScreenContainer';
import { APP_INFO } from '../config/appInfo';
import { COLOR_TAG_HEX } from '../config/colorTags';
import { addMediaItems, listTags, queryMedia } from '../db/projectsRepository';
import { useGooglePhotosImport } from '../hooks/useGooglePhotosImport';
import { useNavigation } from '../navigation/NavigationContext';
import { pickFromGallery } from '../services/devicePicker';
import { getGalleryQuery, setGalleryQuery } from '../state/galleryState';
import { useTheme } from '../theme/ThemeContext';
import {
  COLOR_TAGS,
  LIBRARY_ID,
  type ColorTag,
  type GalleryFilter,
  type GalleryQuery,
  type MediaItem,
  type TagCount,
} from '../types/project';

const FILTERS: readonly GalleryFilter[] = ['all', 'photos', 'videos', 'favorites', 'tag', 'hidden'];
const LOGO: ImageSourcePropType = require('../../assets/logo.png') as ImageSourcePropType;
const FILTER_ICONS: Readonly<Record<GalleryFilter, IconName>> = {
  all: 'grid-outline',
  photos: 'image-outline',
  videos: 'videocam-outline',
  favorites: 'star-outline',
  tag: 'pricetags-outline',
  hidden: 'eye-off-outline',
};
const COLUMNS = 3;
const GAP = 4;
const PADDING = 12;
const BUSY_PHASES = ['authorizing', 'creating', 'waiting', 'downloading'] as const;
const OVERLAY_BACKGROUND = 'rgba(0, 0, 0, 0.6)';
const OVERLAY_TEXT = '#FFFFFF';

function isColorTag(value: string): value is ColorTag {
  return (COLOR_TAGS as readonly string[]).includes(value);
}

interface ChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  dotColor?: string;
  /** Mit Symbol zeigt nur die gewaehlte Schaltflaeche zusaetzlich ihren Text. */
  icon?: IconName;
}

function Chip({ label, selected, onPress, dotColor, icon }: ChipProps): ReactElement {
  const { theme } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? theme.colors.accent : theme.colors.surface,
          borderColor: selected ? theme.colors.accent : theme.colors.border,
          borderRadius: theme.radius,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      {dotColor !== undefined ? <View style={[styles.chipDot, { backgroundColor: dotColor }]} /> : null}
      {icon !== undefined ? (
        <Ionicons name={icon} size={20} color={selected ? theme.colors.accentText : theme.colors.textPrimary} />
      ) : null}
      {icon === undefined || selected ? (
        <AppText style={{ color: selected ? theme.colors.accentText : theme.colors.textPrimary, fontWeight: '600' }}>
          {label}
        </AppText>
      ) : null}
    </Pressable>
  );
}

interface MediaTileProps {
  item: MediaItem;
  size: number;
  accessibilityLabel: string;
  videoLabel: string;
  missingLabel: string;
  onPress: (id: string) => void;
}

const MediaTile = memo(function MediaTile({
  item,
  size,
  accessibilityLabel,
  videoLabel,
  missingLabel,
  onPress,
}: MediaTileProps): ReactElement {
  const { theme } = useTheme();
  const showImage = item.kind === 'image' && item.fileUri !== null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={() => onPress(item.id)}
      style={({ pressed }) => [
        styles.tile,
        {
          width: size,
          height: size,
          backgroundColor: theme.colors.surfaceAlt,
          borderRadius: Math.min(theme.radius, 12),
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      {showImage && item.fileUri !== null ? (
        <Image source={{ uri: item.fileUri }} style={styles.tileImage} resizeMode="cover" resizeMethod="resize" />
      ) : (
        <View style={styles.tilePlaceholder}>
          <AppText variant="caption" style={styles.centerText}>
            {item.fileUri === null ? missingLabel : videoLabel}
          </AppText>
        </View>
      )}
      {item.kind === 'video' ? (
        <View style={[styles.badge, styles.badgeTopRight]}>
          <AppText variant="caption" style={styles.badgeText}>
            {'\u25B6'}
          </AppText>
        </View>
      ) : null}
      {item.rating > 0 ? (
        <View style={[styles.badge, styles.badgeBottomLeft]}>
          <AppText variant="caption" style={styles.badgeText}>
            {`\u2605 ${item.rating}`}
          </AppText>
        </View>
      ) : null}
      {item.colorTags.length > 0 ? (
        <View style={[styles.dotRow, styles.badgeBottomRight]}>
          {item.colorTags.map((tag) => (
            <View key={tag} style={[styles.dot, { backgroundColor: COLOR_TAG_HEX[tag] }]} />
          ))}
        </View>
      ) : null}
    </Pressable>
  );
});

export function GalleryScreen(): ReactElement {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { push } = useNavigation();
  const { width } = useWindowDimensions();

  const [query, setQuery] = useState<GalleryQuery>(getGalleryQuery);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [tags, setTags] = useState<TagCount[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [deviceBusy, setDeviceBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const queryRef = useRef(query);
  const requestRef = useRef(0);

  const load = useCallback(async (next: GalleryQuery): Promise<void> => {
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    try {
      const [media, tagList] = await Promise.all([
        next.filter === 'tag' && next.tag === null ? Promise.resolve<MediaItem[]>([]) : queryMedia(next),
        listTags(),
      ]);
      if (requestId !== requestRef.current) {
        return;
      }
      setItems(media);
      setTags(tagList);
      setLoadFailed(false);
    } catch {
      if (requestId === requestRef.current) {
        setLoadFailed(true);
      }
    } finally {
      if (requestId === requestRef.current) {
        setLoading(false);
      }
    }
  }, []);

  const refresh = useCallback((): void => {
    void load(queryRef.current);
  }, [load]);

  useEffect(() => {
    queryRef.current = query;
    setGalleryQuery(query);
    void load(query);
  }, [query, load]);

  const google = useGooglePhotosImport(LIBRARY_ID, refresh);
  const googleState = google.state;
  const googleBusy = (BUSY_PHASES as readonly string[]).includes(googleState.phase);

  const handleOpen = useCallback(
    (id: string): void => {
      push('viewer', { id });
    },
    [push],
  );

  const handleDevicePick = async (): Promise<void> => {
    if (deviceBusy || googleBusy) {
      return;
    }
    if (googleState.phase === 'done' || googleState.phase === 'error') {
      google.reset();
    }
    setDeviceBusy(true);
    setNotice(null);
    try {
      const picked = await pickFromGallery(LIBRARY_ID);
      if (picked.length > 0) {
        await addMediaItems(LIBRARY_ID, picked);
        setNotice(t('gallery.deviceAdded', { count: picked.length }));
        refresh();
      }
    } catch {
      setNotice(t('gallery.deviceFailed'));
    } finally {
      setDeviceBusy(false);
    }
  };

  const handleGoogle = (): void => {
    if (deviceBusy || googleBusy) {
      return;
    }
    setNotice(null);
    void google.start();
  };

  const selectFilter = (filter: GalleryFilter): void => {
    setLoading(true);
    setQuery((prev) => ({ filter, tag: filter === 'tag' ? prev.tag : null }));
  };

  const selectTag = (entry: TagCount): void => {
    setLoading(true);
    setQuery({ filter: 'tag', tag: { kind: entry.kind, value: entry.tag } });
  };

  const tileSize = Math.max(64, Math.floor((width - PADDING * 2 - GAP * (COLUMNS - 1)) / COLUMNS));

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<MediaItem>): ReactElement => (
      <MediaTile
        item={item}
        size={tileSize}
        accessibilityLabel={
          item.rating > 0 ? `${item.filename}, ${t('gallery.ratingLabel', { count: item.rating })}` : item.filename
        }
        videoLabel={t('gallery.video')}
        missingLabel={t('gallery.missingFile')}
        onPress={handleOpen}
      />
    ),
    [tileSize, t, handleOpen],
  );

  const tagLabel = (entry: TagCount): string =>
    entry.kind === 'color' && isColorTag(entry.tag) ? t(`tags.colors.${entry.tag}`) : entry.tag;

  const renderImportStatus = (): ReactElement | null => {
    if (googleState.phase === 'idle') {
      return null;
    }
    if (googleBusy) {
      return (
        <View style={[styles.statusBox, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radius }]}>
          <View style={styles.statusRow}>
            <ActivityIndicator color={theme.colors.accent} />
            <AppText style={styles.flex}>
              {t(`photos.${googleState.phase}`, { current: googleState.current, total: googleState.total })}
            </AppText>
          </View>
          {googleState.phase === 'waiting' && googleState.pickerUri !== null ? (
            <AppButton
              label={t('photos.openAgain')}
              variant="secondary"
              onPress={() => {
                if (googleState.pickerUri !== null) {
                  void Linking.openURL(googleState.pickerUri).catch(() => undefined);
                }
              }}
            />
          ) : null}
          <AppButton label={t('common.cancel')} variant="secondary" onPress={google.cancel} />
        </View>
      );
    }
    if (googleState.phase === 'done') {
      return (
        <View style={[styles.statusBox, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radius }]}>
          <AppText tone="success">{t('photos.done', { count: googleState.added })}</AppText>
          {googleState.failed > 0 ? (
            <AppText variant="caption">{t('photos.someFailed', { count: googleState.failed })}</AppText>
          ) : null}
          <AppButton label={t('common.ok')} variant="secondary" onPress={google.reset} />
        </View>
      );
    }
    const code = googleState.errorCode ?? 'api_failed';
    const needsSetup = code === 'auth_failed';
    return (
      <View style={[styles.statusBox, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radius }]}>
        <AppText tone="danger">{t(code === 'auth_failed' ? 'google.authFailedHint' : code === 'missing_client_id' ? 'google.unavailableHint' : `photos.errors.${code}`)}</AppText>
        {needsSetup ? (
          <AppButton
            label={t('gallery.openGoogleSettings')}
            variant="secondary"
            onPress={() => {
              google.reset();
              push('googleSetup');
            }}
          />
        ) : null}
        <AppButton label={t('common.ok')} variant="secondary" onPress={google.reset} />
      </View>
    );
  };

  const emptyText = (): string => {
    if (query.filter === 'tag' && query.tag === null) {
      return tags.length > 0 ? t('gallery.pickTag') : t('gallery.noTags');
    }
    return query.filter === 'all' ? t('gallery.emptyHint') : t('gallery.emptyFiltered');
  };

  return (
    <ScreenContainer scroll={false}>
      <View style={styles.brandRow}>
        <Image
          source={LOGO}
          style={styles.logo}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
          importantForAccessibility="no"
        />
        <AppText variant="title" accessibilityRole="header" style={styles.flex} numberOfLines={1} adjustsFontSizeToFit>
          {APP_INFO.name}
        </AppText>
      </View>
      <View style={styles.actionRow}>
        <View style={styles.actionGroup}>
          <IconButton
            icon="logo-google"
            label={t('gallery.loadFromGoogle')}
            variant="primary"
            onPress={handleGoogle}
            disabled={deviceBusy || googleBusy}
          />
          <IconButton
            icon="phone-portrait-outline"
            label={t('gallery.loadFromDevice')}
            onPress={() => void handleDevicePick()}
            disabled={deviceBusy || googleBusy}
          />
        </View>
        <IconButton icon="settings-outline" label={t('gallery.settings')} variant="plain" onPress={() => push('settings')} />
      </View>

      {renderImportStatus()}
      {notice !== null ? (
        <AppText variant="caption" style={styles.notice} accessibilityLiveRegion="polite">
          {notice}
        </AppText>
      ) : null}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipScroll}
        contentContainerStyle={styles.chipRow}
        accessibilityLabel={t('gallery.filterLabel')}
      >
        {FILTERS.map((filter) => (
          <Chip
            key={filter}
            label={t(`gallery.filters.${filter}`)}
            icon={FILTER_ICONS[filter]}
            selected={query.filter === filter}
            onPress={() => selectFilter(filter)}
          />
        ))}
      </ScrollView>

      {query.filter === 'tag' && tags.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chipRow}>
          {tags.map((entry) => (
            <Chip
              key={`${entry.kind}:${entry.tag}`}
              label={`${tagLabel(entry)} (${entry.count})`}
              selected={query.tag?.kind === entry.kind && query.tag.value === entry.tag}
              onPress={() => selectTag(entry)}
              dotColor={entry.kind === 'color' && isColorTag(entry.tag) ? COLOR_TAG_HEX[entry.tag] : undefined}
            />
          ))}
        </ScrollView>
      ) : null}

      {loadFailed ? <AppText tone="danger" style={styles.notice}>{t('gallery.loadFailed')}</AppText> : null}

      <FlatList
        style={styles.flex}
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        numColumns={COLUMNS}
        columnWrapperStyle={styles.columnWrapper}
        contentContainerStyle={styles.listContent}
        initialNumToRender={18}
        windowSize={7}
        removeClippedSubviews
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={theme.colors.accent} style={styles.loader} />
          ) : (
            <AppText variant="caption" style={styles.empty}>
              {emptyText()}
            </AppText>
          )
        }
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: PADDING,
    paddingTop: 12,
  },
  logo: { width: 44, height: 44 },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: PADDING,
    paddingVertical: 8,
  },
  actionGroup: { flexDirection: 'row', gap: 8 },
  statusBox: { marginHorizontal: PADDING, marginBottom: 8, padding: 12, gap: 10, borderWidth: 1 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  notice: { paddingHorizontal: PADDING, paddingBottom: 8 },
  chipScroll: { flexGrow: 0 },
  chipRow: { flexDirection: 'row', gap: 8, paddingHorizontal: PADDING, paddingVertical: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    minWidth: 44,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderWidth: 1,
  },
  chipDot: { width: 12, height: 12, borderRadius: 6 },
  columnWrapper: { gap: GAP },
  listContent: { padding: PADDING, gap: GAP, flexGrow: 1 },
  tile: { overflow: 'hidden' },
  tileImage: { width: '100%', height: '100%' },
  tilePlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 6 },
  centerText: { textAlign: 'center' },
  badge: {
    position: 'absolute',
    backgroundColor: OVERLAY_BACKGROUND,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  badgeText: { color: OVERLAY_TEXT, fontWeight: '600' },
  badgeTopRight: { top: 4, right: 4 },
  badgeBottomLeft: { bottom: 4, left: 4 },
  badgeBottomRight: { bottom: 4, right: 4 },
  dotRow: {
    position: 'absolute',
    flexDirection: 'row',
    gap: 3,
    backgroundColor: OVERLAY_BACKGROUND,
    borderRadius: 8,
    paddingHorizontal: 5,
    paddingVertical: 4,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  loader: { marginTop: 32 },
  empty: { textAlign: 'center', marginTop: 32, paddingHorizontal: 24 },
});
