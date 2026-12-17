import { Ionicons } from '@expo/vector-icons';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type ImageSourcePropType,
  type ListRenderItemInfo,
} from 'react-native';
import { useTranslation } from 'react-i18next';

import { authenticateDevice } from '../../modules/luminalab-video';
import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { AppTextInput } from '../components/AppTextInput';
import { IconButton, type IconName } from '../components/IconButton';
import { LocationMapCard } from '../components/LocationMapCard';
import { ScreenContainer } from '../components/ScreenContainer';
import { UpgradeModal } from '../components/UpgradeModal';
import { VideoThumbnail } from '../components/VideoThumbnail';
import { APP_INFO } from '../config/appInfo';
import { COLOR_TAG_HEX } from '../config/colorTags';
import { addMediaItems, deleteMediaItem, listTags, queryMedia } from '../db/projectsRepository';
import { buildRows, type GalleryRow } from '../gallery/sections';
import { useNavigation } from '../navigation/NavigationContext';
import {
  CAMERA_PERMISSION_DENIED,
  captureWithCamera,
  consumeSharedMedia,
  importSharedMedia,
  pickFromGallery,
  type CameraCaptureMode,
} from '../services/devicePicker';
import { resolveLocationsForItems, type ResolvedLocation } from '../services/locationIndex';
import { checkProAccess, recordMediaImports, type ProAccessStatus } from '../services/proGate';
import { backfillTakenAt } from '../services/takenAtBackfill';
import {
  getGalleryPlace,
  getGalleryQuery,
  getGallerySearch,
  getGalleryViewMode,
  getGalleryYear,
  setGalleryPlace,
  setGalleryQuery,
  setGallerySearch,
  setGalleryViewMode,
  setGalleryYear,
  type GalleryViewMode as ViewMode,
} from '../state/galleryState';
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

const LOGO: ImageSourcePropType = require('../../assets/logo.png') as ImageSourcePropType;
const FILTERS: readonly GalleryFilter[] = ['all', 'photos', 'videos', 'favorites', 'tag'];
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
const LIST_THUMB_SIZE = 68;
const CARD_PREVIEW_HEIGHT = 210;
const STARS = [1, 2, 3, 4, 5] as const;
const OVERLAY_BACKGROUND = 'rgba(0, 0, 0, 0.6)';
const OVERLAY_TEXT = '#FFFFFF';

const VIEW_MODE_ICONS: Readonly<Record<ViewMode, IconName>> = {
  grid: 'list-outline',
  list: 'albums-outline',
  cards: 'grid-outline',
};

function nextViewMode(current: ViewMode): ViewMode {
  if (current === 'grid') {
    return 'list';
  }
  if (current === 'list') {
    return 'cards';
  }
  return 'grid';
}
function isColorTag(value: string): value is ColorTag {
  return (COLOR_TAGS as readonly string[]).includes(value);
}

function itemYear(item: MediaItem): number {
  return new Date(item.takenAt ?? item.createdAt).getFullYear();
}

interface ChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  dotColor?: string;
  icon?: IconName;
}

function Chip({ label, selected, onPress, dotColor, icon }: ChipProps): ReactElement {
  const { theme } = useTheme();
  const foreground = selected ? theme.colors.accentText : theme.colors.textPrimary;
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
      {icon !== undefined ? <Ionicons name={icon} size={20} color={foreground} /> : null}
      {icon === undefined || selected ? (
        <AppText style={{ color: foreground, fontWeight: '600' }}>{label}</AppText>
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
  selectionMode: boolean;
  selected: boolean;
  onPress: (id: string) => void;
  onLongPress: (id: string) => void;
}

const MediaTile = memo(function MediaTile({
  item,
  size,
  accessibilityLabel,
  videoLabel,
  missingLabel,
  selectionMode,
  selected,
  onPress,
  onLongPress,
}: MediaTileProps): ReactElement {
  const { theme } = useTheme();
  const showImage = item.kind === 'image' && item.fileUri !== null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={selectionMode ? { selected } : undefined}
      onPress={() => onPress(item.id)}
      onLongPress={() => onLongPress(item.id)}
      delayLongPress={280}
      style={({ pressed }) => [
        styles.tile,
        {
          width: size,
          height: size,
          backgroundColor: theme.colors.surfaceAlt,
          borderRadius: Math.min(theme.radius, 12),
          borderWidth: selected ? 3 : 0,
          borderColor: selected ? theme.colors.accent : 'transparent',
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
      {item.kind === 'video' && item.fileUri !== null ? (
        <VideoThumbnail uri={item.fileUri} style={StyleSheet.absoluteFill} />
      ) : null}
      {selectionMode ? (
        <View
          style={[
            styles.selectBadge,
            {
              backgroundColor: selected ? theme.colors.accent : OVERLAY_BACKGROUND,
              borderColor: OVERLAY_TEXT,
            },
          ]}
        >
          {selected ? <Ionicons name="checkmark" size={16} color={theme.colors.accentText} /> : null}
        </View>
      ) : null}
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
interface MediaDetailItemProps {
  item: MediaItem;
  location?: ResolvedLocation;
  language: string;
  accessibilityLabel: string;
  videoLabel: string;
  missingLabel: string;
  selectionMode: boolean;
  selected: boolean;
  onPress: (id: string) => void;
  onLongPress: (id: string) => void;
}

const MediaListItem = memo(function MediaListItem({
  item,
  language,
  accessibilityLabel,
  videoLabel,
  missingLabel,
  selectionMode,
  selected,
  onPress,
  onLongPress,
}: MediaDetailItemProps): ReactElement {
  const { theme } = useTheme();
  const showImage = item.kind === 'image' && item.fileUri !== null;
  const timestamp = item.takenAt ?? item.createdAt;
  const timeText = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit' }).format(new Date(timestamp));
    } catch {
      return '';
    }
  }, [timestamp, language]);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={selectionMode ? { selected } : undefined}
      onPress={() => onPress(item.id)}
      onLongPress={() => onLongPress(item.id)}
      delayLongPress={280}
      style={({ pressed }) => [
        styles.listItem,
        {
          backgroundColor: theme.colors.surface,
          borderColor: selected ? theme.colors.accent : theme.colors.border,
          borderWidth: selected ? 2 : 1,
          borderRadius: Math.min(theme.radius, 12),
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <View style={[styles.listThumb, { backgroundColor: theme.colors.surfaceAlt, borderRadius: Math.min(theme.radius, 8) }]}>
        {showImage && item.fileUri !== null ? (
          <Image source={{ uri: item.fileUri }} style={styles.tileImage} resizeMode="cover" resizeMethod="resize" />
        ) : (
          <View style={styles.tilePlaceholder}>
            <AppText variant="caption" style={styles.centerText}>
              {item.fileUri === null ? missingLabel : videoLabel}
            </AppText>
          </View>
        )}
        {item.kind === 'video' && item.fileUri !== null ? (
          <VideoThumbnail uri={item.fileUri} style={StyleSheet.absoluteFill} />
        ) : null}
        {item.kind === 'video' ? (
          <View style={[styles.badge, styles.badgeTopRight]}>
            <AppText variant="caption" style={styles.badgeText}>
              {'\u25B6'}
            </AppText>
          </View>
        ) : null}
      </View>

      <View style={styles.listBody}>
        <AppText numberOfLines={1} style={styles.listTitle}>
          {item.filename}
        </AppText>
        <View style={styles.listMetaRow}>
          {timeText.length > 0 ? <AppText variant="caption">{timeText}</AppText> : null}
          {item.rating > 0 ? (
            <AppText variant="caption" style={{ color: theme.colors.accent, fontWeight: '600' }}>
              {`\u2605 ${item.rating}`}
            </AppText>
          ) : null}
          {item.colorTags.length > 0 ? (
            <View style={styles.listDotRow}>
              {item.colorTags.map((tag) => (
                <View key={tag} style={[styles.dot, { backgroundColor: COLOR_TAG_HEX[tag] }]} />
              ))}
            </View>
          ) : null}
        </View>
      </View>

      {selectionMode ? (
        <View
          style={[
            styles.listSelectBadge,
            {
              backgroundColor: selected ? theme.colors.accent : 'transparent',
              borderColor: selected ? theme.colors.accent : theme.colors.border,
            },
          ]}
        >
          {selected ? <Ionicons name="checkmark" size={16} color={theme.colors.accentText} /> : null}
        </View>
      ) : null}
    </Pressable>
  );
});
const MediaCardItem = memo(function MediaCardItem({
  item,
  location,
  language,
  accessibilityLabel,
  videoLabel,
  missingLabel,
  selectionMode,
  selected,
  onPress,
  onLongPress,
}: MediaDetailItemProps): ReactElement {
  const { theme } = useTheme();
  const showImage = item.kind === 'image' && item.fileUri !== null;
  const timestamp = item.takenAt ?? item.createdAt;
  const timeText = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit' }).format(new Date(timestamp));
    } catch {
      return '';
    }
  }, [timestamp, language]);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={selectionMode ? { selected } : undefined}
      onPress={() => onPress(item.id)}
      onLongPress={() => onLongPress(item.id)}
      delayLongPress={280}
      style={({ pressed }) => [
        styles.cardItem,
        {
          backgroundColor: theme.colors.surface,
          borderColor: selected ? theme.colors.accent : theme.colors.border,
          borderWidth: selected ? 2 : 1,
          borderRadius: Math.min(theme.radius, 14),
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <View style={[styles.cardMediaBox, { backgroundColor: theme.colors.surfaceAlt }]}>
        {showImage && item.fileUri !== null ? (
          <Image source={{ uri: item.fileUri }} style={styles.tileImage} resizeMode="cover" resizeMethod="resize" />
        ) : (
          <View style={styles.tilePlaceholder}>
            <AppText variant="caption" style={styles.centerText}>
              {item.fileUri === null ? missingLabel : videoLabel}
            </AppText>
          </View>
        )}
        {item.kind === 'video' && item.fileUri !== null ? (
          <VideoThumbnail uri={item.fileUri} style={StyleSheet.absoluteFill} />
        ) : null}
        {selectionMode ? (
          <View
            style={[
              styles.selectBadge,
              {
                backgroundColor: selected ? theme.colors.accent : OVERLAY_BACKGROUND,
                borderColor: OVERLAY_TEXT,
              },
            ]}
          >
            {selected ? <Ionicons name="checkmark" size={16} color={theme.colors.accentText} /> : null}
          </View>
        ) : null}
        {item.kind === 'video' ? (
          <View style={[styles.badge, styles.badgeTopRight]}>
            <AppText variant="caption" style={styles.badgeText}>
              {'\u25B6'}
            </AppText>
          </View>
        ) : null}
      </View>

      <View style={styles.cardBody}>
        <View style={styles.cardHeaderRow}>
          <AppText numberOfLines={1} style={[styles.listTitle, styles.flex]}>
            {item.filename}
          </AppText>
          {timeText.length > 0 ? <AppText variant="caption">{timeText}</AppText> : null}
        </View>

        <View style={styles.cardMetaRow}>
          <View style={styles.cardStarsRow}>
            {STARS.map((value) => {
              const filled = value <= item.rating;
              return (
                <AppText
                  key={value}
                  style={{ color: filled ? theme.colors.accent : theme.colors.textSecondary, fontSize: 16 }}
                >
                  {filled ? '\u2605' : '\u2606'}
                </AppText>
              );
            })}
          </View>

          {item.colorTags.length > 0 ? (
            <View style={styles.listDotRow}>
              {item.colorTags.map((tag) => (
                <View key={tag} style={[styles.cardColorDot, { backgroundColor: COLOR_TAG_HEX[tag] }]} />
              ))}
            </View>
          ) : null}
        </View>

        {item.keywords.length > 0 ? (
          <View style={styles.cardTagWrap}>
            {item.keywords.map((keyword) => (
              <View
                key={keyword}
                style={[
                  styles.cardKeywordPill,
                  { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
                ]}
              >
                <AppText variant="caption">{keyword}</AppText>
              </View>
            ))}
          </View>
        ) : null}

        {item.description !== null && item.description.trim().length > 0 ? (
          <AppText variant="caption" numberOfLines={3}>
            {item.description}
          </AppText>
        ) : null}

        {location !== undefined ? (
          <LocationMapCard
            latitude={location.latitude}
            longitude={location.longitude}
            placeName={location.place}
            label={item.filename}
          />
        ) : null}
      </View>
    </Pressable>
  );
});

type ShareModalState =
  | { status: 'importing' }
  | { status: 'done'; count: number }
  | { status: 'error' }
  | null;
export function GalleryScreen(): ReactElement {
  const { t, i18n } = useTranslation();
  const { theme } = useTheme();
  const { push } = useNavigation();
  const { width } = useWindowDimensions();

  const [query, setQuery] = useState<GalleryQuery>(getGalleryQuery);
  const [viewMode, setViewModeState] = useState<ViewMode>(getGalleryViewMode);
  const [selectedYear, setSelectedYearState] = useState<number | null>(getGalleryYear);
  const [yearBarOpen, setYearBarOpen] = useState<boolean>(() => getGalleryYear() !== null);
  const [selectedPlace, setSelectedPlaceState] = useState<string | null>(getGalleryPlace);
  const [placeBarOpen, setPlaceBarOpen] = useState<boolean>(() => getGalleryPlace() !== null);
  const [searchText, setSearchTextState] = useState<string>(getGallerySearch);
  const [searchOpen, setSearchOpen] = useState<boolean>(() => getGallerySearch().length > 0);
  const [locationById, setLocationById] = useState<Readonly<Record<string, ResolvedLocation>>>({});
  const [items, setItems] = useState<MediaItem[]>([]);
  const [tags, setTags] = useState<TagCount[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [deviceBusy, setDeviceBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [shareModal, setShareModal] = useState<ShareModalState>(null);
  const [selectedIds, setSelectedIds] = useState<readonly string[]>([]);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [proStatus, setProStatus] = useState<ProAccessStatus | null>(null);

  const queryRef = useRef(query);
  const itemsCountRef = useRef(0);
  const requestRef = useRef(0);
  const shareLockRef = useRef(false);
  const authBusyRef = useRef(false);

  const setViewMode = useCallback((next: ViewMode | ((prev: ViewMode) => ViewMode)): void => {
    setViewModeState((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      setGalleryViewMode(resolved);
      return resolved;
    });
  }, []);

  const setSelectedYear = useCallback((next: number | null): void => {
    setSelectedYearState(next);
    setGalleryYear(next);
  }, []);

  const setSelectedPlace = useCallback((next: string | null): void => {
    setSelectedPlaceState(next);
    setGalleryPlace(next);
  }, []);

  const setSearchText = useCallback((next: string): void => {
    setSearchTextState(next);
    setGallerySearch(next);
  }, []);

  const selectionMode = selectedIds.length > 0;
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const ensureCanImport = useCallback(async (): Promise<boolean> => {
    const status = await checkProAccess(itemsCountRef.current);
    setProStatus(status);
    if (status.limitReached) {
      setUpgradeOpen(true);
      return false;
    }
    return true;
  }, []);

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
      itemsCountRef.current = media.length;
      setItems(media);
      setTags(tagList);
      setLoadFailed(false);
      void checkProAccess(media.length)
        .then((status) => {
          if (requestId === requestRef.current) {
            setProStatus(status);
          }
        })
        .catch(() => undefined);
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

  const checkSharedIncoming = useCallback(async (): Promise<void> => {
    if (shareLockRef.current) {
      return;
    }
    const entries = consumeSharedMedia();
    if (entries.length === 0) {
      return;
    }
    const allowed = await ensureCanImport();
    if (!allowed) {
      return;
    }
    shareLockRef.current = true;
    setShareModal({ status: 'importing' });
    try {
      const shared = await importSharedMedia(LIBRARY_ID, entries);
      if (shared.length > 0) {
        await addMediaItems(LIBRARY_ID, shared);
        await recordMediaImports(shared.length, itemsCountRef.current + shared.length);
        refresh();
        setShareModal({ status: 'done', count: shared.length });
      } else {
        setShareModal(null);
      }
    } catch {
      setShareModal({ status: 'error' });
    } finally {
      shareLockRef.current = false;
    }
  }, [ensureCanImport, refresh]);

  useEffect(() => {
    queryRef.current = query;
    setGalleryQuery(query);
    setSelectedIds([]);
    void load(query);
  }, [query, load]);

  useEffect(() => {
    let active = true;
    if (items.length === 0) {
      setLocationById({});
      return undefined;
    }
    resolveLocationsForItems(items)
      .then((map) => {
        if (active) {
          setLocationById(map);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [items]);

  useEffect(() => {
    const triggerCheck = (): void => {
      setTimeout(() => {
        void checkSharedIncoming();
      }, 450);
    };
    triggerCheck();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        triggerCheck();
      } else if (state === 'background' && queryRef.current.filter === 'hidden') {
        setLoading(true);
        setQuery({ filter: 'all', tag: null });
      }
    });
    return () => sub.remove();
  }, [checkSharedIncoming]);

  useEffect(() => {
    let active = true;
    backfillTakenAt()
      .then((updated) => {
        if (active && updated > 0) {
          refresh();
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [refresh]);
  const toggleSelect = useCallback((id: string): void => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((entry) => entry !== id) : [...prev, id]));
  }, []);

  const handleTilePress = useCallback(
    (id: string): void => {
      if (selectedIds.length > 0) {
        toggleSelect(id);
        return;
      }
      push('viewer', { id });
    },
    [selectedIds.length, toggleSelect, push],
  );

  const handleTileLongPress = useCallback((id: string): void => {
    setSelectedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }, []);

  const handleBatchDelete = (): void => {
    if (selectedIds.length === 0 || deleteBusy) {
      return;
    }
    Alert.alert(t('viewer.deleteTitle'), t('viewer.deleteMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('viewer.delete'),
        style: 'destructive',
        onPress: () => {
          void (async () => {
            setDeleteBusy(true);
            try {
              for (const id of selectedIds) {
                await deleteMediaItem(id);
              }
              setSelectedIds([]);
              refresh();
            } catch {
              setNotice(t('viewer.saveFailed'));
            } finally {
              setDeleteBusy(false);
            }
          })();
        },
      },
    ]);
  };

  const handleDevicePick = async (): Promise<void> => {
    if (deviceBusy) {
      return;
    }
    const allowed = await ensureCanImport();
    if (!allowed) {
      return;
    }
    setDeviceBusy(true);
    setNotice(null);
    try {
      const picked = await pickFromGallery(LIBRARY_ID);
      if (picked.length > 0) {
        await addMediaItems(LIBRARY_ID, picked);
        await recordMediaImports(picked.length, itemsCountRef.current + picked.length);
        setNotice(t('gallery.deviceAdded', { count: picked.length }));
        refresh();
      }
    } catch {
      setNotice(t('gallery.deviceFailed'));
    } finally {
      setDeviceBusy(false);
    }
  };

  const runCameraCapture = async (mode: CameraCaptureMode): Promise<void> => {
    if (deviceBusy) {
      return;
    }
    setDeviceBusy(true);
    setNotice(null);
    try {
      const captured = await captureWithCamera(LIBRARY_ID, mode);
      if (captured.length > 0) {
        await addMediaItems(LIBRARY_ID, captured);
        await recordMediaImports(captured.length, itemsCountRef.current + captured.length);
        setNotice(t('gallery.deviceAdded', { count: captured.length }));
        refresh();
      }
    } catch (error) {
      if (error instanceof Error && error.message === CAMERA_PERMISSION_DENIED) {
        setNotice(t('gallery.cameraPermissionDenied'));
      } else {
        setNotice(t('gallery.cameraFailed'));
      }
    } finally {
      setDeviceBusy(false);
    }
  };

  const handleCameraPress = (): void => {
    if (deviceBusy) {
      return;
    }
    void (async () => {
      const allowed = await ensureCanImport();
      if (!allowed) {
        return;
      }
      Alert.alert(t('gallery.captureWithCamera'), undefined, [
        { text: t('gallery.capturePhoto'), onPress: () => void runCameraCapture('image') },
        { text: t('gallery.captureVideo'), onPress: () => void runCameraCapture('video') },
        { text: t('common.cancel'), style: 'cancel' },
      ]);
    })();
  };

  const handleToggleSearch = (): void => {
    setSearchOpen((prev) => {
      const next = !prev;
      if (!next) {
        setSearchText('');
      }
      return next;
    });
  };

  const selectFilter = (filter: GalleryFilter): void => {
    setLoading(true);
    setQuery((prev) => ({ filter, tag: filter === 'tag' ? prev.tag : null }));
  };

  const selectTag = (entry: TagCount): void => {
    setLoading(true);
    setQuery({ filter: 'tag', tag: { kind: entry.kind, value: entry.tag } });
  };

  const handleToggleHiddenFilter = async (): Promise<void> => {
    if (query.filter === 'hidden') {
      selectFilter('all');
      return;
    }
    if (authBusyRef.current) {
      return;
    }
    authBusyRef.current = true;
    try {
      const ok = await authenticateDevice(t('gallery.filters.hidden'), t('viewer.hiddenNotice'));
      if (ok) {
        selectFilter('hidden');
      }
    } finally {
      authBusyRef.current = false;
    }
  };

  const availableYears = useMemo(() => {
    const years = new Set<number>();
    for (const item of items) {
      const y = itemYear(item);
      if (!Number.isNaN(y)) {
        years.add(y);
      }
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [items]);

  const availablePlaces = useMemo(() => {
    const places = new Set<string>();
    for (const item of items) {
      const place = locationById[item.id]?.place;
      if (place !== undefined && place.length > 0) {
        places.add(place);
      }
    }
    return Array.from(places).sort((a, b) => a.localeCompare(b));
  }, [items, locationById]);

  const visibleItems = useMemo(() => {
    const needle = searchText.trim().toLocaleLowerCase();
    return items.filter((item) => {
      if (selectedYear !== null && itemYear(item) !== selectedYear) {
        return false;
      }
      if (selectedPlace !== null && locationById[item.id]?.place !== selectedPlace) {
        return false;
      }
      if (needle.length > 0) {
        const place = locationById[item.id]?.place ?? '';
        const colorLabels = item.colorTags.map((tag) => t(`tags.colors.${tag}`)).join(' ');
        const haystack = [
          item.filename,
          item.description ?? '',
          item.keywords.join(' '),
          colorLabels,
          place,
        ]
          .join('\n')
          .toLocaleLowerCase();
        if (!haystack.includes(needle)) {
          return false;
        }
      }
      return true;
    });
  }, [items, selectedYear, selectedPlace, locationById, searchText, t]);

  const activeColumns = viewMode === 'grid' ? COLUMNS : 1;
  const tileSize = Math.max(64, Math.floor((width - PADDING * 2 - GAP * (COLUMNS - 1)) / COLUMNS));
  const language = i18n.language;
  const todayLabel = t('gallery.today');
  const yesterdayLabel = t('gallery.yesterday');

  const rows = useMemo(
    () => buildRows(visibleItems, activeColumns, { today: todayLabel, yesterday: yesterdayLabel }, language),
    [visibleItems, activeColumns, todayLabel, yesterdayLabel, language],
  );  const renderRow = useCallback(
    ({ item: row }: ListRenderItemInfo<GalleryRow>): ReactElement => {
      if (row.kind === 'header') {
        return (
          <AppText variant="heading" accessibilityRole="header" style={styles.sectionHeader}>
            {row.title}
          </AppText>
        );
      }
      if (viewMode === 'list') {
        return (
          <View style={styles.listGroup}>
            {row.items.map((media) => (
              <MediaListItem
                key={media.id}
                item={media}
                location={locationById[media.id]}
                language={language}
                accessibilityLabel={
                  media.rating > 0
                    ? `${media.filename}, ${t('gallery.ratingLabel', { count: media.rating })}`
                    : media.filename
                }
                videoLabel={t('gallery.video')}
                missingLabel={t('gallery.missingFile')}
                selectionMode={selectionMode}
                selected={selectedSet.has(media.id)}
                onPress={handleTilePress}
                onLongPress={handleTileLongPress}
              />
            ))}
          </View>
        );
      }
      if (viewMode === 'cards') {
        return (
          <View style={styles.cardGroup}>
            {row.items.map((media) => (
              <MediaCardItem
                key={media.id}
                item={media}
                location={locationById[media.id]}
                language={language}
                accessibilityLabel={
                  media.rating > 0
                    ? `${media.filename}, ${t('gallery.ratingLabel', { count: media.rating })}`
                    : media.filename
                }
                videoLabel={t('gallery.video')}
                missingLabel={t('gallery.missingFile')}
                selectionMode={selectionMode}
                selected={selectedSet.has(media.id)}
                onPress={handleTilePress}
                onLongPress={handleTileLongPress}
              />
            ))}
          </View>
        );
      }
      return (
        <View style={styles.tileRow}>
          {row.items.map((media) => (
            <MediaTile
              key={media.id}
              item={media}
              size={tileSize}
              accessibilityLabel={
                media.rating > 0
                  ? `${media.filename}, ${t('gallery.ratingLabel', { count: media.rating })}`
                  : media.filename
              }
              videoLabel={t('gallery.video')}
              missingLabel={t('gallery.missingFile')}
              selectionMode={selectionMode}
              selected={selectedSet.has(media.id)}
              onPress={handleTilePress}
              onLongPress={handleTileLongPress}
            />
          ))}
        </View>
      );
    },
    [viewMode, locationById, language, tileSize, t, selectionMode, selectedSet, handleTilePress, handleTileLongPress],
  );

  const tagLabel = (entry: TagCount): string =>
    entry.kind === 'color' && isColorTag(entry.tag) ? t(`tags.colors.${entry.tag}`) : entry.tag;

  const emptyText = (): string => {
    if (query.filter === 'tag' && query.tag === null) {
      return tags.length > 0 ? t('gallery.pickTag') : t('gallery.noTags');
    }
    return query.filter === 'all' && selectedYear === null && selectedPlace === null && searchText.trim().length === 0
      ? t('gallery.emptyDevice')
      : t('gallery.emptyFiltered');
  };

  const handleToggleYearBar = (): void => {
    setYearBarOpen((prev) => {
      const next = !prev;
      if (!next) {
        setSelectedYear(null);
      }
      return next;
    });
  };

  const handleTogglePlaceBar = (): void => {
    setPlaceBarOpen((prev) => {
      const next = !prev;
      if (!next) {
        setSelectedPlace(null);
      }
      return next;
    });
  };

  return (
    <ScreenContainer scroll={false}>
      <UpgradeModal
        visible={upgradeOpen}
        status={proStatus}
        onClose={() => setUpgradeOpen(false)}
        onUnlocked={() => {
          setNotice(t('pro.unlockedNotice'));
          refresh();
        }}
      />

      <Modal
        visible={shareModal !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (shareModal?.status !== 'importing') {
            setShareModal(null);
          }
        }}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                borderRadius: theme.radius,
              },
            ]}
          >
            {shareModal?.status === 'importing' ? (
              <>
                <ActivityIndicator size="large" color={theme.colors.accent} />
                <AppText variant="heading" style={styles.centerText}>
                  {t('gallery.importing')}
                </AppText>
              </>
            ) : null}

            {shareModal?.status === 'done' ? (
              <>
                <Ionicons name="checkmark-circle" size={48} color={theme.colors.accent} />
                <AppText variant="heading" style={styles.centerText}>
                  {t('gallery.deviceAdded', { count: shareModal.count })}
                </AppText>
                <AppButton label={t('common.close')} onPress={() => setShareModal(null)} />
              </>
            ) : null}

            {shareModal?.status === 'error' ? (
              <>
                <Ionicons name="alert-circle" size={48} color="#EF4444" />
                <AppText variant="heading" tone="danger" style={styles.centerText}>
                  {t('gallery.deviceFailed')}
                </AppText>
                <AppButton label={t('common.close')} variant="secondary" onPress={() => setShareModal(null)} />
              </>
            ) : null}
          </View>
        </View>
      </Modal>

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

      {selectionMode ? (
        <View style={styles.actionRow}>
          <View style={styles.selectionLeft}>
            <IconButton
              icon="close-outline"
              label={t('common.cancel')}
              variant="plain"
              onPress={() => setSelectedIds([])}
              disabled={deleteBusy}
            />
            <AppText variant="heading">{String(selectedIds.length)}</AppText>
          </View>
          <IconButton
            icon="trash-outline"
            label={t('viewer.delete')}
            variant="primary"
            onPress={handleBatchDelete}
            disabled={deleteBusy}
          />
        </View>
      ) : (
        <View style={styles.actionRow}>
          <View style={styles.leftActions}>
            <IconButton
              icon="phone-portrait-outline"
              label={t('gallery.loadFromDevice')}
              variant="primary"
              onPress={() => void handleDevicePick()}
              disabled={deviceBusy}
            />
            <IconButton
              icon="camera-outline"
              label={t('gallery.captureWithCamera')}
              variant="primary"
              onPress={handleCameraPress}
              disabled={deviceBusy}
            />
            <IconButton
              icon={query.filter === 'hidden' ? 'eye-outline' : 'eye-off-outline'}
              label={t('gallery.filters.hidden')}
              variant={query.filter === 'hidden' ? 'primary' : 'plain'}
              onPress={() => void handleToggleHiddenFilter()}
            />
            <IconButton
              icon="search-outline"
              label={t('gallery.search')}
              variant={searchOpen || searchText.length > 0 ? 'primary' : 'plain'}
              onPress={handleToggleSearch}
            />
          </View>
          <View style={styles.rightActions}>
            <IconButton
              icon={VIEW_MODE_ICONS[viewMode]}
              label={t('gallery.filterLabel')}
              variant="plain"
              onPress={() => setViewMode(nextViewMode)}
            />
            <IconButton icon="settings-outline" label={t('gallery.settings')} variant="plain" onPress={() => push('settings')} />
          </View>
        </View>
      )}
      {searchOpen && !selectionMode ? (
        <View style={styles.searchRow}>
          <AppTextInput
            value={searchText}
            onChangeText={setSearchText}
            placeholder={t('gallery.searchPlaceholder')}
            accessibilityLabel={t('gallery.search')}
            returnKeyType="search"
            autoFocus={searchText.length === 0}
            style={styles.searchInput}
          />
          <IconButton
            icon="close-outline"
            label={t('common.close')}
            variant="plain"
            onPress={() => {
              setSearchText('');
              setSearchOpen(false);
            }}
          />
        </View>
      ) : null}

      {deviceBusy || deleteBusy ? (
        <View style={styles.busyRow}>
          <ActivityIndicator color={theme.colors.accent} />
          <AppText variant="caption">{t('gallery.importing')}</AppText>
        </View>
      ) : null}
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
        {availableYears.length > 0 ? (
          <Chip
            label={selectedYear !== null ? String(selectedYear) : t('info.year')}
            icon="calendar-outline"
            selected={yearBarOpen || selectedYear !== null}
            onPress={handleToggleYearBar}
          />
        ) : null}
        {availablePlaces.length > 0 ? (
          <Chip
            label={selectedPlace !== null ? selectedPlace : t('info.location')}
            icon="location-outline"
            selected={placeBarOpen || selectedPlace !== null}
            onPress={handleTogglePlaceBar}
          />
        ) : null}
      </ScrollView>

      {yearBarOpen && availableYears.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chipRow}>
          <Chip
            label={t('gallery.filters.all')}
            selected={selectedYear === null}
            onPress={() => setSelectedYear(null)}
          />
          {availableYears.map((year) => (
            <Chip
              key={String(year)}
              label={String(year)}
              selected={selectedYear === year}
              onPress={() => setSelectedYear(selectedYear === year ? null : year)}
            />
          ))}
        </ScrollView>
      ) : null}

      {placeBarOpen && availablePlaces.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chipRow}>
          <Chip
            label={t('gallery.filters.all')}
            selected={selectedPlace === null}
            onPress={() => setSelectedPlace(null)}
          />
          {availablePlaces.map((place) => (
            <Chip
              key={place}
              label={place}
              selected={selectedPlace === place}
              onPress={() => setSelectedPlace(selectedPlace === place ? null : place)}
            />
          ))}
        </ScrollView>
      ) : null}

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

      {loadFailed ? (
        <AppText tone="danger" style={styles.notice}>
          {t('gallery.loadFailed')}
        </AppText>
      ) : null}

      <FlatList
        style={styles.flex}
        data={rows}
        keyExtractor={(row) => `${viewMode}-${selectedYear ?? 'all'}-${selectedPlace ?? 'all'}-${row.key}`}
        renderItem={renderRow}
        contentContainerStyle={styles.listContent}
        initialNumToRender={10}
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
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 340,
    padding: 24,
    borderWidth: 1,
    alignItems: 'center',
    gap: 16,
  },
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
  leftActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: PADDING,
    paddingBottom: 6,
  },
  searchInput: {
    flex: 1,
    minHeight: 44,
  },
  selectionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  busyRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: PADDING, paddingBottom: 8 },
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
  listContent: { padding: PADDING, gap: GAP, flexGrow: 1 },
  sectionHeader: { paddingTop: 12, paddingBottom: 4 },
  tileRow: { flexDirection: 'row', gap: GAP },
  tile: { overflow: 'hidden' },
  tileImage: { width: '100%', height: '100%' },
  tilePlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 6 },
  centerText: { textAlign: 'center' },
  selectBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listGroup: { gap: 8 },
  listItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    gap: 12,
  },
  listThumb: {
    width: LIST_THUMB_SIZE,
    height: LIST_THUMB_SIZE,
    overflow: 'hidden',
  },
  listBody: {
    flex: 1,
    gap: 4,
  },
  listTitle: {
    fontWeight: '600',
  },
  listMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  listDotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  listSelectBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardGroup: { gap: 12 },
  cardItem: {
    overflow: 'hidden',
  },
  cardMediaBox: {
    width: '100%',
    height: CARD_PREVIEW_HEIGHT,
    overflow: 'hidden',
  },
  cardBody: {
    padding: 12,
    gap: 8,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cardMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardStarsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  cardColorDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  cardTagWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  cardKeywordPill: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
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

