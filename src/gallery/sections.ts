import type { MediaItem } from '../types/project';

export type GalleryRow =
  | { kind: 'header'; key: string; title: string }
  | { kind: 'row'; key: string; items: MediaItem[] };

interface Labels {
  today: string;
  yesterday: string;
}

/** Zeitpunkt, nach dem sortiert und gruppiert wird: Aufnahmedatum, sonst Importdatum. */
export function mediaDate(item: MediaItem): number {
  return item.takenAt ?? item.createdAt;
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

function dayTitle(date: Date, now: Date, labels: Labels, locale: string): string {
  const today = dayKey(now);
  const yesterdayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const key = dayKey(date);
  if (key === today) {
    return labels.today;
  }
  if (key === dayKey(yesterdayDate)) {
    return labels.yesterday;
  }
  try {
    const sameYear = date.getFullYear() === now.getFullYear();
    return new Intl.DateTimeFormat(
      locale,
      sameYear ? { weekday: 'short', day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' },
    ).format(date);
  } catch {
    return date.toDateString();
  }
}

/**
 * Teilt die (bereits nach Datum absteigend sortierten) Medien in Tagesabschnitte mit Ueberschrift
 * und in Zeilen mit je `columns` Kacheln auf.
 */
export function buildRows(
  items: readonly MediaItem[],
  columns: number,
  labels: Labels,
  locale: string,
  now: Date = new Date(),
): GalleryRow[] {
  const rows: GalleryRow[] = [];
  let currentKey: string | null = null;
  let pending: MediaItem[] = [];

  const flush = (): void => {
    for (let index = 0; index < pending.length; index += columns) {
      const chunk = pending.slice(index, index + columns);
      const first = chunk[0];
      if (first !== undefined) {
        rows.push({ kind: 'row', key: `row:${first.id}`, items: chunk });
      }
    }
    pending = [];
  };

  for (const item of items) {
    const date = new Date(mediaDate(item));
    const key = dayKey(date);
    if (key !== currentKey) {
      flush();
      currentKey = key;
      rows.push({ kind: 'header', key: `header:${key}:${item.id}`, title: dayTitle(date, now, labels, locale) });
    }
    pending.push(item);
  }
  flush();
  return rows;
}
