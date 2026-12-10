import type { ReactElement } from 'react';
import { StyleSheet, TextInput, type TextInputProps } from 'react-native';

import { useTheme } from '../theme/ThemeContext';

export function AppTextInput({ style, ...rest }: TextInputProps): ReactElement {
  const { theme } = useTheme();
  return (
    <TextInput
      placeholderTextColor={theme.colors.textSecondary}
      selectionColor={theme.colors.accent}
      {...rest}
      style={[
        styles.input,
        {
          backgroundColor: theme.colors.surfaceAlt,
          borderColor: theme.colors.border,
          borderRadius: theme.radius,
          color: theme.colors.textPrimary,
          fontSize: 16 * theme.fontScale,
        },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: 48,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
});
