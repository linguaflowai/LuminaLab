import { useEffect, useState, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { ScreenContainer } from '../components/ScreenContainer';
import { SecretField } from '../components/SecretField';
import { resetAiVisionBlocks, testAiConnection, type AiProviderId } from '../services/aiVision';
import { useTheme } from '../theme/ThemeContext';

type TestStatus = { kind: 'success' | 'error'; text: string } | null;

function isValidKey(value: string): boolean {
  return value.length >= 20 && !/\s/.test(value);
}

export function AiSettingsScreen(): ReactElement {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const [testing, setTesting] = useState<AiProviderId | null>(null);
  const [geminiTest, setGeminiTest] = useState<TestStatus>(null);
  const [groqTest, setGroqTest] = useState<TestStatus>(null);

  useEffect(() => {
    resetAiVisionBlocks();
  }, []);

  const handleTest = async (provider: AiProviderId): Promise<void> => {
    if (testing !== null) {
      return;
    }
    setTesting(provider);
    if (provider === 'gemini') {
      setGeminiTest(null);
    } else {
      setGroqTest(null);
    }
    try {
      const result = await testAiConnection(provider);
      const status: TestStatus = result.ok
        ? { kind: 'success', text: t('ai.testSuccess', { count: result.modelCount }) }
        : { kind: 'error', text: `${t('ai.testFailed')} (${result.detail})` };
      if (provider === 'gemini') {
        setGeminiTest(status);
      } else {
        setGroqTest(status);
      }
    } finally {
      setTesting(null);
    }
  };

  return (
    <ScreenContainer title={t('ai.title')}>
      <AppText variant="caption">{t('ai.intro')}</AppText>

      <View
        style={[
          styles.card,
          { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radius },
        ]}
      >
        <SecretField
          name="geminiApiKey"
          label={t('ai.geminiKey')}
          placeholder="AIza..."
          validate={isValidKey}
          secure
        />
        <AppButton
          label={testing === 'gemini' ? t('ai.testing') : t('ai.testConnection')}
          variant="secondary"
          onPress={() => void handleTest('gemini')}
          disabled={testing !== null}
        />
        {geminiTest !== null ? (
          <AppText accessibilityLiveRegion="polite" tone={geminiTest.kind === 'success' ? 'success' : 'danger'}>
            {geminiTest.text}
          </AppText>
        ) : null}
        <AppText variant="caption">{t('ai.geminiHint')}</AppText>
      </View>

      <View
        style={[
          styles.card,
          { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radius },
        ]}
      >
        <SecretField
          name="groqApiKey"
          label={t('ai.groqKey')}
          placeholder="gsk_..."
          validate={isValidKey}
          secure
        />
        <AppButton
          label={testing === 'groq' ? t('ai.testing') : t('ai.testConnection')}
          variant="secondary"
          onPress={() => void handleTest('groq')}
          disabled={testing !== null}
        />
        {groqTest !== null ? (
          <AppText accessibilityLiveRegion="polite" tone={groqTest.kind === 'success' ? 'success' : 'danger'}>
            {groqTest.text}
          </AppText>
        ) : null}
        <AppText variant="caption">{t('ai.groqHint')}</AppText>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
});
