import { useState, type ReactElement } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useTranslation } from 'react-i18next';

import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { ScreenContainer } from '../components/ScreenContainer';
import { insertProjectBundle } from '../db/projectsRepository';
import {
  exportLibraryJson,
  parseProjectJson,
  pickProjectFileText,
  ProjectImportError,
  shareLibraryFile,
} from '../services/projectExchange';
import type { ProjectBundle } from '../types/project';

type Status = { kind: 'success' | 'error'; text: string } | null;

export function ShareScreen(): ReactElement {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>(null);

  /** Fuehrt eine Aktion genau einmal gleichzeitig aus und uebersetzt unerwartete Fehler in eine Meldung. */
  const run = async (action: () => Promise<Status>, failureKey: string): Promise<void> => {
    if (busy) {
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      setStatus(await action());
    } catch {
      setStatus({ kind: 'error', text: t(failureKey) });
    } finally {
      setBusy(false);
    }
  };

  const applyImport = async (bundle: ProjectBundle): Promise<void> => {
    setBusy(true);
    try {
      await insertProjectBundle(bundle, 'merge');
      setStatus({ kind: 'success', text: t('share.importSuccess', { count: bundle.mediaItems.length }) });
    } catch {
      setStatus({ kind: 'error', text: t('share.failed') });
    } finally {
      setBusy(false);
    }
  };

  /** Prueft den Text streng und fragt vor dem Zusammenfuehren nach. */
  const prepareImport = (raw: string): Status => {
    try {
      const bundle = parseProjectJson(raw);
      Alert.alert(t('share.confirmTitle'), t('share.confirmMessage', { count: bundle.mediaItems.length }), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('share.confirmApply'), onPress: () => void applyImport(bundle) },
      ]);
      return null;
    } catch (error) {
      if (error instanceof ProjectImportError) {
        return { kind: 'error', text: t(`projects.errors.${error.code}`) };
      }
      throw error;
    }
  };

  const handleShareFile = (): Promise<void> =>
    run(async () => ((await shareLibraryFile()) ? null : { kind: 'error', text: t('share.shareUnavailable') }), 'share.failed');

  const handleCopy = (): Promise<void> =>
    run(async () => {
      await Clipboard.setStringAsync(await exportLibraryJson());
      return { kind: 'success', text: t('share.copied') };
    }, 'share.failed');

  const handleImportFile = (): Promise<void> =>
    run(async () => {
      const text = await pickProjectFileText();
      return text === null ? null : prepareImport(text);
    }, 'projects.fileFailed');

  const handleImportClipboard = (): Promise<void> =>
    run(async () => {
      const text = await Clipboard.getStringAsync();
      if (text.trim().length === 0) {
        return { kind: 'error', text: t('theme.clipboardEmpty') };
      }
      return prepareImport(text);
    }, 'projects.fileFailed');

  return (
    <ScreenContainer title={t('share.title')}>
      <View style={styles.block}>
        <AppText variant="heading" accessibilityRole="header">
          {t('share.exportTitle')}
        </AppText>
        <AppText variant="caption">{t('share.exportHint')}</AppText>
        <AppButton label={t('share.exportFile')} onPress={() => void handleShareFile()} disabled={busy} />
        <AppButton label={t('share.exportCopy')} variant="secondary" onPress={() => void handleCopy()} disabled={busy} />
      </View>

      <View style={styles.block}>
        <AppText variant="heading" accessibilityRole="header">
          {t('share.importTitle')}
        </AppText>
        <AppText variant="caption">{t('share.importHint')}</AppText>
        <AppButton label={t('share.importFile')} variant="secondary" onPress={() => void handleImportFile()} disabled={busy} />
        <AppButton
          label={t('share.importClipboard')}
          variant="secondary"
          onPress={() => void handleImportClipboard()}
          disabled={busy}
        />
      </View>

      {status !== null ? (
        <AppText accessibilityLiveRegion="polite" tone={status.kind === 'success' ? 'success' : 'danger'}>
          {status.text}
        </AppText>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  block: { gap: 10 },
});
