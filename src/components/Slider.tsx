import { useRef, useState, type ReactElement } from 'react';
import {
  PanResponder,
  StyleSheet,
  View,
  type AccessibilityActionEvent,
  type LayoutChangeEvent,
} from 'react-native';

import { useTheme } from '../theme/ThemeContext';

interface SliderProps {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  accessibilityLabel: string;
}

const THUMB_SIZE = 26;

function percent(ratio: number): `${number}%` {
  return `${ratio * 100}%`;
}

export function Slider({
  value,
  min,
  max,
  step,
  onChange,
  accessibilityLabel,
}: SliderProps): ReactElement {
  const { theme } = useTheme();
  const widthRef = useRef(0);
  const [, setLayoutTick] = useState(0);
  const latest = useRef({ min, max, step, onChange });
  latest.current = { min, max, step, onChange };

  const applyX = (x: number): void => {
    const width = widthRef.current;
    if (width <= 0) {
      return;
    }
    const current = latest.current;
    const ratio = Math.min(1, Math.max(0, x / width));
    const stepped = Math.round((current.min + ratio * (current.max - current.min)) / current.step) * current.step;
    const clamped = Math.min(current.max, Math.max(current.min, stepped));
    current.onChange(Number(clamped.toFixed(4)));
  };

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => applyX(event.nativeEvent.locationX),
      onPanResponderMove: (event) => applyX(event.nativeEvent.locationX),
    }),
  ).current;

  const onLayout = (event: LayoutChangeEvent): void => {
    widthRef.current = event.nativeEvent.layout.width;
    setLayoutTick((tick) => tick + 1);
  };

  const onAccessibilityAction = (event: AccessibilityActionEvent): void => {
    const direction = event.nativeEvent.actionName === 'increment' ? 1 : -1;
    onChange(Math.min(max, Math.max(min, Number((value + direction * step).toFixed(4)))));
  };

  const ratio = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;

  return (
    <View
      style={styles.hit}
      onLayout={onLayout}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min, max, now: value }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={onAccessibilityAction}
      {...responder.panHandlers}
    >
      <View pointerEvents="none" style={[styles.track, { backgroundColor: theme.colors.border }]}>
        <View
          style={[styles.fill, { width: percent(ratio), backgroundColor: theme.colors.accent }]}
        />
      </View>
      <View
        pointerEvents="none"
        style={[
          styles.thumb,
          {
            left: percent(ratio),
            backgroundColor: theme.colors.accent,
            borderColor: theme.colors.textPrimary,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  hit: {
    height: 44,
    justifyContent: 'center',
    direction: 'ltr',
  },
  track: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  fill: {
    height: 6,
  },
  thumb: {
    position: 'absolute',
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    borderWidth: 2,
    marginLeft: -THUMB_SIZE / 2,
    top: (44 - THUMB_SIZE) / 2,
  },
});
