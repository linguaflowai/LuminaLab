import { useEffect, useState, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useTranslation } from 'react-i18next';

import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { ScreenContainer } from '../components/ScreenContainer';
import { SecretField } from '../components/SecretField';
import { getBuiltInClientId, OAUTH_REDIRECT_URI } from '../config/googleConfig';
import { disconnectGoogle, getAccessToken, GoogleAuthError, isGoogleConnected } from '../services/googleAuth';
import { isPlausibleGoogleClientId } from '../services/secureStorage';

type Status = { kind: 'success' | 'error'; text: string } | null;

function isPlausibleClientSecret(value: string): boolean {
  return value.length >= 8 && !/\s/.test(value);
}

export function GoogleSetupScreen(): ReactElement {
  const { t } = useTranslation();
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const [showSteps, setShowSteps] = useState(false);
  const [showExpert, setShowExpert] = useState(false);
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

  const handleSignIn = async (): Promise<void> => {
    if (busy) {
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      await getAccessToken();
      setConnected(await isGoogleConnected());
      setStatus({ kind: 'success', text: t('google.signedIn') });
    } catch (error) {
      const code = error instanceof GoogleAuthError ? error.code : 'failed';
      const key =
        code === 'missing_client_id'
          ? 'photos.errors.missing_client_id'
          : code === 'cancelled'
            ? 'photos.errors.auth_cancelled'
            : 'google.authFailedHint';
      setStatus({ kind: 'error', text: t(key) });
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async (): Promise<void> => {
    if (busy) {
      return;
    }
    setBusy(true);
    try {
      await disconnectGoogle();
      setConnected(false);
      setStatus(null);
    } finally {
      setBusy(false);
    }
  };

  const handleCopyRedirect = async (): Promise<void> => {
    try {
      await Clipboard.setStringAsync(OAUTH_REDIRECT_URI);
      setStatus({ kind: 'success', text: t('google.redirectCopied') });
    } catch {
      setStatus({ kind: 'error', text: t('google.storageError') });
    }
  };

  return (
    <ScreenContainer title={t('google.title')}>
      <AppText>{t('google.optional')}</AppText>
      <AppText variant="caption">{builtIn ? t('google.builtInYes') : t('google.builtInNo')}</AppText>

      <View style={styles.block}>
        <AppText variant="heading">{t('google.account')}</AppText>
        <AppText variant="caption">{connected ? t('google.connected') : t('google.notConnected')}</AppText>
        <AppButton label={t('google.signIn')} onPress={() => void handleSignIn()} disabled={busy} />
        {connected ? (
          <AppButton
            label={t('google.disconnect')}
            variant="danger"
            onPress={() => void handleDisconnect()}
            disabled={busy}
          />
        ) : null}
        {status !== null ? (
          <AppText accessibilityLiveRegion="polite" tone={status.kind === 'success' ? 'success' : 'danger'}>
            {status.text}
          </AppText>
        ) : null}
      </View>

      <View style={styles.block}>
        <AppButton
          label={showSteps ? t('google.hideSteps') : t('google.showSteps')}
          variant="secondary"
          onPress={() => setShowSteps((value) => !value)}
        />
        {showSteps ? (
          <View style={styles.block}>
            <AppText>{t('google.webIntro')}</AppText>
            <AppText>{t('google.webStep1')}</AppText>
            <AppText>{t('google.webStep2')}</AppText>
            <AppText>{t('google.webStep3')}</AppText>
            <AppText variant="mono" selectable>
              {OAUTH_REDIRECT_URI}
            </AppText>
            <AppButton label={t('google.copyRedirect')} variant="secondary" onPress={() => void handleCopyRedirect()} />
            <AppText>{t('google.webStep4')}</AppText>
            <AppText variant="caption">{t('google.webTestingNote')}</AppText>
          </View>
        ) : null}
      </View>

      <View style={styles.block}>
        <AppButton
          label={showExpert ? t('google.expertHide') : t('google.expertShow')}
          variant="secondary"
          onPress={() => setShowExpert((value) => !value)}
        />
        {showExpert ? (
          <View style={styles.block}>
            <SecretField
              name="googleOAuthClientIdWeb"
              label={t('google.clientIdWeb')}
              placeholder="123456789-abc.apps.googleusercontent.com"
              validate={isPlausibleGoogleClientId}
            />
            <SecretField
              name="googleOAuthClientSecretWeb"
              label={t('google.clientSecretWeb')}
              validate={isPlausibleClientSecret}
              secure
            />
          </View>
        ) : null}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  block: { gap: 10 },
});
