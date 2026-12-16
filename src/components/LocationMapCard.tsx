import { useMemo, useState, type ReactElement } from 'react';
import { Linking, Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Canvas, Circle, Line, Path, Rect, vec } from '@shopify/react-native-skia';

import { useTheme } from '../theme/ThemeContext';
import { AppText } from './AppText';

export interface LocationMapCardProps {
  latitude: number;
  longitude: number;
  placeName?: string | null;
  label: string;
}

const MAP_HEIGHT = 112;

export function LocationMapCard({ latitude, longitude, placeName, label }: LocationMapCardProps): ReactElement {
  const { theme } = useTheme();
  const [mapWidth, setMapWidth] = useState(0);

  const onLayout = (event: LayoutChangeEvent): void => {
    const nextWidth = Math.floor(event.nativeEvent.layout.width);
    if (nextWidth > 0 && nextWidth !== mapWidth) {
      setMapWidth(nextWidth);
    }
  };

  const handleOpenMaps = (): void => {
    const encodedLabel = encodeURIComponent(placeName && placeName.trim().length > 0 ? placeName.trim() : label);
    const geoUrl = `geo:${latitude},${longitude}?q=${latitude},${longitude}(${encodedLabel})`;
    void Linking.openURL(geoUrl).catch(() => undefined);
  };

  const coordText = `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
  const titleText = placeName && placeName.trim().length > 0 ? placeName.trim() : coordText;

  const pinPath = useMemo(() => {
    if (mapWidth <= 0) {
      return '';
    }
    const cx = mapWidth / 2;
    const cy = MAP_HEIGHT / 2 - 6;
    const r = 11;
    return [
      `M ${cx} ${cy + 18}`,
      `C ${cx - 8} ${cy + 7}, ${cx - r} ${cy + 3}, ${cx - r} ${cy - 3}`,
      `A ${r} ${r} 0 1 1 ${cx + r} ${cy - 3}`,
      `C ${cx + r} ${cy + 3}, ${cx + 8} ${cy + 7}, ${cx} ${cy + 18}`,
      'Z',
    ].join(' ');
  }, [mapWidth]);

  const cx = mapWidth / 2;
  const cy = MAP_HEIGHT / 2 - 6;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${titleText} (${coordText})`}
      onPress={handleOpenMaps}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: theme.colors.surfaceAlt,
          borderColor: theme.colors.border,
          borderRadius: Math.min(theme.radius, 12),
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <View style={styles.mapCanvasBox} onLayout={onLayout}>
        {mapWidth > 0 ? (
          <Canvas style={{ width: mapWidth, height: MAP_HEIGHT }}>
            <Rect x={0} y={0} width={mapWidth} height={MAP_HEIGHT} color={theme.colors.background} />
            <Line p1={vec(0, 26)} p2={vec(mapWidth, 34)} color={theme.colors.border} strokeWidth={1.5} />
            <Line p1={vec(0, 78)} p2={vec(mapWidth, 68)} color={theme.colors.border} strokeWidth={2.5} />
            <Line p1={vec(mapWidth * 0.24, 0)} p2={vec(mapWidth * 0.3, MAP_HEIGHT)} color={theme.colors.border} strokeWidth={1.5} />
            <Line p1={vec(mapWidth * 0.72, 0)} p2={vec(mapWidth * 0.66, MAP_HEIGHT)} color={theme.colors.border} strokeWidth={2} />
            <Line p1={vec(0, MAP_HEIGHT * 0.5)} p2={vec(mapWidth, MAP_HEIGHT * 0.5)} color={theme.colors.surface} strokeWidth={4} />
            <Circle cx={cx} cy={cy + 14} r={26} color={theme.colors.accent} opacity={0.14} />
            <Circle cx={cx} cy={cy + 14} r={14} color={theme.colors.accent} opacity={0.26} />
            <Path path={pinPath} color={theme.colors.accent} />
            <Circle cx={cx} cy={cy - 3} r={4} color={theme.colors.accentText} />
          </Canvas>
        ) : null}
      </View>

      <View style={styles.footer}>
        <Ionicons name="location" size={18} color={theme.colors.accent} />
        <View style={styles.textCol}>
          <AppText numberOfLines={1} style={styles.title}>
            {titleText}
          </AppText>
          {placeName && placeName.trim().length > 0 ? (
            <AppText variant="caption" numberOfLines={1}>
              {coordText}
            </AppText>
          ) : null}
        </View>
        <View style={[styles.mapsBadge, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
          <Ionicons name="navigate-outline" size={14} color={theme.colors.accent} />
          <AppText variant="caption" style={{ color: theme.colors.accent, fontWeight: '600' }}>
            Maps
          </AppText>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  mapCanvasBox: {
    width: '100%',
    height: MAP_HEIGHT,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  textCol: {
    flex: 1,
    gap: 1,
  },
  title: {
    fontWeight: '600',
  },
  mapsBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
});
