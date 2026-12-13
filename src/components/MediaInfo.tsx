import { useEffect, useState, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { formatBytes, formatDateTime, formatDuration, formatExposure } from '../gallery/format';
import { readMediaMetadata, type MediaMetadata } from '../services/mediaMetadata';
import type { MediaItem } from '../types/project';
import { AppText } from './AppText';

interface InfoRow {
  label: string;
  value: string;
}

/** Zeigt Aufnahmedatum und technische Angaben eines Mediums. Nur vorhandene Werte erscheinen. */
export function MediaInfo({ item }: { item: MediaItem }): ReactElement {
  const { t, i18n } = useTranslation();
  const [metadata, setMetadata] = useState<MediaMetadata | null>(null);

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
    rows.push({ label: t('info.taken'), value: formatDateTime(taken, language) });
  }
  rows.push({ label: t('info.imported'), value: formatDateTime(item.createdAt, language) });
  rows.push({ label: t('info.file'), value: item.filename });
  rows.push({ label: t('info.type'), value: item.mimeType });
  if (item.width !== null && item.height !== null) {
    rows.push({ label: t('info.dimensions'), value: `${item.width} \u00D7 ${item.height}` });
  }
  if (metadata !== null) {
    if (metadata.sizeBytes !== null) {
      rows.push({ label: t('info.size'), value: formatBytes(metadata.sizeBytes) });
    }
    if (metadata.durationMs !== null) {
      rows.push({ label: t('info.duration'), value: formatDuration(metadata.durationMs) });
    }
    if (metadata.camera !== null) {
      rows.push({ label: t('info.camera'), value: metadata.camera });
    }
    if (metadata.fNumber !== null) {
      rows.push({ label: t('info.aperture'), value: `\u0192/${Number(metadata.fNumber.toFixed(1))}` });
    }
    if (metadata.exposureSeconds !== null) {
      const exposure = formatExposure(metadata.exposureSeconds);
      if (exposure.length > 0) {
        rows.push({ label: t('info.exposure'), value: exposure });
      }
    }
    if (metadata.iso !== null) {
      rows.push({ label: t('info.iso'), value: String(Math.round(metadata.iso)) });
    }
    if (metadata.focalLengthMm !== null) {
      rows.push({ label: t('info.focal'), value: `${Number(metadata.focalLengthMm.toFixed(1))} mm` });
    }
  }

  return (
    <View style={styles.section}>
      <AppText variant="heading" accessibilityRole="header">
        {t('viewer.info')}
      </AppText>
      {rows.map((row) => (
        <View key={row.label} style={styles.row}>
          <AppText variant="caption" style={styles.label}>
            {row.label}
          </AppText>
          <AppText style={styles.value}>{row.value}</AppText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  label: { width: 120 },
  value: { flex: 1 },
});
