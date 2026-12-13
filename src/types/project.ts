export type MediaKind = 'image' | 'video';
export type MediaSource = 'local' | 'google_photos' | 'imported';

export const COLOR_TAGS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'] as const;
export type ColorTag = (typeof COLOR_TAGS)[number];
export type TagKind = 'color' | 'keyword';

/** ID des Standardprojekts, in dem alle Medien der Galerie liegen. */
export const LIBRARY_ID = 'library';

export interface Project {
  id: string;
  name: string;
  description: string;
  /** Unix-Zeit in Millisekunden */
  createdAt: number;
  updatedAt: number;
}

export interface MediaItem {
  id: string;
  projectId: string;
  kind: MediaKind;
  source: MediaSource;
  filename: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  /** Lokaler Dateipfad; null, wenn die Datei auf diesem Geraet fehlt (z. B. nach einem Import). */
  fileUri: string | null;
  /** Bearbeitungszustand des Medien-Editors (JSON-Text), null = unbearbeitet. */
  editState: string | null;
  createdAt: number;
  /** Aufnahmezeitpunkt (Exif bzw. Video-Header), null = unbekannt */
  takenAt: number | null;
  position: number;
  /** Sternebewertung 0 (keine) bis 5 */
  rating: number;
  hidden: boolean;
  description: string | null;
  colorTags: ColorTag[];
  keywords: string[];
}

export interface NewMediaItem {
  kind: MediaKind;
  source: MediaSource;
  filename: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  fileUri: string;
  takenAt: number | null;
}

export interface ProjectBundle {
  project: Project;
  mediaItems: MediaItem[];
}

/** merge = Aenderungen in die vorhandene Mediathek einarbeiten, copy = als eigenes Projekt importieren */
export type ImportMode = 'merge' | 'copy';

export type GalleryFilter = 'all' | 'photos' | 'videos' | 'favorites' | 'tag' | 'hidden';

export interface TagSelection {
  kind: TagKind;
  value: string;
}

export interface GalleryQuery {
  filter: GalleryFilter;
  tag: TagSelection | null;
}

export interface TagCount {
  kind: TagKind;
  tag: string;
  count: number;
}
