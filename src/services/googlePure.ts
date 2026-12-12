import type { MediaKind } from '../types/project';

export const PHOTOS_PICKER_SCOPE = 'https://www.googleapis.com/auth/photospicker.mediaitems.readonly';
export const PICKER_API_BASE = 'https://photospicker.googleapis.com/v1';

export interface PickingSession {
  id: string;
  pickerUri: string;
  mediaItemsSet: boolean;
  /** Empfohlene Wartezeit zwischen zwei Abfragen in Millisekunden. */
  pollIntervalMs: number;
  /** Maximale Gesamtwartezeit in Millisekunden. */
  timeoutMs: number;
}

export interface PickedItem {
  id: string;
  kind: MediaKind;
  baseUrl: string;
  mimeType: string;
  filename: string;
  width: number | null;
  height: number | null;
}

const DEFAULT_POLL_MS = 5000;
const DEFAULT_TIMEOUT_MS = 10 * 60 * 1000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Wandelt eine JSON-Dauer wie "3.5s" in Millisekunden um. */
export function parseDuration(value: unknown): number | null {
  if (typeof value !== 'string') {
    return null;
  }
  const match = /^(\d+(?:\.\d+)?)s$/.exec(value.trim());
  if (match?.[1] === undefined) {
    return null;
  }
  const ms = Math.round(parseFloat(match[1]) * 1000);
  return Number.isFinite(ms) ? ms : null;
}

export function parseSession(data: unknown): PickingSession | null {
  if (!isRecord(data) || typeof data.id !== 'string' || typeof data.pickerUri !== 'string') {
    return null;
  }
  const polling = isRecord(data.pollingConfig) ? data.pollingConfig : {};
  const pollIntervalMs = Math.max(1000, parseDuration(polling.pollInterval) ?? DEFAULT_POLL_MS);
  const timeoutMs = parseDuration(polling.timeoutIn) ?? DEFAULT_TIMEOUT_MS;
  return {
    id: data.id,
    pickerUri: data.pickerUri,
    mediaItemsSet: data.mediaItemsSet === true,
    pollIntervalMs,
    timeoutMs,
  };
}

function positiveInt(value: unknown): number | null {
  const n = typeof value === 'string' ? Number(value) : value;
  return typeof n === 'number' && Number.isInteger(n) && n > 0 ? n : null;
}

export function parsePickedItems(data: unknown): { items: PickedItem[]; nextPageToken: string | null } {
  if (!isRecord(data)) {
    return { items: [], nextPageToken: null };
  }
  const list = Array.isArray(data.mediaItems) ? data.mediaItems : [];
  const items: PickedItem[] = [];
  for (const entry of list) {
    if (!isRecord(entry) || typeof entry.id !== 'string' || !isRecord(entry.mediaFile)) {
      continue;
    }
    const file = entry.mediaFile;
    if (typeof file.baseUrl !== 'string' || !file.baseUrl.startsWith('https://')) {
      continue;
    }
    const mimeType = typeof file.mimeType === 'string' && file.mimeType.length > 0 ? file.mimeType : 'application/octet-stream';
    const meta = isRecord(file.mediaFileMetadata) ? file.mediaFileMetadata : {};
    const kind: MediaKind = entry.type === 'VIDEO' || mimeType.startsWith('video/') ? 'video' : 'image';
    items.push({
      id: entry.id,
      kind,
      baseUrl: file.baseUrl,
      mimeType,
      filename: typeof file.filename === 'string' && file.filename.length > 0 ? file.filename : `${entry.id}`,
      width: positiveInt(meta.width),
      height: positiveInt(meta.height),
    });
  }
  const token = typeof data.nextPageToken === 'string' && data.nextPageToken.length > 0 ? data.nextPageToken : null;
  return { items, nextPageToken: token };
}

/** Bilder: =d (Original ohne Standort), Videos: =dv (Video-Bytes). */
export function buildDownloadUrl(item: PickedItem): string {
  return `${item.baseUrl}${item.kind === 'video' ? '=dv' : '=d'}`;
}

/** Erzeugt einen sicheren, eindeutigen Dateinamen. */
export function safeFilename(id: string, filename: string): string {
  const cleaned = filename
    .replace(/[\\/:*?"<>|\u0000-\u001F]/g, '_')
    .replace(/^\.+/, '')
    .slice(-80);
  const prefix = id.replace(/[^A-Za-z0-9]/g, '').slice(0, 10) || 'item';
  return `${prefix}_${cleaned.length > 0 ? cleaned : 'media'}`;
}

/** Liest die Query-Parameter einer Rueckkehr-Adresse (auch mit eigenem Schema wie luminalab://...). */
export function parseQuery(url: string): Record<string, string> {
  const hashless = url.split('#')[0] ?? '';
  const query = hashless.includes('?') ? hashless.slice(hashless.indexOf('?') + 1) : '';
  const result: Record<string, string> = {};
  for (const pair of query.split('&')) {
    if (pair.length === 0) {
      continue;
    }
    const index = pair.indexOf('=');
    const rawKey = index === -1 ? pair : pair.slice(0, index);
    const rawValue = index === -1 ? '' : pair.slice(index + 1);
    try {
      result[decodeURIComponent(rawKey.replace(/\+/g, ' '))] = decodeURIComponent(rawValue.replace(/\+/g, ' '));
    } catch {
      // Ungueltig kodierte Paare werden ignoriert
    }
  }
  return result;
}
