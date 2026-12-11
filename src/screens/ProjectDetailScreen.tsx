import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { Alert, Image, Linking, Platform, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useTranslation } from 'react-i18next';

import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { AppTextInput } from '../components/AppTextInput';
import { ScreenContainer } from '../components/ScreenContainer';
import {
  addMediaItems,
  deleteMediaItem,
  deleteProject,
  getProject,
  listMediaItems,
  updateProject,
} from '../db/projectsRepository';
import { useGooglePhotosImport } from '../hooks/useGooglePhotosImport';
import { useNavigation } from '../navigation/NavigationContext';
import { pickFromGallery } from '../services/devicePicker';
import { deleteMediaFile } from '../services/mediaStorage';
import { exportProjectJson, shareProjectFile } from '../services/projectExchange';
import { getSecret } from '../services/secureStorage';
import { useTheme } from '../theme/ThemeContext';
import type { MediaItem, Project } from '../types/project';

type Status = { kind: 'success' | 'error'; text: string } | null;

export function ProjectDetailScreen(): ReactElement {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { params, pop, push } = useNavigation();
  const projectId = params.projectId ?? '';

  const [project, setProject] = useState<Project | null>(null);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<Status>(null);
  const [googleReady, setGoogleReady] = useState(false);

  const reload = useCallback(async (): Promise<void> => {
    try {
      const loaded = await getProject(projectId);
      setProject(loaded);
      if (loaded !== null) {
        setName(loaded.name);
        setDescription(loaded.description);
        setMedia(await listMediaItems(projectId));
      }
    } catch {
      setStatus({ kind: 'error', text: t('projects.loadFailed') });
    }
  }, [projectId, t]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    const secretName = Platform.OS === 'ios' ? 'googleOAuthClientIdIos' : 'googleOAuthClientIdAndroid';
    void getSecret(secretName)
      .then((value) => setGoogleReady(value !== null))
      .catch(() => setGoogleReady(false));
  }, []);

  const { state, start, cancel, reset } = useGooglePhotosImport(projectId, () => {
    void reload();
  });

  const busy = ['authorizing', 'creating', 'waiting', 'downloading'].includes(state.phase);

  const handleGallery = async (): Promise<void> => {
    try {
      const items = await pickFromGallery(projectId);
      if (items.length > 0) {
        await addMediaItems(projectId, items);
        await reload();
        setStatus({ kind: 'success', text: t('project.galleryAdded', { count: items.length }) });
      }
    } catch {
      setStatus({ kind: 'error', text: t('project.galleryFailed') });
    }
  };

  const handleSave = async (): Promise<void> => {
    if (name.trim().length === 0) {
      return;
    }
    try {
      await updateProject(projectId, name, description);
      setStatus({ kind: 'success', text: t('project.savedChanges') });
      await reload();
    } catch {
      setStatus({ kind: 'error', text: t('projects.loadFailed') });
    }
  };

  const handleShareFile = async (): Promise<void> => {
    try {
      const shared = await shareProjectFile(projectId);
      if (!shared) {
        setStatus({ kind: 'error', text: t('project.shareUnavailable') });
      }
    } catch {
      setStatus({ kind: 'error', text: t('project.shareUnavailable') });
    }
  };

  const handleCopy = async (): Promise<void> => {
    try {
      const json = await exportProjectJson(projectId);
      if (json !== null) {
        await Clipboard.setStringAsync(json);
        setStatus({ kind: 'success', text: t('project.copied') });
      }
    } catch {
      setStatus({ kind: 'error', text: t('project.shareUnavailable') });
    }
  };

  const handleRemoveMedia = (item: MediaItem): void => {
    Alert.alert(t('project.removeMediaTitle'), item.filename, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('project.removeMedia'),
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await deleteMediaItem(item.id);
              if (item.fileUri !== null) {
                deleteMediaFile(item.fileUri);
              }
              await reload();
            } catch {
              setStatus({ kind: 'error', text: t('projects.loadFailed') });
            }
          })();
        },
      },
    ]);
  };

  const handleDelete = (): void => {
    Alert.alert(t('project.deleteTitle'), t('project.deleteMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('project.delete'),
        style: 'destructive',
        onPress: () => {
          void deleteProject(projectId)
            .then(pop)
            .catch(() => setStatus({ kind: 'error', text: t('projects.loadFailed') }));
        },
      },
    ]);
  };

  if (project === null) {
    return (
      <ScreenContainer title={t('projects.title')}>
        <AppText variant="caption">{t('project.notFound')}</AppText>
      </ScreenContainer>
    );
  }

  const progressText =
    state.phase === 'authorizing'
      ? t('photos.authorizing')
      : state.phase === 'creating'
        ? t('photos.creating')
        : state.phase === 'waiting'
          ? t('photos.waiting')
          : state.phase === 'downloading'
            ? t('photos.downloading', { current: state.current, total: state.total })
            : state.phase === 'done'
              ? t('photos.done', { count: state.added })
              : null;

  return (
    <ScreenContainer title={project.name}>
      <View style={styles.block}>
        <AppTextInput value={name} onChangeText={setName} maxLength={120} accessibilityLabel={t('projects.newName')} />
        <AppTextInput
          value={description}
          onChangeText={setDescription}
          multiline
          numberOfLines={3}
          maxLength={2000}
          placeholder={t('project.description')}
          accessibilityLabel={t('project.description')}
          style={styles.description}
        />
        <AppButton label={t('project.saveChanges')} variant="secondary" onPress={() => void handleSave()} />
      </View>

      <View style={styles.block}>
        <AppText variant="heading" accessibilityRole="header">
          {t('project.media')}
        </AppText>
        {media.length === 0 ? <AppText variant="caption">{t('project.noMedia')}</AppText> : null}
        {media.map((item) => (
          <View
            key={item.id}
            style={[
              styles.mediaRow,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radius },
            ]}
          >
            {item.kind === 'image' && item.fileUri !== null ? (
              <Image source={{ uri: item.fileUri }} style={styles.thumb} accessibilityIgnoresInvertColors />
            ) : (
              <View style={[styles.thumb, { backgroundColor: theme.colors.surfaceAlt }]} />
            )}
            <View style={styles.mediaText}>
              <AppText numberOfLines={1}>{item.filename}</AppText>
              <AppText variant="caption">
                {item.kind === 'image' ? t('project.image') : t('project.video')}
                {item.width !== null && item.height !== null ? ` · ${item.width} x ${item.height}` : ''}
              </AppText>
              {item.fileUri === null ? (
                <AppText variant="caption" tone="warning">
                  {t('project.missingFile')}
                </AppText>
              ) : null}
            </View>
            <AppButton label={t('project.removeMedia')} variant="secondary" onPress={() => handleRemoveMedia(item)} />
          </View>
        ))}
      </View>

      <View style={styles.block}>
        <AppButton label={t('project.addFromGallery')} onPress={() => void handleGallery()} disabled={busy} />
        {googleReady ? (
          <AppButton
            label={t('project.addFromGoogle')}
            variant="secondary"
            onPress={() => {
              reset();
              void start();
            }}
            disabled={busy}
          />
        ) : (
          <AppButton label={t('project.googleSetupOptional')} variant="secondary" onPress={() => push('googleSetup')} />
        )}
        {progressText !== null ? (
          <AppText accessibilityLiveRegion="polite">{progressText}</AppText>
        ) : null}
        {state.phase === 'waiting' && state.pickerUri !== null ? (
          <AppButton
            label={t('photos.openAgain')}
            variant="secondary"
            onPress={() => void Linking.openURL(state.pickerUri ?? '')}
          />
        ) : null}
        {busy ? <AppButton label={t('common.cancel')} variant="secondary" onPress={cancel} /> : null}
        {state.phase === 'done' && state.failed > 0 ? (
          <AppText variant="caption" tone="warning">
            {t('photos.someFailed', { count: state.failed })}
          </AppText>
        ) : null}
        {state.phase === 'error' && state.errorCode !== null ? (
          <View style={styles.block}>
            <AppText accessibilityLiveRegion="polite" tone="danger">
              {t(`photos.errors.${state.errorCode}`)}
            </AppText>
            {state.errorCode === 'missing_client_id' ? (
              <AppButton label={t('settings.google')} variant="secondary" onPress={() => push('googleSetup')} />
            ) : null}
          </View>
        ) : null}
      </View>

      <View style={styles.block}>
        <AppText variant="heading" accessibilityRole="header">
          {t('project.collaborate')}
        </AppText>
        <AppText variant="caption">{t('project.collaborateHint')}</AppText>
        <AppButton label={t('project.shareFile')} onPress={() => void handleShareFile()} />
        <AppButton label={t('project.copyJson')} variant="secondary" onPress={() => void handleCopy()} />
      </View>

      {status !== null ? (
        <AppText accessibilityLiveRegion="polite" tone={status.kind === 'success' ? 'success' : 'danger'}>
          {status.text}
        </AppText>
      ) : null}

      <AppButton label={t('project.delete')} variant="danger" onPress={handleDelete} />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  block: { gap: 10 },
  description: { minHeight: 80, textAlignVertical: 'top' },
  mediaRow: { borderWidth: 1, padding: 10, flexDirection: 'row', alignItems: 'center', gap: 10 },
  mediaText: { flex: 1, gap: 2 },
  thumb: { width: 56, height: 56, borderRadius: 8 },
});
