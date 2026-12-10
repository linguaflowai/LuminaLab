import type { ReactElement } from 'react';
import { Platform, Text, type TextProps } from 'react-native';

import { useTheme } from '../theme/ThemeContext';
import type { ColorTokenKey } from '../theme/types';

export type TextVariant = 'title' | 'heading' | 'body' | 'caption' | 'mono';

const SIZES: Readonly<Record<TextVariant, number>> = {
  title: 28,
  heading: 18,
  body: 16,
  caption: 13,
  mono: 14,
};

interface AppTextProps extends TextProps {
  variant?: TextVariant;
  tone?: ColorTokenKey;
}

export function AppText({ variant = 'body', tone, style, ...rest }: AppTextProps): ReactElement {
  const { theme } = useTheme();
  const colorKey: ColorTokenKey = tone ?? (variant === 'caption' ? 'textSecondary' : 'textPrimary');
  return (
    <Text
      {...rest}
      style={[
        {
          color: theme.colors[colorKey],
          fontSize: SIZES[variant] * theme.fontScale,
          fontWeight: variant === 'title' ? '700' : variant === 'heading' ? '600' : '400',
          fontFamily: variant === 'mono' ? Platform.select({ ios: 'Menlo', default: 'monospace' }) : undefined,
        },
        style,
      ]}
    />
  );
}
