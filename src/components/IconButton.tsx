import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps, ReactElement } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { useTheme } from '../theme/ThemeContext';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export type IconButtonVariant = 'primary' | 'secondary' | 'plain';

interface IconButtonProps {
  icon: IconName;
  /** Wird nicht angezeigt, sondern von Screenreadern vorgelesen. */
  label: string;
  onPress: () => void;
  variant?: IconButtonVariant;
  disabled?: boolean;
}

export function IconButton({ icon, label, onPress, variant = 'secondary', disabled = false }: IconButtonProps): ReactElement {
  const { theme } = useTheme();
  const { colors } = theme;

  const background = variant === 'primary' ? colors.accent : variant === 'secondary' ? colors.surfaceAlt : 'transparent';
  const border = variant === 'secondary' ? colors.border : background;
  const iconColor = variant === 'primary' ? colors.accentText : variant === 'plain' ? colors.accent : colors.textPrimary;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: background,
          borderColor: border,
          borderRadius: theme.radius,
          opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
        },
      ]}
    >
      <Ionicons name={icon} size={24} color={iconColor} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    width: 48,
    height: 48,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
