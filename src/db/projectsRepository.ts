import * as Crypto from 'expo-crypto';

import { deleteProjectMedia } from '../services/mediaStorage';
import type {
  ImportMode,
  MediaItem,
  MediaKind,
  MediaSource,
  NewMediaItem,
  Project,
  ProjectBundle,
  ProjectSummary,
} from '../types/project';
import { getDatabase } from './database';

interface ProjectRow {
  id: string;
  name: string;
  description: string;
  created_at: number;
  updated_at: number;
}

interface ProjectSummaryRow extends ProjectRow {
  media_count: number;
}

interface MediaRow {
  id: string;
  project_id: string;
  kind: MediaKind;
  source: MediaSource;
  filename: string;
  mime_type: string;
  width: number | null;
  height: number | null;
  file_uri: string | null;
  edit_state: string | null;
  created_at: number;
  position: number;
}

function toProject(row: ProjectRow): Project {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toMedia(row: MediaRow): MediaItem {
  return {
    id: row.id,
    projectId: row.project_id,
    kind: row.kind,
    source: row.source,
    filename: row.filename,
    mimeType: row.mime_type,
    width: row.width,
    height: row.height,
    fileUri: row.file_uri,
    editState: row.edit_state,
    createdAt: row.created_at,
    position: row.position,
  };
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<ProjectSummaryRow>(
    `SELECT p.*, (SELECT COUNT(*) FROM media_items m WHERE m.project_id = p.id) AS media_count
     FROM projects p ORDER BY p.updated_at DESC`,
  );
  return rows.map((row) => ({ ...toProject(row), mediaCount: row.media_count }));
}

export async function getProject(id: string): Promise<Project | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<ProjectRow>('SELECT * FROM projects WHERE id = ?', [id]);
  return row === null ? null : toProject(row);
}

export async function projectExists(id: string): Promise<boolean> {
  return (await getProject(id)) !== null;
}

export async function createProject(name: string, description = ''): Promise<Project> {
  const db = await getDatabase();
  const now = Date.now();
  const project: Project = {
    id: Crypto.randomUUID(),
    name: name.trim().slice(0, 120),
    description: description.trim().slice(0, 2000),
    createdAt: now,
    updatedAt: now,
  };
  await db.runAsync(
    'INSERT INTO projects (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    [project.id, project.name, project.description, project.createdAt, project.updatedAt],
  );
  return project;
}

export async function updateProject(id: string, name: string, description: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('UPDATE projects SET name = ?, description = ?, updated_at = ? WHERE id = ?', [
    name.trim().slice(0, 120),
    description.trim().slice(0, 2000),
    Date.now(),
    id,
  ]);
}

/** Loescht Projekt, Medien-Eintraege (Kaskade) und heruntergeladene Dateien. */
export async function deleteProject(id: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM projects WHERE id = ?', [id]);
  deleteProjectMedia(id);
}

export async function listMediaItems(projectId: string): Promise<MediaItem[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<MediaRow>(
    'SELECT * FROM media_items WHERE project_id = ? ORDER BY position ASC, created_at ASC',
    [projectId],
  );
  return rows.map(toMedia);
}

export async function addMediaItems(projectId: string, items: NewMediaItem[]): Promise<MediaItem[]> {
  if (items.length === 0) {
    return [];
  }
  const db = await getDatabase();
  const created: MediaItem[] = [];
  await db.withTransactionAsync(async () => {
    const last = await db.getFirstAsync<{ max_position: number | null }>(
      'SELECT MAX(position) AS max_position FROM media_items WHERE project_id = ?',
      [projectId],
    );
    let position = (last?.max_position ?? -1) + 1;
    const now = Date.now();
    for (const item of items) {
      const media: MediaItem = {
        id: Crypto.randomUUID(),
        projectId,
        kind: item.kind,
        source: item.source,
        filename: item.filename,
        mimeType: item.mimeType,
        width: item.width,
        height: item.height,
        fileUri: item.fileUri,
        editState: null,
        createdAt: now,
        position,
      };
      position += 1;
      await db.runAsync(
        `INSERT INTO media_items
         (id, project_id, kind, source, filename, mime_type, width, height, file_uri, edit_state, created_at, position)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          media.id,
          media.projectId,
          media.kind,
          media.source,
          media.filename,
          media.mimeType,
          media.width,
          media.height,
          media.fileUri,
          media.editState,
          media.createdAt,
          media.position,
        ],
      );
      created.push(media);
    }
    await db.runAsync('UPDATE projects SET updated_at = ? WHERE id = ?', [now, projectId]);
  });
  return created;
}

export async function deleteMediaItem(id: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM media_items WHERE id = ?', [id]);
}

export async function saveEditState(mediaId: string, editState: string | null): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('UPDATE media_items SET edit_state = ? WHERE id = ?', [editState, mediaId]);
}

export async function getProjectBundle(id: string): Promise<ProjectBundle | null> {
  const project = await getProject(id);
  if (project === null) {
    return null;
  }
  return { project, mediaItems: await listMediaItems(id) };
}

/**
 * Fuegt ein importiertes Projekt ein.
 * - 'replace': gleiche IDs; ein vorhandenes Projekt wird ersetzt, lokale Dateien gleicher Medien-IDs bleiben erhalten.
 * - 'copy': neue IDs, es entsteht ein zusaetzliches Projekt.
 * Gibt die ID des eingefuegten Projekts zurueck.
 */
export async function insertProjectBundle(bundle: ProjectBundle, mode: ImportMode): Promise<string> {
  const db = await getDatabase();
  const projectId = mode === 'copy' ? Crypto.randomUUID() : bundle.project.id;
  const now = Date.now();

  await db.withTransactionAsync(async () => {
    const keep = new Map<string, { fileUri: string | null; source: MediaSource }>();
    if (mode === 'replace') {
      const existing = await db.getAllAsync<MediaRow>('SELECT * FROM media_items WHERE project_id = ?', [projectId]);
      for (const row of existing) {
        keep.set(row.id, { fileUri: row.file_uri, source: row.source });
      }
      await db.runAsync('DELETE FROM projects WHERE id = ?', [projectId]);
    }

    const name = mode === 'copy' ? `${bundle.project.name} (Import)`.slice(0, 120) : bundle.project.name;
    await db.runAsync(
      'INSERT INTO projects (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      [projectId, name, bundle.project.description, bundle.project.createdAt, mode === 'copy' ? now : bundle.project.updatedAt],
    );

    for (const item of bundle.mediaItems) {
      const previous = mode === 'replace' ? keep.get(item.id) : undefined;
      await db.runAsync(
        `INSERT INTO media_items
         (id, project_id, kind, source, filename, mime_type, width, height, file_uri, edit_state, created_at, position)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          mode === 'copy' ? Crypto.randomUUID() : item.id,
          projectId,
          item.kind,
          previous?.fileUri ? previous.source : 'imported',
          item.filename,
          item.mimeType,
          item.width,
          item.height,
          previous?.fileUri ?? null,
          item.editState,
          item.createdAt,
          item.position,
        ],
      );
    }
  });
  return projectId;
}
