import { useEffect, useState, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { ScreenContainer } from '../components/ScreenContainer';
import { SecretField } from '../components/SecretField';
import { APP_INFO } from '../config/appInfo';
import { disconnectGoogle, isGoogleConnected } from '../services/googleAuth';
import { isPlausibleGoogleClientId } from '../services/secureStorage';

export function GoogleSetupScreen(): ReactElement {
  const { t } = useTranslation();
  const [connected, setConnected] = useState(false);
  const [showSteps, setShowSteps] = useState(false);

  useEffect(() => {
    void isGoogleConnected()
      .then(setConnected)
      .catch(() => setConnected(false));
  }, []);

  const handleDisconnect = async (): Promise<void> => {
    await disconnectGoogle();
    setConnected(false);
  };

  return (
    <ScreenContainer title={t('google.title')}>
      <AppText>{t('google.intro')}</AppText>
      <AppText variant="caption">{t('google.optional')}</AppText>
      <AppButton
        label={showSteps ? t('google.hideSteps') : t('google.showSteps')}
        variant="secondary"
        onPress={() => setShowSteps((prev) => !prev)}
      />
      {showSteps ? (
        <View style={styles.block}>
          <AppText variant="caption">{t('google.step1')}</AppText>
          <AppText variant="caption">{t('google.step2', { package: APP_INFO.identifier })}</AppText>
          <AppText variant="caption">{t('google.step3')}</AppText>
          <AppText variant="caption">{t('google.step4')}</AppText>
        </View>
      ) : null}
      <SecretField
        name="googleOAuthClientIdAndroid"
        label={t('google.clientIdAndroid')}
        placeholder="123456789-abc.apps.googleusercontent.com"
        validate={isPlausibleGoogleClientId}
      />
      <SecretField
        name="googleOAuthClientIdIos"
        label={t('google.clientIdIos')}
        placeholder="123456789-abc.apps.googleusercontent.com"
        validate={isPlausibleGoogleClientId}
      />
      <View style={styles.block}>
        <AppText variant="heading">{t('google.account')}</AppText>
        <AppText variant="caption">{connected ? t('google.connected') : t('google.notConnected')}</AppText>
        {connected ? (
          <AppButton label={t('google.disconnect')} variant="danger" onPress={() => void handleDisconnect()} />
        ) : null}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  block: { gap: 6 },
});
