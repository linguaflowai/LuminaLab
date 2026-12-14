import { useMemo, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '../components/AppText';
import { ErrorGuard } from '../components/ErrorGuard';
import { ScreenContainer } from '../components/ScreenContainer';
import { loadEditorContentModule } from '../editor/lazyModules';

function ErrorView({ message }: { message: string }): ReactElement {
  const { t } = useTranslation();
  return (
    <ScreenContainer title={t('editor.title')} scroll={false}>
      <View style={styles.center}>
        <AppText style={styles.centerText} tone="danger">
          {t('editor.skiaUnavailable')}
        </AppText>
        <AppText variant="mono" selectable style={styles.centerText}>
          {message}
        </AppText>
      </View>
    </ScreenContainer>
  );
}

/**
 * Huelle des Bildeditors. Der eigentliche Editor (und damit Skia) wird erst hier geladen,
 * damit die App auch dann startet, wenn Skia auf dem Geraet nicht funktioniert.
 */
export function EditorScreen(): ReactElement {
  const loaded = useMemo(() => loadEditorContentModule(), []);

  if (!loaded.ok) {
    return <ErrorView message={loaded.message} />;
  }

  const Content = loaded.value.EditorScreenContent;
  return (
    <ErrorGuard fallback={(message) => <ErrorView message={message} />}>
      <Content />
    </ErrorGuard>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  centerText: { textAlign: 'center' },
});
