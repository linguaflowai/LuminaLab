import type { GalleryQuery } from '../types/project';

export type GalleryViewMode = 'grid' | 'list' | 'cards';

let currentQuery: GalleryQuery = { filter: 'all', tag: null };
let currentViewMode: GalleryViewMode = 'grid';

export function getGalleryQuery(): GalleryQuery {
  return currentQuery;
}

export function setGalleryQuery(next: GalleryQuery): void {
  currentQuery = next;
}

export function getGalleryViewMode(): GalleryViewMode {
  return currentViewMode;
}

export function setGalleryViewMode(next: GalleryViewMode): void {
  currentViewMode = next;
}
