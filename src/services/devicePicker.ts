import * as Crypto from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';
import { PermissionsAndroid, Platform } from 'react-native';

import {
  consumeSharedMedia,
  getCurrentLocation,
  probeImage,
  type DeviceLocation,
  type SharedMediaEntry,
} from '../../modules/luminalab-video';
import type { NewMediaItem } from '../types/project';
import { safeFilename } from './filenames';
import { readMediaMetadata, saveFallbackCoords } from './mediaMetadata';
import { copyIntoProject } from './mediaStorage';

export { consumeSharedMedia };

export const CAMERA_PERMISSION_DENIED = 'CAMERA_PERMISSION_DENIED';
export type CameraCaptureMode = 'image' | 'video';

function parsePickerExifDate(exif: Record<string, unknown> | null | undefined): number | null {
  if (!exif) {
    return null;
  }
  const raw = exif['DateTimeOriginal'] ?? exif['DateTimeDigitized'] ?? exif['DateTime'];
  if (typeof raw !== 'string') {
    return null;
  }
  const match = raw.trim().match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (!match) {
    return null;
  }
  const iso = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}`;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed.getTime();
}

function parseExifCoordinate(raw: unknown, ref: unknown): number | null {
  let value: number | null = null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    value = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    const dms = trimmed.match(/^(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/);
    if (dms !== null) {
      const d = Number(dms[1]) / Number(dms[2]);
      const m = Number(dms[3]) / Number(dms[4]);
      const s = Number(dms[5]) / Number(dms[6]);
      if (Number.isFinite(d) && Number.isFinite(m) && Number.isFinite(s)) {
        value = Math.abs(d) + Math.abs(m) / 60 + Math.abs(s) / 3600;
        if (d < 0) {
          value = -value;
        }
      }
    } else {
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed)) {
        value = parsed;
      }
    }
  } else if (Array.isArray(raw) && raw.length >= 3) {
    const d = Number(raw[0]);
    const m = Number(raw[1]);
    const s = Number(raw[2]);
    if (Number.isFinite(d) && Number.isFinite(m) && Number.isFinite(s)) {
      value = Math.abs(d) + Math.abs(m) / 60 + Math.abs(s) / 3600;
      if (d < 0) {
        value = -value;
      }
    }
  }
  if (value === null || value === 0 || !Number.isFinite(value) || Math.abs(value) > 180) {
    return null;
  }
  const refStr = typeof ref === 'string' ? ref.trim().toUpperCase() : '';
  if (refStr === 'S' || refStr === 'W') {
    value = -Math.abs(value);
  }
  return value;
}

function parsePickerExifGps(
  exif: Record<string, unknown> | null | undefined,
): { lat: number; lon: number; alt: number | null } | null {
  if (!exif) {
    return null;
  }
  const lat = parseExifCoordinate(exif['GPSLatitude'], exif['GPSLatitudeRef']);
  const lon = parseExifCoordinate(exif['GPSLongitude'], exif['GPSLongitudeRef']);
  if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return null;
  }
  let alt: number | null = null;
  if (typeof exif['GPSAltitude'] === 'number' && Number.isFinite(exif['GPSAltitude'])) {
    alt = exif['GPSAltitude'];
    if (exif['GPSAltitudeRef'] === 1 || exif['GPSAltitudeRef'] === '1') {
      alt = -Math.abs(alt);
    }
  }
  return { lat, lon, alt };
}

function cleanDisplayName(rawName: string | null | undefined, kind: 'image' | 'video', takenAt: number | null): string {
  const fallbackExt = kind === 'video' ? '.mp4' : '.jpg';
  const prefix = kind === 'video' ? 'Video' : 'Foto';
  const dateObj = takenAt !== null ? new Date(takenAt) : new Date();
  const datePart = dateObj.toISOString().slice(0, 10);
  const fallback = `${prefix}_${datePart}${fallbackExt}`;

  if (!rawName || rawName.trim().length === 0) {
    return fallback;
  }

  const base = rawName.replace(/\.[a-z0-9]+$/i, '').trim();
  const isCryptic =
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(base) ||
    /^[0-9a-f]{24,}$/i.test(base) ||
    /^\d{10,}$/.test(base);

  if (isCryptic) {
    const extMatch = rawName.match(/\.[a-z0-9]+$/i);
    return `${prefix}_${datePart}${extMatch ? extMatch[0].toLowerCase() : fallbackExt}`;
  }

  return rawName;
}

async function requestMediaLocationPermission(): Promise<void> {
  if (Platform.OS !== 'android') {
    return;
  }
  const perm = PermissionsAndroid.PERMISSIONS.ACCESS_MEDIA_LOCATION;
  if (perm !== undefined) {
    try {
      await PermissionsAndroid.request(perm);
    } catch {
      // Optional
    }
  }
}
async function assetToNewMediaItem(
  projectId: string,
  asset: ImagePicker.ImagePickerAsset,
  fallbackLocation: DeviceLocation | null = null,
): Promise<NewMediaItem> {
  const isVideo = asset.type === 'video' || (asset.mimeType ?? '').startsWith('video/');
  const kind = isVideo ? 'video' : 'image';
  const exifDate = parsePickerExifDate(asset.exif);
  let coords = parsePickerExifGps(asset.exif);
  if (coords === null && kind === 'image') {
    const nativeGps = await probeImage(asset.uri);
    if (
      nativeGps.latitude !== undefined &&
      nativeGps.latitude !== null &&
      nativeGps.longitude !== undefined &&
      nativeGps.longitude !== null
    ) {
      coords = {
        lat: nativeGps.latitude,
        lon: nativeGps.longitude,
        alt: nativeGps.altitudeMeters ?? null,
      };
    }
  }
  if (coords === null && fallbackLocation !== null) {
    coords = {
      lat: fallbackLocation.latitude,
      lon: fallbackLocation.longitude,
      alt: fallbackLocation.altitudeMeters ?? null,
    };
  }
  const tempName = cleanDisplayName(asset.fileName, kind, exifDate);
  const fileUri = await copyIntoProject(asset.uri, projectId, safeFilename(Crypto.randomUUID(), tempName));
  if (coords !== null) {
    await saveFallbackCoords(fileUri, coords.lat, coords.lon, coords.alt);
  }
  const metadata = exifDate !== null ? { takenAt: exifDate } : await readMediaMetadata(fileUri, kind);
  const finalName = cleanDisplayName(asset.fileName, kind, metadata.takenAt);
  return {
    kind,
    source: 'local',
    filename: finalName,
    mimeType: asset.mimeType ?? (isVideo ? 'video/mp4' : 'image/jpeg'),
    width: asset.width > 0 ? asset.width : null,
    height: asset.height > 0 ? asset.height : null,
    fileUri,
    takenAt: metadata.takenAt,
  };
}

/**
 * Oeffnet die System-Mediengalerie (ohne Konto und ohne Einrichtung) und kopiert die
 * gewaehlten Bilder und Videos vollstaendig und asynchron in den Medienordner des Projekts.
 */
export async function pickFromGallery(projectId: string): Promise<NewMediaItem[]> {
  await requestMediaLocationPermission();
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images', 'videos'],
    allowsMultipleSelection: true,
    selectionLimit: 0,
    exif: true,
    quality: 1,
    videoExportPreset: ImagePicker.VideoExportPreset.Passthrough,
  });
  if (result.canceled) {
    return [];
  }
  const items: NewMediaItem[] = [];
  for (const asset of result.assets) {
    items.push(await assetToNewMediaItem(projectId, asset));
  }
  return items;
}

/**
 * Oeffnet die Geraetekamera gezielt fuer Foto oder Video und speichert die Aufnahme
 * ausschliesslich lokal im Medienordner des Projekts.
 */
export async function captureWithCamera(projectId: string, mode: CameraCaptureMode): Promise<NewMediaItem[]> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    throw new Error(CAMERA_PERMISSION_DENIED);
  }
  if (mode === 'video' && Platform.OS === 'android' && PermissionsAndroid.PERMISSIONS.RECORD_AUDIO !== undefined) {
    const audioStatus = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
    if (audioStatus !== PermissionsAndroid.RESULTS.GRANTED) {
      throw new Error(CAMERA_PERMISSION_DENIED);
    }
  }
  if (Platform.OS === 'android' && PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION !== undefined) {
    try {
      await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION);
    } catch {
      // Standort ist optional
    }
  }
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: mode === 'video' ? ['videos'] : ['images'],
    exif: true,
    quality: 1,
    videoExportPreset: ImagePicker.VideoExportPreset.Passthrough,
  });
  if (result.canceled || result.assets.length === 0) {
    return [];
  }
  const deviceLoc = await getCurrentLocation();
  const items: NewMediaItem[] = [];
  for (const asset of result.assets) {
    items.push(await assetToNewMediaItem(projectId, asset, deviceLoc));
  }
  return items;
}

/** Verarbeitet Bilder und Videos, die ueber "Teilen -> LuminaLab" gesendet wurden. */
export async function importSharedMedia(projectId: string, entries: SharedMediaEntry[]): Promise<NewMediaItem[]> {
  if (entries.length === 0) {
    return [];
  }
  await requestMediaLocationPermission();
  const items: NewMediaItem[] = [];
  for (const entry of entries) {
    const isVideo = entry.mimeType.startsWith('video/') || /\.(mp4|mov|mkv|avi|webm)$/i.test(entry.filename);
    const kind = isVideo ? 'video' : 'image';
    const nativeGps = kind === 'image' ? await probeImage(entry.uri) : {};
    const tempName = cleanDisplayName(entry.filename, kind, null);
    const fileUri = await copyIntoProject(entry.uri, projectId, safeFilename(Crypto.randomUUID(), tempName));
    if (
      nativeGps.latitude !== undefined &&
      nativeGps.latitude !== null &&
      nativeGps.longitude !== undefined &&
      nativeGps.longitude !== null
    ) {
      await saveFallbackCoords(fileUri, nativeGps.latitude, nativeGps.longitude, nativeGps.altitudeMeters ?? null);
    }
    const metadata = await readMediaMetadata(fileUri, kind);
    const finalName = cleanDisplayName(entry.filename, kind, metadata.takenAt);
    items.push({
      kind,
      source: 'local',
      filename: finalName,
      mimeType: entry.mimeType.length > 0 ? entry.mimeType : isVideo ? 'video/mp4' : 'image/jpeg',
      width: null,
      height: null,
      fileUri,
      takenAt: metadata.takenAt,
    });
  }
  return items;
}
