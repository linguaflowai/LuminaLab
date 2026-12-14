import * as VideoThumbnails from 'expo-video-thumbnails';

/** Zeitpunkt des Vorschaubildes in Millisekunden (nicht 0, weil das erste Bild oft schwarz ist). */
const THUMBNAIL_TIME_MS = 1000;
const THUMBNAIL_QUALITY = 0.6;
/** Hoechstens so viele Vorschaubilder gleichzeitig erzeugen, damit die Galerie fluessig bleibt. */
const MAX_PARALLEL = 2;

/** Ergebnisse fuer die Dauer einer App-Sitzung; null = Erzeugen ist fehlgeschlagen. */
const cache = new Map<string, string | null>();
const pending = new Map<string, Promise<string | null>>();
const waiting: Array<() => void> = [];
let active = 0;

function acquire(): Promise<void> {
  if (active < MAX_PARALLEL) {
    active += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    waiting.push(() => {
      active += 1;
      resolve();
    });
  });
}

function release(): void {
  active -= 1;
  const next = waiting.shift();
  if (next !== undefined) {
    next();
  }
}

async function createThumbnail(uri: string): Promise<string | null> {
  for (const time of [THUMBNAIL_TIME_MS, 0]) {
    try {
      const result = await VideoThumbnails.getThumbnailAsync(uri, { time, quality: THUMBNAIL_QUALITY });
      return result.uri;
    } catch {
      // Bei sehr kurzen Videos kann der Zeitpunkt hinter dem Ende liegen: danach mit dem ersten Bild erneut versuchen
    }
  }
  return null;
}

/** Liefert ein bereits erzeugtes Vorschaubild, null bei Fehlschlag oder undefined, wenn es noch keines gibt. */
export function peekVideoThumbnail(uri: string): string | null | undefined {
  return cache.get(uri);
}

/** Erzeugt (oder liefert aus dem Zwischenspeicher) das Vorschaubild eines Videos; null, wenn es nicht moeglich ist. */
export function getVideoThumbnail(uri: string): Promise<string | null> {
  const cached = cache.get(uri);
  if (cached !== undefined) {
    return Promise.resolve(cached);
  }
  const running = pending.get(uri);
  if (running !== undefined) {
    return running;
  }
  const job = (async (): Promise<string | null> => {
    await acquire();
    try {
      const result = await createThumbnail(uri);
      cache.set(uri, result);
      return result;
    } finally {
      release();
      pending.delete(uri);
    }
  })();
  pending.set(uri, job);
  return job;
}
