import { useRef, useState, type ReactElement } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import {
  buyProVersion,
  restoreProPurchase,
  setDevSimulateTrial,
  TRIAL_MAX_IMPORTS,
  type ProAccessStatus,
} from '../services/proGate';
import { useTheme } from '../theme/ThemeContext';
import { AppButton } from './AppButton';
import { AppText } from './AppText';

interface UpgradeModalProps {
  visible: boolean;
  status: ProAccessStatus | null;
  onClose: () => void;
  onUnlocked: () => void;
}

const DEV_TAPS_REQUIRED = 7;
const DEV_TAP_WINDOW_MS = 3500;

export function UpgradeModal({ visible, status, onClose, onUnlocked }: UpgradeModalProps): ReactElement {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; tone: 'danger' | 'success' } | null>(null);
  const tapState = useRef<{ count: number; last: number }>({ count: 0, last: 0 });

  const handleTitleTap = (): void => {
    if (status === null || !status.isDeveloperBuild) {
      return;
    }
    const now = Date.now();
    if (now - tapState.current.last > DEV_TAP_WINDOW_MS) {
      tapState.current.count = 0;
    }
    tapState.current.last = now;
    tapState.current.count += 1;
    if (tapState.current.count >= DEV_TAPS_REQUIRED) {
      tapState.current.count = 0;
      void (async () => {
        await setDevSimulateTrial(false);
        onUnlocked();
        onClose();
      })();
    }
  };

  const handleBuy = async (): Promise<void> => {
    if (busy) {
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const outcome = await buyProVersion();
      if (outcome.purchased) {
        onUnlocked();
        onClose();
        return;
      }
      if (outcome.pending) {
        setFeedback({ text: t('pro.purchasePending'), tone: 'success' });
      }
    } catch {
      setFeedback({ text: t('pro.purchaseFailed'), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (): Promise<void> => {
    if (busy) {
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const restored = await restoreProPurchase();
      if (restored) {
        onUnlocked();
        onClose();
      } else {
        setFeedback({ text: t('pro.restoreNothing'), tone: 'danger' });
      }
    } catch {
      setFeedback({ text: t('pro.purchaseFailed'), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  const priceSuffix = status !== null && status.price.length > 0 ? ` (${status.price})` : '';
  const buyLabel = `${t('pro.buyButton')}${priceSuffix}`;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderRadius: theme.radius,
            },
          ]}
        >
          <Pressable onPress={handleTitleTap} style={styles.headerRow}>
            <Ionicons name="sparkles" size={26} color={theme.colors.accent} />
            <AppText variant="title" style={styles.flex}>
              {t('pro.title')}
            </AppText>
          </Pressable>

          <AppText>
            {status?.limitReached
              ? status.reason === 'time'
                ? t('pro.expiredTime')
                : t('pro.expiredImports', { max: TRIAL_MAX_IMPORTS })
              : t('pro.intro')}
          </AppText>

          {status !== null && !status.unlocked ? (
            <View
              style={[
                styles.statusBox,
                {
                  backgroundColor: theme.colors.surfaceAlt,
                  borderColor: theme.colors.border,
                  borderRadius: Math.min(theme.radius, 12),
                },
              ]}
            >
              <AppText variant="caption">
                {t('pro.trialStatus', {
                  days: status.daysLeft,
                  used: Math.min(status.importsUsed, TRIAL_MAX_IMPORTS),
                  max: TRIAL_MAX_IMPORTS,
                })}
              </AppText>
            </View>
          ) : null}

          <View style={styles.benefits}>
            <View style={styles.benefitRow}>
              <Ionicons name="checkmark-circle" size={18} color={theme.colors.accent} />
              <AppText variant="caption" style={styles.flex}>
                {t('pro.benefitUnlimited')}
              </AppText>
            </View>
            <View style={styles.benefitRow}>
              <Ionicons name="checkmark-circle" size={18} color={theme.colors.accent} />
              <AppText variant="caption" style={styles.flex}>
                {t('pro.benefitOneTime')}
              </AppText>
            </View>
            <View style={styles.benefitRow}>
              <Ionicons name="checkmark-circle" size={18} color={theme.colors.accent} />
              <AppText variant="caption" style={styles.flex}>
                {t('pro.benefitLocal')}
              </AppText>
            </View>
          </View>

          {feedback !== null ? (
            <AppText variant="caption" tone={feedback.tone} accessibilityLiveRegion="polite">
              {feedback.text}
            </AppText>
          ) : null}

          {busy ? <ActivityIndicator color={theme.colors.accent} /> : null}

          <View style={styles.actions}>
            <AppButton label={buyLabel} onPress={() => void handleBuy()} disabled={busy} />
            <AppButton
              label={t('pro.restoreButton')}
              variant="secondary"
              onPress={() => void handleRestore()}
              disabled={busy}
            />
            <AppButton label={t('common.close')} variant="secondary" onPress={onClose} disabled={busy} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    padding: 20,
    borderWidth: 1,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  flex: { flex: 1 },
  statusBox: {
    padding: 10,
    borderWidth: 1,
  },
  benefits: {
    gap: 6,
  },
  benefitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actions: {
    gap: 8,
    marginTop: 4,
  },
});
