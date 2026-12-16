import type { GalleryQuery } from '../types/project';

export type GalleryViewMode = 'grid' | 'list' | 'cards';

let currentQuery: GalleryQuery = { filter: 'all', tag: null };
let currentViewMode: GalleryViewMode = 'grid';
let currentYear: number | null = null;
let currentPlace: string | null = null;
let currentSearch = '';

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

export function getGalleryYear(): number | null {
  return currentYear;
}

export function setGalleryYear(next: number | null): void {
  currentYear = next;
}

export function getGalleryPlace(): string | null {
  return currentPlace;
}

export function setGalleryPlace(next: string | null): void {
  currentPlace = next;
}

export function getGallerySearch(): string {
  return currentSearch;
}

export function setGallerySearch(next: string): void {
  currentSearch = next;
}
