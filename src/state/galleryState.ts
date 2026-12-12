import type { GalleryQuery } from '../types/project';

/**
 * Merkt sich den zuletzt gewaehlten Galerie-Filter, solange die App laeuft.
 * Der Hauptbildschirm wird beim Zurueckkehren neu aufgebaut und stellt den Filter daraus wieder her.
 */
let current: GalleryQuery = { filter: 'all', tag: null };

export function getGalleryQuery(): GalleryQuery {
  return current;
}

export function setGalleryQuery(query: GalleryQuery): void {
  current = query;
}
