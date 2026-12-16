import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';

import { isVideoTrimAvailable, probeImage, probeVideo } from '../../modules/luminalab-video';
import type { MediaKind } from '../types/project';

/** Aus der Mediendatei gelesene Angaben. Fehlende Werte sind null. */
export interface MediaMetadata {
  /** Aufnahmezeitpunkt in Millisekunden seit 1970 */
  takenAt: number | null;
  sizeBytes: number | null;
  camera: string | null;
  lens: string | null;
  fNumber: number | null;
  /** Belichtungszeit in Sekunden */
  exposureSeconds: number | null;
  iso: number | null;
  focalLengthMm: number | null;
  focalLength35Mm: number | null;
  flashFired: boolean | null;
  digitalZoom: number | null;
  software: string | null;
  colorSpace: string | null;
  latitude: number | null;
  longitude: number | null;
  altitudeMeters: number | null;
  directionDegrees: number | null;
  durationMs: number | null;
}

export const EMPTY_METADATA: Readonly<MediaMetadata> = {
  takenAt: null,
  sizeBytes: null,
  camera: null,
  lens: null,
  fNumber: null,
  exposureSeconds: null,
  iso: null,
  focalLengthMm: null,
  focalLength35Mm: null,
  flashFired: null,
  digitalZoom: null,
  software: null,
  colorSpace: null,
  latitude: null,
  longitude: null,
  altitudeMeters: null,
  directionDegrees: null,
  durationMs: null,
};

const COORDS_STORAGE_KEY = 'luminalab:media-coords:v1';
type CoordsEntry = { lat: number; lon: number; alt?: number | null };
type CoordsCache = Record<string, CoordsEntry>;
let coordsMemoryCache: CoordsCache | null = null;

function fileKeyFromUri(uri: string): string {
  const clean = uri.split('?')[0] ?? uri;
  const idx = clean.lastIndexOf('/');
  return idx >= 0 ? clean.slice(idx + 1) : clean;
}

async function loadCoordsCache(): Promise<CoordsCache> {
  if (coordsMemoryCache !== null) {
    return coordsMemoryCache;
  }
  try {
    const raw = await AsyncStorage.getItem(COORDS_STORAGE_KEY);
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        coordsMemoryCache = parsed as CoordsCache;
        return coordsMemoryCache;
      }
    }
  } catch {
    // Beschaedigten Cache ignorieren
  }
  coordsMemoryCache = {};
  return coordsMemoryCache;
}

/** Speichert GPS-Koordinaten aus dem Picker-EXIF oder Geraetestandort als Fallback. */
export async function saveFallbackCoords(
  fileUri: string,
  lat: number,
  lon: number,
  alt: number | null = null,
): Promise<void> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return;
  }
  if (lat === 0 && lon === 0) {
    return;
  }
  const key = fileKeyFromUri(fileUri);
  if (key.length === 0) {
    return;
  }
  const cache = await loadCoordsCache();
  cache[key] = { lat, lon, alt };
  coordsMemoryCache = cache;
  try {
    await AsyncStorage.setItem(COORDS_STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // Speicherfehler ignorieren
  }
}
interface ReadHandle {
  offset: number | null;
  readonly size: number | null;
  readBytes(length: number): Uint8Array | Promise<Uint8Array>;
  close(): void;
}

const JPEG_HEAD_BYTES = 1_048_576;
const MP4_MOOV_BYTES = 524_288;
const MAX_TOP_LEVEL_BOXES = 64;
const MP4_EPOCH_OFFSET_SECONDS = 2_082_844_800;
const MIN_PLAUSIBLE_TIME = Date.UTC(1990, 0, 1);
const DAY_MS = 86_400_000;
const TYPE_SIZES: Readonly<Record<number, number>> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

function isPlausibleTime(ms: number): boolean {
  return Number.isFinite(ms) && ms >= MIN_PLAUSIBLE_TIME && ms <= Date.now() + DAY_MS;
}

function openHandle(file: FileSystem.File): ReadHandle {
  const mode = (FileSystem as unknown as { FileMode?: { ReadOnly?: unknown } }).FileMode?.ReadOnly;
  const opener = file as unknown as { open: (openMode?: unknown) => ReadHandle };
  return opener.open(mode);
}

async function readRange(handle: ReadHandle, offset: number, length: number, size: number): Promise<Uint8Array> {
  if (offset < 0 || offset >= size || length <= 0) {
    return new Uint8Array(0);
  }
  handle.offset = offset;
  return handle.readBytes(Math.min(length, size - offset));
}

function view(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function fourCC(dv: DataView, position: number): string {
  return String.fromCharCode(
    dv.getUint8(position),
    dv.getUint8(position + 1),
    dv.getUint8(position + 2),
    dv.getUint8(position + 3),
  );
}

interface IfdEntry {
  type: number;
  count: number;
  dataOffset: number;
}

function readIfd(dv: DataView, tiffStart: number, ifdOffset: number, little: boolean): Map<number, IfdEntry> {
  const entries = new Map<number, IfdEntry>();
  const base = tiffStart + ifdOffset;
  if (base + 2 > dv.byteLength) {
    return entries;
  }
  const count = dv.getUint16(base, little);
  for (let index = 0; index < count && index < 512; index += 1) {
    const position = base + 2 + index * 12;
    if (position + 12 > dv.byteLength) {
      break;
    }
    const tag = dv.getUint16(position, little);
    const type = dv.getUint16(position + 2, little);
    const valueCount = dv.getUint32(position + 4, little);
    const unit = TYPE_SIZES[type];
    if (unit === undefined) {
      continue;
    }
    const total = unit * valueCount;
    const dataOffset = total <= 4 ? position + 8 : tiffStart + dv.getUint32(position + 8, little);
    if (dataOffset >= 0 && dataOffset + total <= dv.byteLength) {
      entries.set(tag, { type, count: valueCount, dataOffset });
    }
  }
  return entries;
}

function readAscii(dv: DataView, entry: IfdEntry | undefined): string | null {
  if (entry === undefined || entry.type !== 2) {
    return null;
  }
  const length = Math.min(entry.count, 80);
  let text = '';
  for (let index = 0; index < length; index += 1) {
    const code = dv.getUint8(entry.dataOffset + index);
    if (code === 0) {
      break;
    }
    text += String.fromCharCode(code);
  }
  const trimmed = text.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readRationalAt(dv: DataView, offset: number, little: boolean, signed: boolean): number | null {
  if (offset < 0 || offset + 8 > dv.byteLength) {
    return null;
  }
  const num = signed ? dv.getInt32(offset, little) : dv.getUint32(offset, little);
  const den = signed ? dv.getInt32(offset + 4, little) : dv.getUint32(offset + 4, little);
  return den === 0 ? null : num / den;
}

function readNumber(dv: DataView, entry: IfdEntry | undefined, little: boolean): number | null {
  if (entry === undefined || entry.count < 1) {
    return null;
  }
  if (entry.type === 1) {
    return dv.getUint8(entry.dataOffset);
  }
  if (entry.type === 3) {
    return dv.getUint16(entry.dataOffset, little);
  }
  if (entry.type === 4) {
    return dv.getUint32(entry.dataOffset, little);
  }
  if (entry.type === 5) {
    return readRationalAt(dv, entry.dataOffset, little, false);
  }
  if (entry.type === 9) {
    return dv.getInt32(entry.dataOffset, little);
  }
  if (entry.type === 10) {
    return readRationalAt(dv, entry.dataOffset, little, true);
  }
  return null;
}

function readGpsCoord(
  dv: DataView,
  coordEntry: IfdEntry | undefined,
  refEntry: IfdEntry | undefined,
  little: boolean,
): number | null {
  if (coordEntry === undefined || (coordEntry.type !== 5 && coordEntry.type !== 10) || coordEntry.count < 3) {
    return null;
  }
  const signed = coordEntry.type === 10;
  const deg = readRationalAt(dv, coordEntry.dataOffset, little, signed);
  const min = readRationalAt(dv, coordEntry.dataOffset + 8, little, signed);
  const sec = readRationalAt(dv, coordEntry.dataOffset + 16, little, signed);
  if (deg === null || min === null || sec === null) {
    return null;
  }
  let decimal = Math.abs(deg) + Math.abs(min) / 60 + Math.abs(sec) / 3600;
  if (deg < 0) {
    decimal = -decimal;
  }
  const ref = readAscii(dv, refEntry)?.toUpperCase();
  if (ref === 'S' || ref === 'W') {
    decimal = -Math.abs(decimal);
  }
  if (decimal === 0) {
    return null;
  }
  return Number.isFinite(decimal) && Math.abs(decimal) <= 180 ? decimal : null;
}
function parseExifDate(text: string | null, offsetText: string | null): number | null {
  if (text === null) {
    return null;
  }
  const match = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(text);
  if (match === null) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const offset = offsetText === null ? null : /^([+-])(\d{2}):(\d{2})$/.exec(offsetText);
  let value: number;
  if (offset !== null) {
    const sign = offset[1] === '-' ? -1 : 1;
    const minutes = Number(offset[2]) * 60 + Number(offset[3]);
    value = Date.UTC(year, month - 1, day, hour, minute, second) - sign * minutes * 60_000;
  } else {
    value = new Date(year, month - 1, day, hour, minute, second).getTime();
  }
  return isPlausibleTime(value) ? value : null;
}

function joinCamera(make: string | null, model: string | null): string | null {
  if (model === null) {
    return make;
  }
  if (make === null || model.toLowerCase().startsWith(make.toLowerCase())) {
    return model;
  }
  return `${make} ${model}`;
}

function parseColorSpace(code: number | null): string | null {
  if (code === 1) {
    return 'sRGB';
  }
  if (code === 2) {
    return 'Adobe RGB';
  }
  return null;
}

function parseJpegExif(bytes: Uint8Array): Partial<MediaMetadata> {
  const result: Partial<MediaMetadata> = {};
  try {
    const dv = view(bytes);
    if (bytes.length < 4 || dv.getUint8(0) !== 0xff || dv.getUint8(1) !== 0xd8) {
      return result;
    }
    let position = 2;
    while (position + 4 <= bytes.length) {
      while (position < bytes.length && dv.getUint8(position) === 0xff) {
        position += 1;
      }
      if (position >= bytes.length) {
        break;
      }
      const marker = dv.getUint8(position);
      position += 1;
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        continue;
      }
      if (marker === 0xda || marker === 0xd9) {
        break;
      }
      if (position + 2 > bytes.length) {
        break;
      }
      const segmentLength = dv.getUint16(position);
      if (segmentLength < 2) {
        break;
      }
      if (marker === 0xe1 && segmentLength >= 14 && position + 8 <= bytes.length && fourCC(dv, position + 2) === 'Exif') {
        readTiff(dv, position + 8, result);
        break;
      }
      position += segmentLength;
    }
  } catch {
    // Beschaedigte oder abgeschnittene Exif-Daten: bisher Gelesenes bleibt erhalten
  }
  return result;
}

function readTiff(dv: DataView, tiffStart: number, result: Partial<MediaMetadata>): void {
  const order = dv.getUint16(tiffStart);
  const little = order === 0x4949;
  if (!little && order !== 0x4d4d) {
    return;
  }
  if (dv.getUint16(tiffStart + 2, little) !== 42) {
    return;
  }
  const ifd0 = readIfd(dv, tiffStart, dv.getUint32(tiffStart + 4, little), little);
  result.camera = joinCamera(readAscii(dv, ifd0.get(0x010f)), readAscii(dv, ifd0.get(0x0110)));
  result.software = readAscii(dv, ifd0.get(0x0131));

  const exifPointer = readNumber(dv, ifd0.get(0x8769), little);
  if (exifPointer !== null) {
    const exif = readIfd(dv, tiffStart, exifPointer, little);
    const offsetText = readAscii(dv, exif.get(0x9011)) ?? readAscii(dv, exif.get(0x9010));
    result.takenAt =
      parseExifDate(readAscii(dv, exif.get(0x9003)), offsetText) ??
      parseExifDate(readAscii(dv, exif.get(0x9004)), offsetText) ??
      parseExifDate(readAscii(dv, ifd0.get(0x0132)), null);
    result.exposureSeconds = readNumber(dv, exif.get(0x829a), little);
    result.fNumber = readNumber(dv, exif.get(0x829d), little);
    result.iso = readNumber(dv, exif.get(0x8827), little);
    result.focalLengthMm = readNumber(dv, exif.get(0x920a), little);
    result.focalLength35Mm = readNumber(dv, exif.get(0xa405), little);
    result.lens = readAscii(dv, exif.get(0xa434));
    result.colorSpace = parseColorSpace(readNumber(dv, exif.get(0xa001), little));
    const zoom = readNumber(dv, exif.get(0xa404), little);
    result.digitalZoom = zoom !== null && zoom > 1 ? zoom : null;
    const flashRaw = readNumber(dv, exif.get(0x9209), little);
    result.flashFired = flashRaw !== null ? (flashRaw & 1) === 1 : null;
  } else {
    result.takenAt = parseExifDate(readAscii(dv, ifd0.get(0x0132)), null);
  }

  const gpsPointer = readNumber(dv, ifd0.get(0x8825), little);
  if (gpsPointer !== null) {
    const gps = readIfd(dv, tiffStart, gpsPointer, little);
    result.latitude = readGpsCoord(dv, gps.get(0x0002), gps.get(0x0001), little);
    result.longitude = readGpsCoord(dv, gps.get(0x0004), gps.get(0x0003), little);
    const alt = readNumber(dv, gps.get(0x0006), little);
    const altRef = readNumber(dv, gps.get(0x0005), little);
    if (alt !== null) {
      result.altitudeMeters = altRef === 1 ? -alt : alt;
    }
    const dir = readNumber(dv, gps.get(0x0011), little);
    if (dir !== null && dir >= 0 && dir <= 360) {
      result.directionDegrees = dir;
    }
  }
}
function extractIso6709(bytes: Uint8Array, result: Partial<MediaMetadata>): void {
  let text = '';
  for (let i = 0; i < bytes.length; i += 1) {
    const code = bytes[i] ?? 0;
    text += code >= 32 && code <= 126 ? String.fromCharCode(code) : ' ';
  }
  const match = /([+-]\d{1,2}\.\d{3,})([+-]\d{1,3}\.\d{3,})([+-]\d+(?:\.\d+)?)?\//.exec(text);
  if (match === null) {
    return;
  }
  const lat = Number(match[1]);
  const lon = Number(match[2]);
  if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
    result.latitude = lat;
    result.longitude = lon;
    if (match[3] !== undefined) {
      const alt = Number(match[3]);
      if (Number.isFinite(alt)) {
        result.altitudeMeters = alt;
      }
    }
  }
}

function parseMoov(body: Uint8Array): Partial<MediaMetadata> {
  const result: Partial<MediaMetadata> = {};
  try {
    const dv = view(body);
    let position = 0;
    while (position + 8 <= body.length) {
      const boxSize = dv.getUint32(position);
      if (boxSize < 8) {
        break;
      }
      if (fourCC(dv, position + 4) === 'mvhd') {
        const version = dv.getUint8(position + 8);
        let creation: number;
        let timescale: number;
        let duration: number;
        if (version === 1) {
          creation = dv.getUint32(position + 12) * 4_294_967_296 + dv.getUint32(position + 16);
          timescale = dv.getUint32(position + 28);
          duration = dv.getUint32(position + 32) * 4_294_967_296 + dv.getUint32(position + 36);
        } else {
          creation = dv.getUint32(position + 12);
          timescale = dv.getUint32(position + 20);
          duration = dv.getUint32(position + 24);
        }
        const takenAt = (creation - MP4_EPOCH_OFFSET_SECONDS) * 1000;
        result.takenAt = creation > 0 && isPlausibleTime(takenAt) ? takenAt : null;
        result.durationMs = timescale > 0 && duration > 0 ? Math.round((duration / timescale) * 1000) : null;
        break;
      }
      position += boxSize;
    }
    extractIso6709(body, result);
  } catch {
    // Unerwarteter Aufbau: keine Angaben
  }
  return result;
}

async function readMp4(handle: ReadHandle, size: number): Promise<Partial<MediaMetadata>> {
  let offset = 0;
  for (let guard = 0; guard < MAX_TOP_LEVEL_BOXES && offset + 8 <= size; guard += 1) {
    const head = await readRange(handle, offset, 16, size);
    if (head.length < 8) {
      break;
    }
    const dv = view(head);
    let boxSize = dv.getUint32(0);
    const type = fourCC(dv, 4);
    let headerLength = 8;
    if (boxSize === 1) {
      if (head.length < 16) {
        break;
      }
      boxSize = dv.getUint32(8) * 4_294_967_296 + dv.getUint32(12);
      headerLength = 16;
    } else if (boxSize === 0) {
      boxSize = size - offset;
    }
    if (boxSize < headerLength) {
      break;
    }
    if (type === 'moov') {
      const body = await readRange(handle, offset + headerLength, Math.min(boxSize - headerLength, MP4_MOOV_BYTES), size);
      return parseMoov(body);
    }
    offset += boxSize;
  }
  return {};
}

export async function readMediaMetadata(uri: string, kind: MediaKind): Promise<MediaMetadata> {
  const result: MediaMetadata = { ...EMPTY_METADATA };
  try {
    const file = new FileSystem.File(uri);
    if (!file.exists) {
      return result;
    }
    const size = Number(file.size ?? 0);
    result.sizeBytes = size > 0 ? size : null;
    if (size <= 0) {
      return result;
    }
    const handle = openHandle(file);
    try {
      const found =
        kind === 'image'
          ? parseJpegExif(await readRange(handle, 0, JPEG_HEAD_BYTES, size))
          : await readMp4(handle, size);
      Object.assign(result, stripNulls(found));
    } finally {
      handle.close();
    }
    if (kind === 'image' && (result.latitude === null || result.longitude === null)) {
      const nativeGps = await probeImage(uri);
      if (
        nativeGps.latitude !== undefined &&
        nativeGps.latitude !== null &&
        nativeGps.longitude !== undefined &&
        nativeGps.longitude !== null
      ) {
        result.latitude = nativeGps.latitude;
        result.longitude = nativeGps.longitude;
        if (result.altitudeMeters === null && nativeGps.altitudeMeters !== undefined && nativeGps.altitudeMeters !== null) {
          result.altitudeMeters = nativeGps.altitudeMeters;
        }
        if (result.directionDegrees === null && nativeGps.directionDegrees !== undefined && nativeGps.directionDegrees !== null) {
          result.directionDegrees = nativeGps.directionDegrees;
        }
      }
    }
    if (kind === 'video' && isVideoTrimAvailable && (result.latitude === null || result.longitude === null)) {
      try {
        const probed = await probeVideo(uri);
        if (probed.latitude !== null && probed.longitude !== null) {
          result.latitude = probed.latitude;
          result.longitude = probed.longitude;
        }
        if (result.durationMs === null && probed.durationMs > 0) {
          result.durationMs = Math.round(probed.durationMs);
        }
      } catch {
        // Fallback ignorieren
      }
    }
    if (result.latitude === null || result.longitude === null) {
      const coordsCache = await loadCoordsCache();
      const fallback = coordsCache[fileKeyFromUri(uri)];
      if (fallback !== undefined) {
        result.latitude = fallback.lat;
        result.longitude = fallback.lon;
        if (result.altitudeMeters === null && fallback.alt !== undefined && fallback.alt !== null) {
          result.altitudeMeters = fallback.alt;
        }
      }
    }
    return result;
  } catch {
    return result;
  }
}

function stripNulls(value: Partial<MediaMetadata>): Partial<MediaMetadata> {
  const cleaned: Partial<MediaMetadata> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (entry !== undefined && entry !== null) {
      (cleaned as Record<string, unknown>)[key] = entry;
    }
  }
  return cleaned;
}
