import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { AppText } from '../components/AppText';
import { LicensesModal } from '../components/LicensesModal';
import { ScreenContainer } from '../components/ScreenContainer';
import { UpgradeModal } from '../components/UpgradeModal';
import { findLanguage } from '../i18n/languages';
import { useNavigation } from '../navigation/NavigationContext';
import {
  checkProAccess,
  setDevSimulateTrial,
  TRIAL_MAX_IMPORTS,
  type ProAccessStatus,
} from '../services/proGate';
import { useTheme } from '../theme/ThemeContext';

const LEGAL_BASE = `https://${['linguaflowai', 'github', 'io'].join('.')}/linguaflow-recht/luminalab/`;
const DEV_TAPS_REQUIRED = 7;
const DEV_TAP_WINDOW_MS = 3500;
const SINGLE_TAP_DELAY_MS = 380;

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
  const { theme } = useTheme();
  const { push } = useNavigation();
  const [licensesOpen, setLicensesOpen] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [proStatus, setProStatus] = useState<ProAccessStatus | null>(null);
  const tapState = useRef<{ count: number; last: number }>({ count: 0, last: 0 });
  const modalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshPro = useCallback(async (): Promise<void> => {
    const status = await checkProAccess();
    setProStatus(status);
  }, []);

  useEffect(() => {
    void refreshPro();
    return () => {
      if (modalTimerRef.current !== null) {
        clearTimeout(modalTimerRef.current);
      }
    };
  }, [refreshPro]);

  const handleVersionPress = (): void => {
    if (proStatus === null) {
      return;
    }
    if (modalTimerRef.current !== null) {
      clearTimeout(modalTimerRef.current);
      modalTimerRef.current = null;
    }
    if (proStatus.isDeveloperBuild) {
      const now = Date.now();
      if (now - tapState.current.last > DEV_TAP_WINDOW_MS) {
        tapState.current.count = 0;
      }
      tapState.current.last = now;
      tapState.current.count += 1;
      if (tapState.current.count >= DEV_TAPS_REQUIRED) {
        tapState.current.count = 0;
        setUpgradeOpen(false);
        void (async () => {
          await setDevSimulateTrial(!proStatus.simulatingTrial);
          await refreshPro();
        })();
        return;
      }
      if (!proStatus.unlocked) {
        modalTimerRef.current = setTimeout(() => {
          modalTimerRef.current = null;
          if (tapState.current.count === 1) {
            setUpgradeOpen(true);
          }
        }, SINGLE_TAP_DELAY_MS);
      }
      return;
    }
    if (!proStatus.unlocked) {
      setUpgradeOpen(true);
    }
  };

  const currentLanguage = findLanguage(i18n.language)?.native ?? i18n.language;
  const isGerman = i18n.language.toLowerCase().startsWith('de');
  const privacyUrl = `${LEGAL_BASE}${isGerman ? 'datenschutz' : 'privacy'}`;
  const imprintUrl = `${LEGAL_BASE}${isGerman ? 'impressum' : 'imprint'}`;

  const proDescription =
    proStatus === null
      ? t('pro.intro')
      : proStatus.purchased
        ? t('pro.statusPurchased')
        : proStatus.isDeveloperBuild && !proStatus.simulatingTrial
          ? t('pro.statusDeveloper')
          : t('pro.trialStatus', {
              days: proStatus.daysLeft,
              used: Math.min(proStatus.importsUsed, TRIAL_MAX_IMPORTS),
              max: TRIAL_MAX_IMPORTS,
            });

  const proBadge =
    proStatus === null
      ? undefined
      : proStatus.unlocked
        ? t('pro.badgeActive')
        : proStatus.price.length > 0
          ? proStatus.price
          : t('pro.badgeTrial');

  return (
    <ScreenContainer title={t('settings.title')}>
      <SettingsRow
        title={t('pro.title')}
        description={proDescription}
        value={proBadge}
        onPress={handleVersionPress}
      />

      <SettingsRow
        title={t('settings.language')}
        description={t('settings.languageDescription')}
        value={currentLanguage}
        onPress={() => push('language')}
      />
      <SettingsRow
        title={t('settings.themeEditor')}
        description={t('settings.themeEditorDescription')}
        onPress={() => push('themeEditor')}
      />
      <SettingsRow
        title={t('settings.ai')}
        description={t('settings.aiDescription')}
        onPress={() => push('aiSettings')}
      />
      <SettingsRow
        title={t('settings.share')}
        description={t('settings.shareDescription')}
        onPress={() => push('share')}
      />

      <View style={styles.legalRow}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={t('settings.privacy')}
          onPress={() => void Linking.openURL(privacyUrl).catch(() => undefined)}
          style={({ pressed }) => [
            styles.legalChip,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <AppText tone="accent" numberOfLines={1} style={styles.legalText}>
            {t('settings.privacy')}
          </AppText>
          <Ionicons name="open-outline" size={15} color={theme.colors.accent} />
        </Pressable>

        <Pressable
          accessibilityRole="link"
          accessibilityLabel={t('settings.imprint')}
          onPress={() => void Linking.openURL(imprintUrl).catch(() => undefined)}
          style={({ pressed }) => [
            styles.legalChip,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <AppText tone="accent" numberOfLines={1} style={styles.legalText}>
            {t('settings.imprint')}
          </AppText>
          <Ionicons name="open-outline" size={15} color={theme.colors.accent} />
        </Pressable>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('settings.licenses')}
        onPress={() => setLicensesOpen(true)}
        style={({ pressed }) => [
          styles.legalChip,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            opacity: pressed ? 0.8 : 1,
          },
        ]}
      >
        <Ionicons name="document-text-outline" size={16} color={theme.colors.accent} />
        <AppText tone="accent" numberOfLines={1} style={styles.legalText}>
          {t('settings.licenses')}
        </AppText>
      </Pressable>

      <LicensesModal visible={licensesOpen} onClose={() => setLicensesOpen(false)} />
      <UpgradeModal
        visible={upgradeOpen}
        status={proStatus}
        onClose={() => setUpgradeOpen(false)}
        onUnlocked={() => void refreshPro()}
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
  legalRow: {
    flexDirection: 'row',
    gap: 8,
  },
  legalChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
  },
  legalText: {
    flexShrink: 1,
    fontWeight: '600',
  },
});
