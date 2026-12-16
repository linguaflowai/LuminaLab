import AsyncStorage from '@react-native-async-storage/async-storage';

import { reverseGeocode } from '../../modules/luminalab-video';
import type { MediaItem } from '../types/project';
import { readMediaMetadata } from './mediaMetadata';

const STORAGE_KEY = 'luminalab:media-locations:v1';

export interface ResolvedLocation {
  place: string;
  latitude: number;
  longitude: number;
}

type LocationCacheEntry = ResolvedLocation | null;
type LocationCache = Record<string, LocationCacheEntry>;

let memoryCache: LocationCache | null = null;

async function loadCache(): Promise<LocationCache> {
  if (memoryCache !== null) {
    return memoryCache;
  }
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        memoryCache = parsed as LocationCache;
        return memoryCache;
      }
    }
  } catch {
    // Beschaedigten Cache ignorieren
  }
  memoryCache = {};
  return memoryCache;
}

async function saveCache(cache: LocationCache): Promise<void> {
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
 * Ermittelt fuer alle Medien mit GPS-Daten Ortsname und Koordinaten und speichert
 * das Ergebnis dauerhaft im lokalen Cache.
 */
export async function resolveLocationsForItems(
  items: readonly MediaItem[],
): Promise<Readonly<Record<string, ResolvedLocation>>> {
  const cache = await loadCache();
  let dirty = false;

  for (const item of items) {
    if (cache[item.id] !== undefined) {
      continue;
    }
    if (item.fileUri === null) {
      cache[item.id] = null;
      dirty = true;
      continue;
    }
    try {
      const meta = await readMediaMetadata(item.fileUri, item.kind);
      if (meta.latitude !== null && meta.longitude !== null) {
        const name = await reverseGeocode(meta.latitude, meta.longitude);
        const place =
          name !== null && name.trim().length > 0 ? name.trim() : formatFallbackCoords(meta.latitude, meta.longitude);
        cache[item.id] = {
          place,
          latitude: meta.latitude,
          longitude: meta.longitude,
        };
        dirty = true;
      } else {
        cache[item.id] = null;
        dirty = true;
      }
    } catch {
      // Beim naechsten Durchlauf erneut versuchen
    }
  }

  if (dirty) {
    await saveCache(cache);
  }

  const active: Record<string, ResolvedLocation> = {};
  for (const item of items) {
    const entry = cache[item.id];
    if (entry !== undefined && entry !== null) {
      active[item.id] = entry;
    }
  }
  return active;
}

/**
 * Ermittelt fuer alle Medien mit GPS-Daten den Ortsnamen (z. B. Stadt) und speichert
 * das Ergebnis dauerhaft im lokalen Cache. Gibt eine Map von mediaId -> Ortsname zurueck.
 */
export async function resolvePlacesForItems(items: readonly MediaItem[]): Promise<Readonly<Record<string, string>>> {
  const locations = await resolveLocationsForItems(items);
  const activePlaces: Record<string, string> = {};
  for (const [id, entry] of Object.entries(locations)) {
    if (entry.place.length > 0) {
      activePlaces[id] = entry.place;
    }
  }
  return activePlaces;
}
