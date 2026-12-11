import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { ScreenContainer } from '../components/ScreenContainer';
import { APP_INFO } from '../config/appInfo';
import { useNavigation } from '../navigation/NavigationContext';

export function HomeScreen(): ReactElement {
  const { t } = useTranslation();
  const { push } = useNavigation();

  return (
    <ScreenContainer>
      <View style={styles.hero}>
        <AppText variant="title" accessibilityRole="header">
          {APP_INFO.name}
        </AppText>
        <AppText variant="caption">{APP_INFO.family}</AppText>
        <AppText style={styles.subtitle}>{t('home.subtitle')}</AppText>
      </View>
      <AppButton label={t('home.projects')} onPress={() => push('projects')} />
      <AppButton label={t('home.settings')} variant="secondary" onPress={() => push('settings')} />
      <AppButton label={t('home.themeEditor')} variant="secondary" onPress={() => push('themeEditor')} />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  hero: { gap: 8, paddingVertical: 24 },
  subtitle: { marginTop: 8 },
});
