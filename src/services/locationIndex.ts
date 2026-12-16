import AsyncStorage from '@react-native-async-storage/async-storage';

import { reverseGeocode } from '../../modules/luminalab-video';
import type { MediaItem } from '../types/project';
import { readMediaMetadata } from './mediaMetadata';

const STORAGE_KEY = 'luminalab:media-places:v2';

type PlaceCache = Record<string, string>;

let memoryCache: PlaceCache | null = null;

async function loadCache(): Promise<PlaceCache> {
  if (memoryCache !== null) {
    return memoryCache;
  }
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        memoryCache = parsed as PlaceCache;
        return memoryCache;
      }
    }
  } catch {
    // Beschaedigten Cache ignorieren
  }
  memoryCache = {};
  return memoryCache;
}

async function saveCache(cache: PlaceCache): Promise<void> {
  memoryCache = cache;
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // Speicherfehler ignorieren
  }
}

function formatFallbackCoords(lat: number, lon: number): string {
  return `${lat.toFixed(2)}\u00B0, ${lon.toFixed(2)}\u00B0`;
}

/**
 * Ermittelt fuer alle Medien mit GPS-Daten den Ortsnamen (z. B. Stadt) und speichert
 * das Ergebnis dauerhaft im lokalen Cache. Gibt eine Map von mediaId -> Ortsname zurueck.
 */
export async function resolvePlacesForItems(items: readonly MediaItem[]): Promise<Readonly<Record<string, string>>> {
  const cache = await loadCache();
  let dirty = false;

  for (const item of items) {
    if (cache[item.id] !== undefined) {
      continue;
    }
    if (item.fileUri === null) {
      cache[item.id] = '';
      dirty = true;
      continue;
    }
    try {
      const meta = await readMediaMetadata(item.fileUri, item.kind);
      if (meta.latitude !== null && meta.longitude !== null) {
        const name = await reverseGeocode(meta.latitude, meta.longitude);
        const resolved = name !== null && name.trim().length > 0 ? name.trim() : formatFallbackCoords(meta.latitude, meta.longitude);
        cache[item.id] = resolved;
        dirty = true;
      } else {
        cache[item.id] = '';
        dirty = true;
      }
    } catch {
      // Beim naechsten Durchlauf erneut versuchen
    }
  }

  if (dirty) {
    await saveCache(cache);
  }

  const activePlaces: Record<string, string> = {};
  for (const item of items) {
    const place = cache[item.id];
    if (place !== undefined && place.length > 0) {
      activePlaces[item.id] = place;
    }
  }
  return activePlaces;
}

