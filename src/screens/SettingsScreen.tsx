import type { ReactElement } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '../components/AppText';
import { ScreenContainer } from '../components/ScreenContainer';
import { findLanguage } from '../i18n/languages';
import { useNavigation } from '../navigation/NavigationContext';
import { useTheme } from '../theme/ThemeContext';

interface SettingsRowProps {
  title: string;
  description: string;
  value?: string;
  onPress: () => void;
}

function SettingsRow({ title, description, value, onPress }: SettingsRowProps): ReactElement {
  const { theme } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value !== undefined ? `${title}, ${value}` : title}
      accessibilityHint={description}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
          borderRadius: theme.radius,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <View style={styles.rowText}>
        <AppText variant="heading">{title}</AppText>
        <AppText variant="caption">{description}</AppText>
      </View>
      {value !== undefined ? <AppText tone="accent">{value}</AppText> : null}
    </Pressable>
  );
}

export function SettingsScreen(): ReactElement {
  const { t, i18n } = useTranslation();
  const { push } = useNavigation();
  const currentLanguage = findLanguage(i18n.language)?.native ?? i18n.language;

  return (
    <ScreenContainer title={t('settings.title')}>
      <SettingsRow
        title={t('settings.language')}
        description={t('settings.languageDescription')}
        value={currentLanguage}
        onPress={() => push('language')}
      />
      <SettingsRow
        title={t('settings.google')}
        description={t('settings.googleDescription')}
        onPress={() => push('googleSetup')}
      />
      <SettingsRow
        title={t('settings.themeEditor')}
        description={t('settings.themeEditorDescription')}
        onPress={() => push('themeEditor')}
      />
      <SettingsRow
        title={t('settings.share')}
        description={t('settings.shareDescription')}
        onPress={() => push('share')}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: 16,
    borderWidth: 1,
    minHeight: 64,
  },
  rowText: { flex: 1, gap: 4 },
});
