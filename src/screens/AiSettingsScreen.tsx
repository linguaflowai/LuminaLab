import { useEffect, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '../components/AppText';
import { ScreenContainer } from '../components/ScreenContainer';
import { SecretField } from '../components/SecretField';
import { resetAiVisionBlocks } from '../services/aiVision';
import { useTheme } from '../theme/ThemeContext';

function isValidGeminiKey(value: string): boolean {
  return value.length >= 20 && !/\s/.test(value);
}

function isValidGroqKey(value: string): boolean {
  return value.length >= 20 && !/\s/.test(value);
}

export function AiSettingsScreen(): ReactElement {
  const { t } = useTranslation();
  const { theme } = useTheme();

  useEffect(() => {
    resetAiVisionBlocks();
  }, []);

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
          validate={isValidGeminiKey}
          secure
        />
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
          validate={isValidGroqKey}
          secure
        />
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
