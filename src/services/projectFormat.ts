import {
  COLOR_TAGS,
  type ColorTag,
  type MediaItem,
  type MediaKind,
  type MediaSource,
  type Project,
  type ProjectBundle,
} from '../types/project';

export const PROJECT_FORMAT = 'luminalab-project';
export const PROJECT_VERSION = 2;
export const PROJECT_JSON_MAX_LENGTH = 5_000_000;
export const MAX_MEDIA_ITEMS = 500;
const NAME_MAX = 120;
const DESCRIPTION_MAX = 2000;
const FILENAME_MAX = 255;
const MIME_MAX = 100;
const EDIT_STATE_MAX = 200_000;
const KEYWORD_MAX = 40;
const KEYWORDS_PER_ITEM_MAX = 50;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export type ProjectImportErrorCode =
  | 'invalid_json'
  | 'invalid_format'
  | 'unsupported_version'
  | 'invalid_project'
  | 'invalid_media'
  | 'too_many_items'
  | 'too_large';

export class ProjectImportError extends Error {
  readonly code: ProjectImportErrorCode;

  constructor(code: ProjectImportErrorCode) {
    super(`Project import failed: ${code}`);
    this.name = 'ProjectImportError';
    this.code = code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown, min: number, max: number): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length >= min && trimmed.length <= max ? trimmed : null;
}

function timestamp(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 4_102_444_800_000
    ? Math.round(value)
    : null;
}

function dimension(value: unknown): number | null | undefined {
  if (value === null || value === undefined) {
    return null;
  }
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 100_000 ? value : undefined;
}

/**
 * Serialisiert ein Projekt fuer den Austausch. Enthaelt bewusst weder lokale Dateipfade
 * noch Schluessel, Tokens oder Google-Download-Adressen.
 */
export function serializeBundle(bundle: ProjectBundle, now: number = Date.now()): string {
  const { project, mediaItems } = bundle;
  return JSON.stringify(
    {
      format: PROJECT_FORMAT,
      version: PROJECT_VERSION,
      app: 'LuminaLab',
      exportedAt: now,
      project: {
        id: project.id,
        name: project.name,
        description: project.description,
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
      },
      mediaItems: mediaItems.map((item) => ({
        id: item.id,
        kind: item.kind,
        source: item.source,
        filename: item.filename,
        mimeType: item.mimeType,
        width: item.width,
        height: item.height,
        editState: item.editState,
        createdAt: item.createdAt,
        takenAt: item.takenAt,
        position: item.position,
        rating: item.rating,
        hidden: item.hidden,
        description: item.description,
        colorTags: item.colorTags,
        keywords: item.keywords,
      })),
    },
    null,
    2,
  );
}

/** Liest und prueft einen Projekt-Export streng. Unbekannte Felder werden verworfen. */
export function parseProjectJson(raw: string): ProjectBundle {
  if (raw.length > PROJECT_JSON_MAX_LENGTH) {
    throw new ProjectImportError('too_large');
  }
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new ProjectImportError('invalid_json');
  }
  if (!isRecord(data) || data.format !== PROJECT_FORMAT) {
    throw new ProjectImportError('invalid_format');
  }
  if (data.version !== 1 && data.version !== PROJECT_VERSION) {
    throw new ProjectImportError('unsupported_version');
  }

  const rawProject = data.project;
  if (!isRecord(rawProject)) {
    throw new ProjectImportError('invalid_project');
  }
  const id = typeof rawProject.id === 'string' && ID_PATTERN.test(rawProject.id) ? rawProject.id : null;
  const name = str(rawProject.name, 1, NAME_MAX);
  const description =
    rawProject.description === undefined || rawProject.description === ''
      ? ''
      : str(rawProject.description, 0, DESCRIPTION_MAX);
  const createdAt = timestamp(rawProject.createdAt);
  const updatedAt = timestamp(rawProject.updatedAt);
  if (id === null || name === null || description === null || createdAt === null || updatedAt === null) {
    throw new ProjectImportError('invalid_project');
  }
  const project: Project = { id, name, description, createdAt, updatedAt };

  const rawItems = data.mediaItems;
  if (!Array.isArray(rawItems)) {
    throw new ProjectImportError('invalid_media');
  }
  if (rawItems.length > MAX_MEDIA_ITEMS) {
    throw new ProjectImportError('too_many_items');
  }

  const seen = new Set<string>();
  const mediaItems: MediaItem[] = rawItems.map((entry, index) => {
    if (!isRecord(entry)) {
      throw new ProjectImportError('invalid_media');
    }
    const itemId = typeof entry.id === 'string' && ID_PATTERN.test(entry.id) ? entry.id : null;
    const kind: MediaKind | null = entry.kind === 'image' || entry.kind === 'video' ? entry.kind : null;
    const source: MediaSource | null =
      entry.source === 'local' || entry.source === 'google_photos' || entry.source === 'imported'
        ? entry.source
        : null;
    const filename = str(entry.filename, 1, FILENAME_MAX);
    const mimeType = str(entry.mimeType, 1, MIME_MAX);
    const width = dimension(entry.width);
    const height = dimension(entry.height);
    const itemCreated = timestamp(entry.createdAt);
    const itemTaken = entry.takenAt === undefined || entry.takenAt === null ? null : timestamp(entry.takenAt);
    const editState =
      entry.editState === null || entry.editState === undefined
        ? null
        : typeof entry.editState === 'string' && entry.editState.length <= EDIT_STATE_MAX
          ? entry.editState
          : undefined;
    if (
      itemId === null ||
      seen.has(itemId) ||
      kind === null ||
      source === null ||
      filename === null ||
      mimeType === null ||
      width === undefined ||
      height === undefined ||
      itemCreated === null ||
      (entry.takenAt !== undefined && entry.takenAt !== null && itemTaken === null) ||
      editState === undefined
    ) {
      throw new ProjectImportError('invalid_media');
    }
    const rating = entry.rating === undefined ? 0 : entry.rating;
    const ratingOk = typeof rating === 'number' && Number.isInteger(rating) && rating >= 0 && rating <= 5;
    const hidden = entry.hidden === undefined ? false : entry.hidden;
    const descriptionRaw = entry.description === undefined || entry.description === null ? null : str(entry.description, 0, DESCRIPTION_MAX);
    const colorList = entry.colorTags === undefined ? [] : entry.colorTags;
    const keywordList = entry.keywords === undefined ? [] : entry.keywords;
    if (
      !ratingOk ||
      typeof hidden !== 'boolean' ||
      (entry.description !== undefined && entry.description !== null && descriptionRaw === null) ||
      !Array.isArray(colorList) ||
      !Array.isArray(keywordList) ||
      keywordList.length > KEYWORDS_PER_ITEM_MAX
    ) {
      throw new ProjectImportError('invalid_media');
    }
    const colorTags: ColorTag[] = [];
    for (const c of colorList) {
      if (typeof c !== 'string' || !(COLOR_TAGS as readonly string[]).includes(c)) {
        throw new ProjectImportError('invalid_media');
      }
      if (!colorTags.includes(c as ColorTag)) {
        colorTags.push(c as ColorTag);
      }
    }
    const keywords: string[] = [];
    for (const k of keywordList) {
      const word = str(k, 1, KEYWORD_MAX);
      if (word === null) {
        throw new ProjectImportError('invalid_media');
      }
      const normalized = word.toLocaleLowerCase();
      if (!keywords.includes(normalized)) {
        keywords.push(normalized);
      }
    }
    seen.add(itemId);
    return {
      id: itemId,
      projectId: id,
      kind,
      // Importierte Medien haben auf diesem Geraet keine Datei
      source,
      filename,
      mimeType,
      width,
      height,
      fileUri: null,
      editState,
      createdAt: itemCreated,
      takenAt: itemTaken,
      position: typeof entry.position === 'number' && Number.isInteger(entry.position) ? entry.position : index,
      rating,
      hidden,
      description: descriptionRaw,
      colorTags,
      keywords,
    };
  });

  return { project, mediaItems };
}
