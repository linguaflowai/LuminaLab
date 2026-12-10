import type { ReactElement, ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useNavigation } from '../navigation/NavigationContext';
import { useTheme } from '../theme/ThemeContext';
import { AppText } from './AppText';

interface ScreenContainerProps {
  title?: string;
  scroll?: boolean;
  children: ReactNode;
}

export function ScreenContainer({ title, scroll = true, children }: ScreenContainerProps): ReactElement {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { canGoBack, pop } = useNavigation();

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.background }]}>
      {title !== undefined || canGoBack ? (
        <View style={[styles.header, { borderBottomColor: theme.colors.border }]}>
          {canGoBack ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('common.back')}
              onPress={pop}
              hitSlop={8}
              style={styles.back}
            >
              <AppText tone="accent" style={styles.backLabel}>
                {t('common.back')}
              </AppText>
            </Pressable>
          ) : null}
          {title !== undefined ? (
            <AppText variant="heading" accessibilityRole="header" style={styles.title} numberOfLines={1}>
              {title}
            </AppText>
          ) : null}
        </View>
      ) : null}
      {scroll ? (
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={styles.flex}>{children}</View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 16,
  },
  back: { minHeight: 32, justifyContent: 'center' },
  backLabel: { fontWeight: '600' },
  title: { flex: 1 },
  content: { padding: 16, gap: 16 },
});
