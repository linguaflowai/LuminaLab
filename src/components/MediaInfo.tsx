import { useEffect, useState, type ReactElement } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { formatBytes, formatDateTime, formatDuration, formatExposure } from '../gallery/format';
import { readMediaMetadata, type MediaMetadata } from '../services/mediaMetadata';
import { useTheme } from '../theme/ThemeContext';
import type { MediaItem } from '../types/project';
import { AppText } from './AppText';

interface InfoRow {
  key: string;
  label: string;
  value: string;
  onPress?: () => void;
}

/** Zeigt Aufnahmedatum, GPS-Standort und technische Angaben eines Mediums aufklappbar (+/-). */
export function MediaInfo({ item }: { item: MediaItem }): ReactElement {
  const { t, i18n } = useTranslation();
  const { theme } = useTheme();
  const [metadata, setMetadata] = useState<MediaMetadata | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let active = true;
    if (item.fileUri === null) {
      setMetadata(null);
      return undefined;
    }
    readMediaMetadata(item.fileUri, item.kind)
      .then((value) => {
        if (active) {
          setMetadata(value);
        }
      })
      .catch(() => {
        if (active) {
          setMetadata(null);
        }
      });
    return () => {
      active = false;
    };
  }, [item.fileUri, item.kind]);

  const rows: InfoRow[] = [];
  const language = i18n.language;
  const taken = metadata?.takenAt ?? item.takenAt;
  if (taken !== null) {
    rows.push({ key: 'taken', label: t('info.taken'), value: formatDateTime(taken, language) });
  }
  rows.push({ key: 'imported', label: t('info.imported'), value: formatDateTime(item.createdAt, language) });
  rows.push({ key: 'file', label: t('info.file'), value: item.filename });
  rows.push({ key: 'type', label: t('info.type'), value: item.mimeType });
  if (item.width !== null && item.height !== null) {
    rows.push({ key: 'dim', label: t('info.dimensions'), value: `${item.width} \u00D7 ${item.height}` });
  }
  if (metadata !== null) {
    if (metadata.sizeBytes !== null) {
      rows.push({ key: 'size', label: t('info.size'), value: formatBytes(metadata.sizeBytes) });
    }
    if (metadata.durationMs !== null) {
      rows.push({ key: 'duration', label: t('info.duration'), value: formatDuration(metadata.durationMs) });
    }
    if (metadata.latitude !== null && metadata.longitude !== null) {
      const lat = metadata.latitude;
      const lon = metadata.longitude;
      const coordText = `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
      rows.push({
        key: 'gps',
        label: 'GPS',
        value: coordText,
        onPress: () => {
          const url = `geo:${lat},${lon}?q=${lat},${lon}(${encodeURIComponent(item.filename)})`;
          void Linking.openURL(url).catch(() => undefined);
        },
      });
    }
    if (metadata.altitudeMeters !== null) {
      rows.push({ key: 'alt', label: 'GPS \u2191', value: `${Math.round(metadata.altitudeMeters)} m` });
    }
    if (metadata.directionDegrees !== null) {
      rows.push({ key: 'dir', label: 'GPS \u2316', value: `${Math.round(metadata.directionDegrees)}\u00B0` });
    }
    if (metadata.camera !== null) {
      rows.push({ key: 'camera', label: t('info.camera'), value: metadata.camera });
    }
    if (metadata.lens !== null) {
      rows.push({ key: 'lens', label: 'Lens', value: metadata.lens });
    }
    if (metadata.fNumber !== null) {
      rows.push({ key: 'aperture', label: t('info.aperture'), value: `\u0192/${Number(metadata.fNumber.toFixed(1))}` });
    }
    if (metadata.exposureSeconds !== null) {
      const exposure = formatExposure(metadata.exposureSeconds);
      if (exposure.length > 0) {
        rows.push({ key: 'exposure', label: t('info.exposure'), value: exposure });
      }
    }
    if (metadata.iso !== null) {
      rows.push({ key: 'iso', label: t('info.iso'), value: String(Math.round(metadata.iso)) });
    }
    if (metadata.focalLengthMm !== null) {
      const focalBase = `${Number(metadata.focalLengthMm.toFixed(1))} mm`;
      const focal35 = metadata.focalLength35Mm !== null ? ` (${Math.round(metadata.focalLength35Mm)} mm)` : '';
      rows.push({ key: 'focal', label: t('info.focal'), value: `${focalBase}${focal35}` });
    }
    if (metadata.digitalZoom !== null) {
      rows.push({ key: 'zoom', label: 'Zoom', value: `${Number(metadata.digitalZoom.toFixed(1))}\u00D7` });
    }
    if (metadata.flashFired !== null) {
      rows.push({ key: 'flash', label: 'Flash', value: metadata.flashFired ? '\u26A1' : '\u2014' });
    }
    if (metadata.colorSpace !== null) {
      rows.push({ key: 'colorspace', label: 'Color', value: metadata.colorSpace });
    }
    if (metadata.software !== null) {
      rows.push({ key: 'software', label: 'Software', value: metadata.software });
    }
  }

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radius },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('viewer.info')}
        accessibilityState={{ expanded }}
        onPress={() => setExpanded((prev) => !prev)}
        style={styles.headerRow}
      >
        <AppText variant="heading" accessibilityRole="header">
          {t('viewer.info')}
        </AppText>
        <Ionicons name={expanded ? 'remove-circle-outline' : 'add-circle-outline'} size={24} color={theme.colors.accent} />
      </Pressable>

      {expanded ? (
        <View style={styles.body}>
          {rows.map((row) =>
            row.onPress !== undefined ? (
              <Pressable key={row.key} onPress={row.onPress} style={styles.row}>
                <AppText variant="caption" style={styles.label}>
                  {row.label}
                </AppText>
                <AppText style={[styles.value, { color: theme.colors.accent, textDecorationLine: 'underline' }]}>
                  {row.value}
                </AppText>
              </Pressable>
            ) : (
              <View key={row.key} style={styles.row}>
                <AppText variant="caption" style={styles.label}>
                  {row.label}
                </AppText>
                <AppText style={styles.value}>{row.value}</AppText>
              </View>
            ),
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 36,
  },
  body: {
    gap: 8,
    paddingTop: 10,
  },
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  label: { width: 120 },
  value: { flex: 1 },
});
