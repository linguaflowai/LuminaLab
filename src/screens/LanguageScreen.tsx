import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '../components/AppText';
import { AppTextInput } from '../components/AppTextInput';
import { ScreenContainer } from '../components/ScreenContainer';
import { getLanguagePreference, setLanguagePreference, type LanguagePreference } from '../i18n';
import { LANGUAGES, type LanguageInfo } from '../i18n/languages';
import { useTheme } from '../theme/ThemeContext';

type Row = { kind: 'system' } | { kind: 'language'; info: LanguageInfo };

export function LanguageScreen(): ReactElement {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const [query, setQuery] = useState('');
  const [preference, setPreference] = useState<LanguagePreference>('system');

  useEffect(() => {
    let active = true;
    void getLanguagePreference().then((stored) => {
      if (active) {
        setPreference(stored);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const rows = useMemo<Row[]>(() => {
    const needle = query.trim().toLocaleLowerCase();
    const filtered = LANGUAGES.filter(
      (language) =>
        needle.length === 0 ||
        language.name.toLocaleLowerCase().includes(needle) ||
        language.native.toLocaleLowerCase().includes(needle) ||
        language.code.toLocaleLowerCase().includes(needle),
    );
    const list: Row[] = filtered.map((info) => ({ kind: 'language', info }));
    return needle.length === 0 ? [{ kind: 'system' }, ...list] : list;
  }, [query]);

  const select = async (next: LanguagePreference): Promise<void> => {
    const { restartRequired } = await setLanguagePreference(next);
    setPreference(next);
    if (restartRequired) {
      Alert.alert(t('language.restartTitle'), t('language.restartMessage'), [{ text: t('common.ok') }]);
    }
  };

  const renderItem = ({ item }: { item: Row }): ReactElement => {
    const isSystem = item.kind === 'system';
    const selected = isSystem ? preference === 'system' : preference === item.info.code;
    const title = isSystem ? t('language.system') : item.info.native;
    const subtitle = isSystem ? t('language.systemDescription') : item.info.name;
    return (
      <Pressable
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        accessibilityLabel={`${title}, ${subtitle}`}
        onPress={() => void select(isSystem ? 'system' : item.info.code)}
        style={({ pressed }) => [
          styles.row,
          {
            backgroundColor: selected ? theme.colors.surfaceAlt : theme.colors.surface,
            borderColor: selected ? theme.colors.accent : theme.colors.border,
            borderRadius: theme.radius,
            opacity: pressed ? 0.8 : 1,
          },
        ]}
      >
        <View style={styles.rowText}>
          <AppText>{title}</AppText>
          <AppText variant="caption">{subtitle}</AppText>
        </View>
        <View
          style={[
            styles.radio,
            { borderColor: selected ? theme.colors.accent : theme.colors.border },
          ]}
        >
          {selected ? <View style={[styles.radioDot, { backgroundColor: theme.colors.accent }]} /> : null}
        </View>
      </Pressable>
    );
  };

  return (
    <ScreenContainer title={t('language.title')} scroll={false}>
      <View style={styles.search}>
        <AppTextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('language.search')}
          accessibilityLabel={t('language.search')}
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="while-editing"
        />
      </View>
      <FlatList
        data={rows}
        keyExtractor={(row) => (row.kind === 'system' ? 'system' : row.info.code)}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<AppText style={styles.empty}>{t('language.noResults')}</AppText>}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  search: { paddingHorizontal: 16, paddingTop: 12 },
  list: { padding: 16, gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderWidth: 1,
    minHeight: 60,
  },
  rowText: { flex: 1, gap: 2 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  empty: { textAlign: 'center', paddingVertical: 24 },
});
