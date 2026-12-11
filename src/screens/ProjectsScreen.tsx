import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useTranslation } from 'react-i18next';

import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { AppTextInput } from '../components/AppTextInput';
import { ScreenContainer } from '../components/ScreenContainer';
import { createProject, insertProjectBundle, listProjects, projectExists } from '../db/projectsRepository';
import { useNavigation } from '../navigation/NavigationContext';
import { parseProjectJson, pickProjectFileText, ProjectImportError } from '../services/projectExchange';
import { useTheme } from '../theme/ThemeContext';
import type { ImportMode, ProjectSummary } from '../types/project';

type Status = { kind: 'success' | 'error'; text: string } | null;

export function ProjectsScreen(): ReactElement {
  const { t, i18n } = useTranslation();
  const { theme } = useTheme();
  const { push } = useNavigation();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [name, setName] = useState('');
  const [importText, setImportText] = useState('');
  const [status, setStatus] = useState<Status>(null);

  const reload = useCallback(async (): Promise<void> => {
    try {
      setProjects(await listProjects());
    } catch {
      setStatus({ kind: 'error', text: t('projects.loadFailed') });
    }
  }, [t]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const handleCreate = async (): Promise<void> => {
    if (name.trim().length === 0) {
      return;
    }
    try {
      const project = await createProject(name);
      setName('');
      push('projectDetail', { projectId: project.id });
    } catch {
      setStatus({ kind: 'error', text: t('projects.loadFailed') });
    }
  };

  const finishImport = async (raw: string, mode: ImportMode): Promise<void> => {
    try {
      const bundle = parseProjectJson(raw);
      const id = await insertProjectBundle(bundle, mode);
      setImportText('');
      setStatus({ kind: 'success', text: t('projects.importSuccess') });
      await reload();
      push('projectDetail', { projectId: id });
    } catch (error) {
      setStatus({
        kind: 'error',
        text: error instanceof ProjectImportError ? t(`projects.errors.${error.code}`) : t('projects.loadFailed'),
      });
    }
  };

  const runImport = async (raw: string): Promise<void> => {
    try {
      const bundle = parseProjectJson(raw);
      if (await projectExists(bundle.project.id)) {
        Alert.alert(t('projects.conflictTitle'), t('projects.conflictMessage'), [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('projects.conflictCopy'), onPress: () => void finishImport(raw, 'copy') },
          { text: t('projects.conflictReplace'), style: 'destructive', onPress: () => void finishImport(raw, 'replace') },
        ]);
        return;
      }
      await finishImport(raw, 'replace');
    } catch (error) {
      setStatus({
        kind: 'error',
        text: error instanceof ProjectImportError ? t(`projects.errors.${error.code}`) : t('projects.loadFailed'),
      });
    }
  };

  const handleFile = async (): Promise<void> => {
    try {
      const text = await pickProjectFileText();
      if (text !== null) {
        await runImport(text);
      }
    } catch {
      setStatus({ kind: 'error', text: t('projects.fileFailed') });
    }
  };

  const handlePaste = async (): Promise<void> => {
    try {
      const text = await Clipboard.getStringAsync();
      if (text.trim().length === 0) {
        setStatus({ kind: 'error', text: t('theme.clipboardEmpty') });
        return;
      }
      setImportText(text);
      setStatus(null);
    } catch {
      setStatus({ kind: 'error', text: t('projects.fileFailed') });
    }
  };

  return (
    <ScreenContainer title={t('projects.title')}>
      <View style={styles.block}>
        <AppTextInput
          value={name}
          onChangeText={setName}
          placeholder={t('projects.newName')}
          maxLength={120}
          accessibilityLabel={t('projects.newName')}
        />
        <AppButton label={t('projects.create')} onPress={() => void handleCreate()} disabled={name.trim().length === 0} />
      </View>

      {projects.length === 0 ? <AppText variant="caption">{t('projects.empty')}</AppText> : null}
      {projects.map((project) => (
        <Pressable
          key={project.id}
          accessibilityRole="button"
          accessibilityLabel={project.name}
          onPress={() => push('projectDetail', { projectId: project.id })}
          style={({ pressed }) => [
            styles.card,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderRadius: theme.radius,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <AppText variant="heading" numberOfLines={1}>
            {project.name}
          </AppText>
          <AppText variant="caption">
            {t('projects.mediaCount', { count: project.mediaCount })} ·{' '}
            {new Date(project.updatedAt).toLocaleDateString(i18n.language)}
          </AppText>
        </Pressable>
      ))}

      <View style={styles.block}>
        <AppText variant="heading" accessibilityRole="header">
          {t('projects.importTitle')}
        </AppText>
        <AppText variant="caption">{t('projects.importHint')}</AppText>
        <AppButton label={t('projects.importFile')} variant="secondary" onPress={() => void handleFile()} />
        <AppTextInput
          value={importText}
          onChangeText={setImportText}
          multiline
          numberOfLines={5}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={t('projects.importPasted')}
          style={styles.importInput}
        />
        <AppButton label={t('theme.importPaste')} variant="secondary" onPress={() => void handlePaste()} />
        <AppButton
          label={t('projects.importPasted')}
          onPress={() => void runImport(importText)}
          disabled={importText.trim().length === 0}
        />
        {status !== null ? (
          <AppText accessibilityLiveRegion="polite" tone={status.kind === 'success' ? 'success' : 'danger'}>
            {status.text}
          </AppText>
        ) : null}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  block: { gap: 10 },
  card: { borderWidth: 1, padding: 16, gap: 4 },
  importInput: { minHeight: 100, textAlignVertical: 'top', fontFamily: 'monospace', textAlign: 'left' },
});
