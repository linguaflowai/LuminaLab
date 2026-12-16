import { useMemo, useState, type ReactElement } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { GENERATED_LICENSE_TEXTS, GENERATED_LICENSES } from '../legal/generatedLicenses';
import { GENERATED_NATIVE_LICENSES } from '../legal/generatedNativeLicenses';
import {
  CPP_LICENSES,
  MAIN_LICENSES,
  NATIVE_FALLBACK,
  textForKind,
  type LicenseEntry,
} from '../legal/openSourceLicenses';
import { useTheme } from '../theme/ThemeContext';
import { AppText } from './AppText';

interface LicensesModalProps {
  visible: boolean;
  onClose: () => void;
}

interface LicenseRow {
  id: string;
  name: string;
  license: string;
  copyright: string;
  url: string;
  text: string;
}

const mapEntry =
  (prefix: string) =>
  (entry: LicenseEntry): LicenseRow => ({
    id: `${prefix}-${entry.name}`,
    name: entry.name,
    license: entry.license,
    copyright: entry.copyright,
    url: entry.url,
    text: entry.text,
  });

function buildLicenseRows(): LicenseRow[] {
  const main = [...MAIN_LICENSES, ...CPP_LICENSES].map(mapEntry('main'));
  const native: LicenseRow[] =
    GENERATED_NATIVE_LICENSES.length > 0
      ? GENERATED_NATIVE_LICENSES.map((item) => ({
          id: `native-${item.n}`,
          name: `${item.n} ${item.v}`,
          license: item.l,
          copyright: item.c,
          url: item.u,
          text: textForKind(item.k, item.c, item.l, item.u),
        }))
      : NATIVE_FALLBACK.map(mapEntry('fallback'));
  const packages: LicenseRow[] = GENERATED_LICENSES.map((item, idx) => ({
    id: `pkg-${idx}-${item.n}`,
    name: item.v.length > 0 ? `${item.n} ${item.v}` : item.n,
    license: item.l,
    copyright: item.c,
    url: item.u,
    text: GENERATED_LICENSE_TEXTS[item.t] ?? '',
  }));
  return [...main, ...native, ...packages];
}

export function LicensesModal({ visible, onClose }: LicensesModalProps): ReactElement {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({});
  const rows = useMemo(buildLicenseRows, []);

  const toggleItem = (id: string): void => {
    setExpandedMap((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.colors.background }]}>
        <View style={[styles.header, { borderBottomColor: theme.colors.border }]}>
          <AppText variant="heading" style={styles.title} numberOfLines={1} adjustsFontSizeToFit>
            {t('settings.licenses')}
          </AppText>
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.close')}>
            <AppText tone="accent" style={styles.closeText}>
              {t('common.close')}
            </AppText>
          </Pressable>
        </View>

        <FlatList
          data={rows}
          keyExtractor={(item) => item.id}
          initialNumToRender={12}
          windowSize={7}
          contentContainerStyle={styles.content}
          renderItem={({ item }) => {
            const expanded = Boolean(expandedMap[item.id]);
            return (
              <Pressable
                onPress={() => toggleItem(item.id)}
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                style={[
                  styles.card,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                    borderRadius: theme.radius,
                  },
                ]}
              >
                <AppText variant="heading">{item.name}</AppText>
                <AppText variant="caption" tone="accent" style={styles.licenseLabel}>
                  {item.license}
                </AppText>
                {item.copyright.length > 0 ? <AppText variant="caption">{item.copyright}</AppText> : null}
                {item.url.length > 0 ? (
                  <AppText variant="caption" numberOfLines={1}>
                    {item.url}
                  </AppText>
                ) : null}
                {expanded ? (
                  <AppText variant="caption" style={styles.licenseBody} selectable>
                    {item.text}
                  </AppText>
                ) : (
                  <AppText variant="caption" tone="accent" style={styles.moreArrow}>
                    {'\u25B8'}
                  </AppText>
                )}
              </Pressable>
            );
          }}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  title: { flex: 1 },
  closeText: { fontWeight: '700' },
  content: { padding: 16, gap: 10, paddingBottom: 40 },
  card: {
    padding: 14,
    gap: 4,
    borderWidth: 1,
  },
  licenseLabel: { fontWeight: '600' },
  licenseBody: { marginTop: 8, lineHeight: 16 },
  moreArrow: { marginTop: 4 },
});
