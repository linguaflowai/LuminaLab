import { NativeModule, requireNativeModule } from 'expo';

export interface VideoProbe {
  /** Dauer in Millisekunden */
  durationMs: number;
  /** Breite in Pixeln (nach Beruecksichtigung der Drehung), 0 = unbekannt */
  width: number;
  /** Hoehe in Pixeln (nach Beruecksichtigung der Drehung), 0 = unbekannt */
  height: number;
  /** GPS-Breitengrad aus dem Video-Header (falls vorhanden) */
  latitude: number | null;
  /** GPS-Laengengrad aus dem Video-Header (falls vorhanden) */
  longitude: number | null;
}

export interface ImageGpsProbe {
  latitude?: number | null;
  longitude?: number | null;
  altitudeMeters?: number | null;
  directionDegrees?: number | null;
}

export interface DeviceLocation {
  latitude: number;
  longitude: number;
  altitudeMeters?: number | null;
}

export interface SharedMediaEntry {
  uri: string;
  filename: string;
  mimeType: string;
}

declare class LuminaLabVideoNative extends NativeModule {
  probeVideo(uri: string): Promise<VideoProbe>;
  probeImage(uri: string): Promise<ImageGpsProbe>;
  getCurrentLocation(): Promise<DeviceLocation | null>;
  trimVideo(inputUri: string, startMs: number, endMs: number, outputUri: string, removeAudio: boolean): Promise<void>;
  consumeSharedMedia(): SharedMediaEntry[];
  authenticateDevice(title: string, subtitle: string): Promise<boolean>;
  reverseGeocode(latitude: number, longitude: number): Promise<string | null>;
}

function loadNativeModule(): LuminaLabVideoNative | null {
  try {
    return requireNativeModule<LuminaLabVideoNative>('LuminaLabVideo');
  } catch {
    return null;
  }
}

const nativeModule = loadNativeModule();

/** true, wenn das native Schnitt-Modul in dieser App vorhanden ist. */
export const isVideoTrimAvailable: boolean = nativeModule !== null;

function requireModule(): LuminaLabVideoNative {
  if (nativeModule === null) {
    throw new Error('Das Schnitt-Modul ist auf diesem Geraet nicht verfuegbar.');
  }
  return nativeModule;
}

/** Liest Dauer, Abmessungen und GPS-Standort eines Videos aus. */
export function probeVideo(uri: string): Promise<VideoProbe> {
  return requireModule().probeVideo(uri);
}

/** Liest GPS-Koordinaten eines Fotos ueber Android ExifInterface (inkl. ungestrippter Originaldaten). */
export async function probeImage(uri: string): Promise<ImageGpsProbe> {
  if (nativeModule === null) {
    return {};
  }
  try {
    return await nativeModule.probeImage(uri);
  } catch {
    return {};
  }
}

/** Liefert den letzten bekannten GPS-/Netzwerk-Standort des Geraets (falls Berechtigung erteilt). */
export async function getCurrentLocation(): Promise<DeviceLocation | null> {
  if (nativeModule === null) {
    return null;
  }
  try {
    return await nativeModule.getCurrentLocation();
  } catch {
    return null;
  }
}

/**
 * Schneidet den Bereich startMs bis endMs aus dem Video und schreibt ihn als MP4 (H.264, AAC) nach outputUri.
 * Das Original bleibt unveraendert. Mit removeAudio wird der Ton weggelassen.
 */
export function trimVideo(
  inputUri: string,
  startMs: number,
  endMs: number,
  outputUri: string,
  removeAudio: boolean,
): Promise<void> {
  return requireModule().trimVideo(inputUri, startMs, endMs, outputUri, removeAudio);
}

/** Holt Bilder und Videos ab, die ueber das Android-Teilen-Menue an LuminaLab gesendet wurden. */
export function consumeSharedMedia(): SharedMediaEntry[] {
  if (nativeModule === null) {
    return [];
  }
  try {
    return nativeModule.consumeSharedMedia();
  } catch {
    return [];
  }
}

/** Fragt Fingerabdruck, Gesichtserkennung, Muster oder Geraete-PIN ab, um den privaten Bereich zu oeffnen. */
export async function authenticateDevice(title: string, subtitle: string): Promise<boolean> {
  if (nativeModule === null) {
    return true;
  }
  try {
    return await nativeModule.authenticateDevice(title, subtitle);
  } catch {
    return false;
  }
}

/** Wandelt GPS-Koordinaten ueber den Android-Geocoder in einen Ortsnamen um (z. B. Stadt). */
export async function reverseGeocode(latitude: number, longitude: number): Promise<string | null> {
  if (nativeModule === null) {
    return null;
  }
  try {
    return await nativeModule.reverseGeocode(latitude, longitude);
  } catch {
    return null;
  }
}
