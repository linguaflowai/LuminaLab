export type AspectId = 'original' | '1_1' | '4_3' | '3_4' | '16_9' | '9_16';
export const ASPECT_IDS: readonly AspectId[] = ['original', '1_1', '4_3', '3_4', '16_9', '9_16'];
export type Rotation = 0 | 90 | 180 | 270;

export interface ImageEditState {
  v: 1;
  /** -1 bis 1 */
  brightness: number;
  /** -1 bis 1 */
  contrast: number;
  /** -1 bis 1 (-1 = Graustufen) */
  saturation: number;
  rotation: Rotation;
  aspect: AspectId;
}

export interface VideoEditState {
  v: 1;
  trimStartMs: number;
  /** null = bis zum Ende */
  trimEndMs: number | null;
}

export const DEFAULT_IMAGE_EDIT: ImageEditState = {
  v: 1,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  rotation: 0,
  aspect: 'original',
};

export const DEFAULT_VIDEO_EDIT: VideoEditState = { v: 1, trimStartMs: 0, trimEndMs: null };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function num(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

export function parseImageEdit(raw: string | null): ImageEditState {
  if (raw === null) {
    return { ...DEFAULT_IMAGE_EDIT };
  }
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data)) {
      return { ...DEFAULT_IMAGE_EDIT };
    }
    const rotation = data.rotation === 90 || data.rotation === 180 || data.rotation === 270 ? data.rotation : 0;
    const aspect = ASPECT_IDS.find((id) => id === data.aspect) ?? 'original';
    return {
      v: 1,
      brightness: num(data.brightness, -1, 1, 0),
      contrast: num(data.contrast, -1, 1, 0),
      saturation: num(data.saturation, -1, 1, 0),
      rotation,
      aspect,
    };
  } catch {
    return { ...DEFAULT_IMAGE_EDIT };
  }
}

export function parseVideoEdit(raw: string | null): VideoEditState {
  if (raw === null) {
    return { ...DEFAULT_VIDEO_EDIT };
  }
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data)) {
      return { ...DEFAULT_VIDEO_EDIT };
    }
    const start = num(data.trimStartMs, 0, 86_400_000, 0);
    const end = data.trimEndMs === null ? null : num(data.trimEndMs, 0, 86_400_000, 0);
    return { v: 1, trimStartMs: start, trimEndMs: end !== null && end > start ? end : null };
  } catch {
    return { ...DEFAULT_VIDEO_EDIT };
  }
}

export function isDefaultImageEdit(edit: ImageEditState): boolean {
  return (
    edit.brightness === 0 &&
    edit.contrast === 0 &&
    edit.saturation === 0 &&
    edit.rotation === 0 &&
    edit.aspect === 'original'
  );
}

/**
 * 4x5-Farbmatrix (Zeilenweise, Offsets im Bereich 0..1): zuerst Saettigung, dann Kontrast und Helligkeit.
 */
export function buildColorMatrix(brightness: number, contrast: number, saturation: number): number[] {
  const s = 1 + saturation;
  const f = 1 + contrast;
  const offset = (1 - f) / 2 + brightness * 0.5;
  const lr = 0.2126;
  const lg = 0.7152;
  const lb = 0.0722;
  const row = (r: number, g: number, b: number): number[] => [r * f, g * f, b * f, 0, offset];
  return [
    ...row((1 - s) * lr + s, (1 - s) * lg, (1 - s) * lb),
    ...row((1 - s) * lr, (1 - s) * lg + s, (1 - s) * lb),
    ...row((1 - s) * lr, (1 - s) * lg, (1 - s) * lb + s),
    0, 0, 0, 1, 0,
  ];
}

const ASPECT_RATIO: Readonly<Record<AspectId, number | null>> = {
  original: null,
  '1_1': 1,
  '4_3': 4 / 3,
  '3_4': 3 / 4,
  '16_9': 16 / 9,
  '9_16': 9 / 16,
};

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Mittiger Zuschnitt im Quellbild; das Seitenverhaeltnis bezieht sich auf das gedrehte Ergebnis. */
export function cropRect(srcW: number, srcH: number, edit: ImageEditState): Rect {
  const ratio = ASPECT_RATIO[edit.aspect];
  if (ratio === null) {
    return { x: 0, y: 0, w: srcW, h: srcH };
  }
  const sideways = edit.rotation === 90 || edit.rotation === 270;
  const target = sideways ? 1 / ratio : ratio;
  let w = srcW;
  let h = w / target;
  if (h > srcH) {
    h = srcH;
    w = h * target;
  }
  return { x: (srcW - w) / 2, y: (srcH - h) / 2, w, h };
}

export interface Layout {
  crop: Rect;
  /** Groesse des gedrehten Zuschnitts */
  rotatedW: number;
  rotatedH: number;
  /** Faktor, um den gedrehten Zuschnitt in die Zielflaeche zu bringen */
  scale: number;
}

export function layoutFor(srcW: number, srcH: number, edit: ImageEditState, boxW: number, boxH: number): Layout {
  const crop = cropRect(srcW, srcH, edit);
  const sideways = edit.rotation === 90 || edit.rotation === 270;
  const rotatedW = sideways ? crop.h : crop.w;
  const rotatedH = sideways ? crop.w : crop.h;
  const scale = Math.min(boxW / rotatedW, boxH / rotatedH);
  return { crop, rotatedW, rotatedH, scale };
}

/** Ausgabegroesse fuer den Export; die lange Kante wird auf maxEdge begrenzt. */
export function outputSize(srcW: number, srcH: number, edit: ImageEditState, maxEdge: number): {
  width: number;
  height: number;
  scale: number;
  crop: Rect;
} {
  const { crop, rotatedW, rotatedH } = layoutFor(srcW, srcH, edit, 1, 1);
  const k = Math.min(1, maxEdge / Math.max(rotatedW, rotatedH));
  return { width: Math.max(1, Math.round(rotatedW * k)), height: Math.max(1, Math.round(rotatedH * k)), scale: k, crop };
}
