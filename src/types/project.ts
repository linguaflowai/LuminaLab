export type MediaKind = 'image' | 'video';
export type MediaSource = 'local' | 'google_photos' | 'imported';

export interface Project {
  id: string;
  name: string;
  description: string;
  /** Unix-Zeit in Millisekunden */
  createdAt: number;
  updatedAt: number;
}

export interface ProjectSummary extends Project {
  mediaCount: number;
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
  position: number;
}

export interface NewMediaItem {
  kind: MediaKind;
  source: MediaSource;
  filename: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  fileUri: string;
}

export interface ProjectBundle {
  project: Project;
  mediaItems: MediaItem[];
}

export type ImportMode = 'replace' | 'copy';
