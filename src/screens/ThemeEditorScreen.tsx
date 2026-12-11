import { useState, type ReactElement, type ReactNode } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useTranslation } from 'react-i18next';

import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { AppTextInput } from '../components/AppTextInput';
import { ColorTokenEditor } from '../components/ColorTokenEditor';
import { ScreenContainer } from '../components/ScreenContainer';
import { Slider } from '../components/Slider';
import { readableTextOn } from '../theme/colorUtils';
import { PRESET_IDS, type PresetId } from '../theme/presets';
import { useTheme } from '../theme/ThemeContext';
import {
  COLOR_TOKEN_KEYS,
  THEME_FONT_SCALE_MAX,
  THEME_FONT_SCALE_MIN,
  THEME_NAME_MAX_LENGTH,
  THEME_RADIUS_MAX,
  THEME_RADIUS_MIN,
  type ColorTokenKey,
} from '../theme/types';

type Status = { kind: 'success' | 'error'; text: string } | null;

const PRESET_LABEL_KEYS: Readonly<Record<PresetId, string>> = {
  dark: 'theme.presetDark',
  light: 'theme.presetLight',
  amoled: 'theme.presetAmoled',
};

function Section({ title, children }: { title: string; children: ReactNode }): ReactElement {
  return (
    <View style={styles.section}>
      <AppText variant="heading" accessibilityRole="header">
        {title}
      </AppText>
      {children}
    </View>
  );
}

export function ThemeEditorScreen(): ReactElement {
  const { t } = useTranslation();
  const {
    theme,
    setName,
    setRadius,
    setFontScale,
    applyPreset,
    resetTheme,
    exportThemeJson,
    importThemeJson,
  } = useTheme();
  const { colors } = theme;
  const [expanded, setExpanded] = useState<ColorTokenKey | null>(null);
  const [importText, setImportText] = useState('');
  const [status, setStatus] = useState<Status>(null);

  const fail = (): void => setStatus({ kind: 'error', text: t('theme.shareFailed') });

  const handleShare = async (): Promise<void> => {
    try {
      await Share.share({ message: exportThemeJson() });
    } catch {
      fail();
    }
  };

  const handleCopy = async (): Promise<void> => {
    try {
      await Clipboard.setStringAsync(exportThemeJson());
      setStatus({ kind: 'success', text: t('theme.copied') });
    } catch {
      fail();
    }
  };

  const handlePaste = async (): Promise<void> => {
    try {
      const text = await Clipboard.getStringAsync();
      if (text.trim().length === 0) {
        setStatus({ kind: 'error', text: t('theme.clipboardEmpty') });
        return;
      }
      setImportText(text);
      setStatus(null);
    } catch {
      fail();
    }
  };

  const handleImport = (): void => {
    const error = importThemeJson(importText);
    if (error === null) {
      setImportText('');
      setExpanded(null);
      setStatus({ kind: 'success', text: t('theme.importSuccess') });
      return;
    }
    const field = error.detail !== undefined ? t(`theme.colors.${error.detail}`) : '';
    setStatus({ kind: 'error', text: t(`theme.errors.${error.code}`, { field }) });
  };

  return (
    <ScreenContainer title={t('theme.title')}>
      <Section title={t('theme.preview')}>
        <View
          style={[
            styles.preview,
            { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: theme.radius },
          ]}
        >
          <AppText variant="heading">{t('theme.previewTitle')}</AppText>
          <AppText>{t('theme.previewBody')}</AppText>
          <AppText variant="caption">{t('theme.previewCaption')}</AppText>
          <AppButton label={t('theme.previewButton')} onPress={() => undefined} />
          <View style={styles.chips}>
            {(['success', 'warning', 'danger'] as const).map((key) => (
              <View
                key={key}
                style={[styles.chip, { backgroundColor: colors[key], borderRadius: theme.radius }]}
              >
                <AppText variant="caption" style={{ color: readableTextOn(colors[key]) }}>
                  {t(`theme.colors.${key}`)}
                </AppText>
              </View>
            ))}
          </View>
        </View>
      </Section>

      <Section title={t('theme.presets')}>
        <View style={styles.presetRow}>
          {PRESET_IDS.map((id) => (
            <View key={id} style={styles.presetItem}>
              <AppButton
                label={t(PRESET_LABEL_KEYS[id])}
                variant="secondary"
                onPress={() => {
                  applyPreset(id);
                  setExpanded(null);
                }}
              />
            </View>
          ))}
        </View>
      </Section>

      <Section title={t('theme.name')}>
        <AppTextInput
          value={theme.name}
          onChangeText={setName}
          maxLength={THEME_NAME_MAX_LENGTH}
          accessibilityLabel={t('theme.name')}
        />
      </Section>

      <Section title={t('theme.shape')}>
        <AppText variant="caption">
          {t('theme.radius')}: {theme.radius}
        </AppText>
        <Slider
          value={theme.radius}
          min={THEME_RADIUS_MIN}
          max={THEME_RADIUS_MAX}
          step={1}
          onChange={setRadius}
          accessibilityLabel={t('theme.radius')}
        />
        <AppText variant="caption">
          {t('theme.fontScale')}: {theme.fontScale.toFixed(2)}
        </AppText>
        <Slider
          value={theme.fontScale}
          min={THEME_FONT_SCALE_MIN}
          max={THEME_FONT_SCALE_MAX}
          step={0.05}
          onChange={setFontScale}
          accessibilityLabel={t('theme.fontScale')}
        />
      </Section>

      <Section title={t('theme.colors.title')}>
        {COLOR_TOKEN_KEYS.map((key) => (
          <ColorTokenEditor
            key={key}
            tokenKey={key}
            expanded={expanded === key}
            onToggle={() => setExpanded((prev) => (prev === key ? null : key))}
          />
        ))}
      </Section>

      <Section title={t('theme.exportImport')}>
        <AppButton label={t('theme.exportShare')} onPress={() => void handleShare()} />
        <AppButton label={t('theme.exportCopy')} variant="secondary" onPress={() => void handleCopy()} />
        <AppText variant="heading" style={styles.subheading}>
          {t('theme.importLabel')}
        </AppText>
        <AppText variant="caption">{t('theme.importHint')}</AppText>
        <AppTextInput
          value={importText}
          onChangeText={setImportText}
          multiline
          numberOfLines={6}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={t('theme.importLabel')}
          style={styles.importInput}
        />
        <AppButton label={t('theme.importPaste')} variant="secondary" onPress={() => void handlePaste()} />
        <AppButton
          label={t('theme.importApply')}
          onPress={handleImport}
          disabled={importText.trim().length === 0}
        />
        {status !== null ? (
          <AppText
            accessibilityLiveRegion="polite"
            tone={status.kind === 'success' ? 'success' : 'danger'}
          >
            {status.text}
          </AppText>
        ) : null}
      </Section>

      <AppButton
        label={t('theme.reset')}
        variant="danger"
        onPress={() => {
          resetTheme();
          setExpanded(null);
          setStatus(null);
        }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10 },
  subheading: { marginTop: 8 },
  preview: { borderWidth: 1, padding: 16, gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 6 },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  presetItem: { flexGrow: 1, flexBasis: 100 },
  importInput: { minHeight: 120, textAlignVertical: 'top', fontFamily: 'monospace', textAlign: 'left' },
});
