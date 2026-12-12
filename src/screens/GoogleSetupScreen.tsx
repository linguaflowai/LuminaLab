import { useEffect, useState, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { ScreenContainer } from '../components/ScreenContainer';
import { getBuiltInClientId } from '../config/googleConfig';
import { disconnectGoogle, isGoogleConnected } from '../services/googleAuth';

/** Schlanke Fassung: zeigt den Anbindungsstatus. Eingabefelder fuer Web-Client-ID und Secret folgen in Schritt 4. */
export function GoogleSetupScreen(): ReactElement {
  const { t } = useTranslation();
  const [connected, setConnected] = useState(false);
  const builtIn = getBuiltInClientId() !== null;

  useEffect(() => {
    let active = true;
    isGoogleConnected()
      .then((value) => {
        if (active) {
          setConnected(value);
        }
      })
      .catch(() => {
        if (active) {
          setConnected(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const handleDisconnect = async (): Promise<void> => {
    await disconnectGoogle();
    setConnected(false);
  };

  return (
    <ScreenContainer title={t('google.title')}>
      <AppText>{t('google.optional')}</AppText>
      <AppText variant="caption">{builtIn ? t('google.builtInYes') : t('google.builtInNo')}</AppText>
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
  block: { gap: 10 },
});
