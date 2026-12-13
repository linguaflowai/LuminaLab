import * as Crypto from 'expo-crypto';

import { deleteMediaFile, deleteProjectMedia } from '../services/mediaStorage';
import {
  COLOR_TAGS,
  LIBRARY_ID,
  type ColorTag,
  type GalleryQuery,
  type ImportMode,
  type MediaItem,
  type MediaKind,
  type MediaSource,
  type NewMediaItem,
  type Project,
  type ProjectBundle,
  type TagCount,
  type TagKind,
} from '../types/project';
import { getDatabase } from './database';

interface ProjectRow {
  id: string;
  name: string;
  description: string;
  created_at: number;
  updated_at: number;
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
  rating: number;
  hidden: number;
  description: string | null;
  taken_at: number | null;
}

interface TagRow {
  media_id: string;
  kind: TagKind;
  tag: string;
}

const MEDIA_COLUMNS =
  'id, project_id, kind, source, filename, mime_type, width, height, file_uri, edit_state, created_at, position, rating, hidden, description, taken_at';

function toProject(row: ProjectRow): Project {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toMedia(row: MediaRow, tags: TagRow[]): MediaItem {
  const colorTags = tags
    .filter((t) => t.kind === 'color' && (COLOR_TAGS as readonly string[]).includes(t.tag))
    .map((t) => t.tag as ColorTag);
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
    takenAt: row.taken_at,
    position: row.position,
    rating: row.rating,
    hidden: row.hidden === 1,
    description: row.description,
    colorTags,
    keywords: tags.filter((t) => t.kind === 'keyword').map((t) => t.tag),
  };
}

async function ensureLibrary(): Promise<void> {
  const db = await getDatabase();
  const now = Date.now();
  await db.runAsync(
    'INSERT OR IGNORE INTO projects (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    [LIBRARY_ID, 'Mediathek', '', now, now],
  );
}

async function loadTags(ids: string[]): Promise<Map<string, TagRow[]>> {
  const db = await getDatabase();
  const map = new Map<string, TagRow[]>();
  if (ids.length === 0) {
    return map;
  }
  const rows = await db.getAllAsync<TagRow>('SELECT media_id, kind, tag FROM media_tags');
  const wanted = new Set(ids);
  for (const row of rows) {
    if (wanted.has(row.media_id)) {
      const list = map.get(row.media_id) ?? [];
      list.push(row);
      map.set(row.media_id, list);
    }
  }
  return map;
}

/** Medien der Galerie gemaess Filter (neueste Aufnahme zuerst). */
export async function queryMedia(query: GalleryQuery): Promise<MediaItem[]> {
  await ensureLibrary();
  const db = await getDatabase();
  const where: string[] = [];
  const params: (string | number)[] = [];

  where.push('hidden = ?');
  params.push(query.filter === 'hidden' ? 1 : 0);
  if (query.filter === 'photos') {
    where.push("kind = 'image'");
  } else if (query.filter === 'videos') {
    where.push("kind = 'video'");
  } else if (query.filter === 'favorites') {
    where.push('rating >= 1');
  } else if (query.filter === 'tag' && query.tag !== null) {
    where.push('id IN (SELECT media_id FROM media_tags WHERE kind = ? AND tag = ?)');
    params.push(query.tag.kind, query.tag.value);
  }

  const rows = await db.getAllAsync<MediaRow>(
    `SELECT ${MEDIA_COLUMNS} FROM media_items WHERE ${where.join(' AND ')} ORDER BY COALESCE(taken_at, created_at) DESC, position DESC`,
    params,
  );
  const tags = await loadTags(rows.map((r) => r.id));
  return rows.map((row) => toMedia(row, tags.get(row.id) ?? []));
}

export async function getMedia(id: string): Promise<MediaItem | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<MediaRow>(`SELECT ${MEDIA_COLUMNS} FROM media_items WHERE id = ?`, [id]);
  if (row === null) {
    return null;
  }
  const tags = await loadTags([id]);
  return toMedia(row, tags.get(id) ?? []);
}

export async function listTags(): Promise<TagCount[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ kind: TagKind; tag: string; c: number }>(
    'SELECT kind, tag, COUNT(*) AS c FROM media_tags GROUP BY kind, tag ORDER BY c DESC, tag ASC',
  );
  return rows.map((r) => ({ kind: r.kind, tag: r.tag, count: r.c }));
}

export async function addMediaItems(projectId: string, items: NewMediaItem[]): Promise<MediaItem[]> {
  if (items.length === 0) {
    return [];
  }
  await ensureLibrary();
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
      const id = Crypto.randomUUID();
      await db.runAsync(
        `INSERT INTO media_items
         (id, project_id, kind, source, filename, mime_type, width, height, file_uri, edit_state, created_at, position, rating, hidden, description, taken_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, 0, 0, NULL, ?)`,
        [id, projectId, item.kind, item.source, item.filename, item.mimeType, item.width, item.height, item.fileUri, now, position, item.takenAt],
      );
      created.push({
        id,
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
        takenAt: item.takenAt,
        position,
        rating: 0,
        hidden: false,
        description: null,
        colorTags: [],
        keywords: [],
      });
      position += 1;
    }
    await db.runAsync('UPDATE projects SET updated_at = ? WHERE id = ?', [now, projectId]);
  });
  return created;
}

export async function setRating(id: string, rating: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('UPDATE media_items SET rating = ? WHERE id = ?', [Math.max(0, Math.min(5, Math.round(rating))), id]);
}

export async function setHidden(id: string, hidden: boolean): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('UPDATE media_items SET hidden = ? WHERE id = ?', [hidden ? 1 : 0, id]);
}

export async function setTakenAt(id: string, takenAt: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('UPDATE media_items SET taken_at = ? WHERE id = ?', [takenAt, id]);
}

export interface MediaMissingTakenAt {
  id: string;
  kind: MediaKind;
  fileUri: string;
  createdAt: number;
}

/** Medien mit lokaler Datei, fuer die noch kein Aufnahmedatum ermittelt wurde. */
export async function listMediaMissingTakenAt(): Promise<MediaMissingTakenAt[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ id: string; kind: MediaKind; file_uri: string; created_at: number }>(
    'SELECT id, kind, file_uri, created_at FROM media_items WHERE taken_at IS NULL AND file_uri IS NOT NULL',
  );
  return rows.map((row) => ({ id: row.id, kind: row.kind, fileUri: row.file_uri, createdAt: row.created_at }));
}

export async function setDescription(id: string, description: string | null): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('UPDATE media_items SET description = ? WHERE id = ?', [description, id]);
}

export async function saveEditState(id: string, editState: string | null): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('UPDATE media_items SET edit_state = ? WHERE id = ?', [editState, id]);
}

export function normalizeKeyword(value: string): string {
  return value.trim().toLocaleLowerCase().replace(/\s+/g, ' ').slice(0, 40);
}

export async function addTag(id: string, kind: TagKind, tag: string): Promise<void> {
  const value = kind === 'keyword' ? normalizeKeyword(tag) : tag;
  if (value.length === 0) {
    return;
  }
  const db = await getDatabase();
  await db.runAsync('INSERT OR IGNORE INTO media_tags (media_id, kind, tag) VALUES (?, ?, ?)', [id, kind, value]);
}

export async function removeTag(id: string, kind: TagKind, tag: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM media_tags WHERE media_id = ? AND kind = ? AND tag = ?', [id, kind, tag]);
}

/** Loescht Eintrag und lokale Datei. */
export async function deleteMediaItem(id: string): Promise<void> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ file_uri: string | null }>('SELECT file_uri FROM media_items WHERE id = ?', [id]);
  await db.runAsync('DELETE FROM media_items WHERE id = ?', [id]);
  if (row?.file_uri) {
    try {
      deleteMediaFile(row.file_uri);
    } catch {
      // Eintrag ist bereits geloescht; eine verwaiste Datei ist unkritisch
    }
  }
}

async function getProject(id: string): Promise<Project | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<ProjectRow>('SELECT * FROM projects WHERE id = ?', [id]);
  return row === null ? null : toProject(row);
}

export async function projectExists(id: string): Promise<boolean> {
  if (id === LIBRARY_ID) {
    return true;
  }
  return (await getProject(id)) !== null;
}

/** Alle Medien der Mediathek (auch ausgeblendete) als Austauschpaket. */
export async function getLibraryBundle(): Promise<ProjectBundle> {
  await ensureLibrary();
  const db = await getDatabase();
  const project = await getProject(LIBRARY_ID);
  const rows = await db.getAllAsync<MediaRow>(
    `SELECT ${MEDIA_COLUMNS} FROM media_items WHERE project_id = ? ORDER BY position ASC, created_at ASC`,
    [LIBRARY_ID],
  );
  const tags = await loadTags(rows.map((r) => r.id));
  return {
    project: project ?? { id: LIBRARY_ID, name: 'Mediathek', description: '', createdAt: Date.now(), updatedAt: Date.now() },
    mediaItems: rows.map((row) => toMedia(row, tags.get(row.id) ?? [])),
  };
}

async function writeTags(
  db: Awaited<ReturnType<typeof getDatabase>>,
  mediaId: string,
  item: Pick<MediaItem, 'colorTags' | 'keywords'>,
): Promise<void> {
  await db.runAsync('DELETE FROM media_tags WHERE media_id = ?', [mediaId]);
  for (const tag of item.colorTags) {
    await db.runAsync('INSERT OR IGNORE INTO media_tags (media_id, kind, tag) VALUES (?, ?, ?)', [mediaId, 'color', tag]);
  }
  for (const tag of item.keywords) {
    await db.runAsync('INSERT OR IGNORE INTO media_tags (media_id, kind, tag) VALUES (?, ?, ?)', [mediaId, 'keyword', tag]);
  }
}

/**
 * Fuegt ein importiertes Projekt ein.
 * - 'merge': gleiche IDs; bekannte Medien erhalten die neuen Metadaten (lokale Dateien bleiben),
 *   unbekannte werden ohne Datei angelegt. Es wird nichts geloescht.
 * - 'copy': neue IDs, es entsteht ein zusaetzliches Projekt.
 */
export async function insertProjectBundle(bundle: ProjectBundle, mode: ImportMode): Promise<string> {
  await ensureLibrary();
  const db = await getDatabase();
  const projectId = mode === 'copy' ? Crypto.randomUUID() : bundle.project.id;
  const now = Date.now();

  await db.withTransactionAsync(async () => {
    const exists = (await getProject(projectId)) !== null;
    if (!exists) {
      await db.runAsync(
        'INSERT INTO projects (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        [
          projectId,
          mode === 'copy' ? `${bundle.project.name} (Import)`.slice(0, 120) : bundle.project.name,
          bundle.project.description,
          bundle.project.createdAt,
          now,
        ],
      );
    } else {
      await db.runAsync('UPDATE projects SET updated_at = ? WHERE id = ?', [now, projectId]);
    }

    for (const item of bundle.mediaItems) {
      const mediaId = mode === 'copy' ? Crypto.randomUUID() : item.id;
      const known = await db.getFirstAsync<{ id: string; project_id: string }>(
        'SELECT id, project_id FROM media_items WHERE id = ?',
        [mediaId],
      );
      if (known !== null && known.project_id === projectId) {
        await db.runAsync(
          'UPDATE media_items SET rating = ?, hidden = ?, description = ?, edit_state = ?, taken_at = COALESCE(taken_at, ?) WHERE id = ?',
          [item.rating, item.hidden ? 1 : 0, item.description, item.editState, item.takenAt, mediaId],
        );
      } else if (known === null) {
        await db.runAsync(
          `INSERT INTO media_items
           (id, project_id, kind, source, filename, mime_type, width, height, file_uri, edit_state, created_at, position, rating, hidden, description, taken_at)
           VALUES (?, ?, ?, 'imported', ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`,
          [
            mediaId,
            projectId,
            item.kind,
            item.filename,
            item.mimeType,
            item.width,
            item.height,
            item.editState,
            item.createdAt,
            item.position,
            item.rating,
            item.hidden ? 1 : 0,
            item.description,
            item.takenAt,
          ],
        );
      } else {
        continue;
      }
      await writeTags(db, mediaId, item);
    }
  });
  return projectId;
}

/** Loescht ein ganzes Projekt samt Medien und Dateien (nicht die Mediathek). */
export async function deleteProject(id: string): Promise<void> {
  if (id === LIBRARY_ID) {
    return;
  }
  const db = await getDatabase();
  await db.runAsync('DELETE FROM projects WHERE id = ?', [id]);
  deleteProjectMedia(id);
}
