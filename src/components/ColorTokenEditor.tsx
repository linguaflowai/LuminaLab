import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { hexToHsl, hslToHex, normalizeHex } from '../theme/colorUtils';
import { useTheme } from '../theme/ThemeContext';
import type { ColorTokenKey } from '../theme/types';
import { AppText } from './AppText';
import { AppTextInput } from './AppTextInput';
import { Slider } from './Slider';

interface ColorTokenEditorProps {
  tokenKey: ColorTokenKey;
  expanded: boolean;
  onToggle: () => void;
}

const LIVE_HEX = /^#?[0-9a-fA-F]{6}$/;

export function ColorTokenEditor({ tokenKey, expanded, onToggle }: ColorTokenEditorProps): ReactElement {
  const { t } = useTranslation();
  const { theme, setColor } = useTheme();
  const color = theme.colors[tokenKey];
  const label = t(`theme.colors.${tokenKey}`);
  const [hexText, setHexText] = useState(color);
  const hsl = useMemo(() => hexToHsl(color), [color]);

  useEffect(() => {
    setHexText(color);
  }, [color]);

  const handleHexChange = (text: string): void => {
    setHexText(text);
    if (LIVE_HEX.test(text.trim())) {
      setColor(tokenKey, text);
    }
  };

  const handleHexEnd = (): void => {
    const normalized = normalizeHex(hexText);
    if (normalized !== null) {
      setColor(tokenKey, normalized);
    } else {
      setHexText(color);
    }
  };

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radius },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${color}`}
        accessibilityState={{ expanded }}
        onPress={onToggle}
        style={styles.row}
      >
        <View style={[styles.swatch, { backgroundColor: color, borderColor: theme.colors.border }]} />
        <View style={styles.flex}>
          <AppText>{label}</AppText>
          <AppText variant="mono" tone="textSecondary">
            {color}
          </AppText>
        </View>
      </Pressable>
      {expanded ? (
        <View style={styles.editor}>
          <AppText variant="caption">{t('theme.hex')}</AppText>
          <AppTextInput
            value={hexText}
            onChangeText={handleHexChange}
            onEndEditing={handleHexEnd}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={7}
            accessibilityLabel={t('theme.hex')}
            style={styles.mono}
          />
          <AppText variant="caption">{t('theme.hue')}</AppText>
          <Slider
            value={hsl.h}
            min={0}
            max={360}
            step={1}
            accessibilityLabel={t('theme.hue')}
            onChange={(h) => setColor(tokenKey, hslToHex(h, hsl.s, hsl.l))}
          />
          <AppText variant="caption">{t('theme.saturation')}</AppText>
          <Slider
            value={hsl.s}
            min={0}
            max={100}
            step={1}
            accessibilityLabel={t('theme.saturation')}
            onChange={(s) => setColor(tokenKey, hslToHex(hsl.h, s, hsl.l))}
          />
          <AppText variant="caption">{t('theme.lightness')}</AppText>
          <Slider
            value={hsl.l}
            min={0}
            max={100}
            step={1}
            accessibilityLabel={t('theme.lightness')}
            onChange={(l) => setColor(tokenKey, hslToHex(hsl.h, hsl.s, l))}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, overflow: 'hidden' },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, minHeight: 56 },
  swatch: { width: 32, height: 32, borderRadius: 16, borderWidth: 1 },
  editor: { paddingHorizontal: 12, paddingBottom: 12, gap: 6 },
  mono: { fontFamily: 'monospace', textAlign: 'left' },
});
