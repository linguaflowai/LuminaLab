import { FilterMode, MipmapMode, Skia, type SkImage, type SkPath } from '@shopify/react-native-skia';

import type { ArrowAnnotation, NormalizedPoint, PenStroke, Rect, RedactAnnotation } from './editState';

export function normalizedRect(start: NormalizedPoint, end: NormalizedPoint, srcW: number, srcH: number): Rect {
  const x1 = Math.min(start.x, end.x) * srcW;
  const y1 = Math.min(start.y, end.y) * srcH;
  const x2 = Math.max(start.x, end.x) * srcW;
  const y2 = Math.max(start.y, end.y) * srcH;
  return {
    x: x1,
    y: y1,
    w: Math.max(1, x2 - x1),
    h: Math.max(1, y2 - y1),
  };
}

export function buildPenPath(stroke: PenStroke, srcW: number, srcH: number): SkPath {
  const path = Skia.Path.Make();
  const first = stroke.points[0];
  if (first === undefined) {
    return path;
  }
  path.moveTo(first.x * srcW, first.y * srcH);
  if (stroke.points.length === 1) {
    path.lineTo(first.x * srcW + 0.5, first.y * srcH + 0.5);
    return path;
  }
  for (let i = 1; i < stroke.points.length; i += 1) {
    const pt = stroke.points[i];
    if (pt !== undefined) {
      path.lineTo(pt.x * srcW, pt.y * srcH);
    }
  }
  return path;
}

export function buildArrowPath(arrow: ArrowAnnotation, srcW: number, srcH: number): SkPath {
  const path = Skia.Path.Make();
  const x1 = arrow.start.x * srcW;
  const y1 = arrow.start.y * srcH;
  const x2 = arrow.end.x * srcW;
  const y2 = arrow.end.y * srcH;
  path.moveTo(x1, y1);
  path.lineTo(x2, y2);

  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 1) {
    return path;
  }
  const baseDim = Math.max(srcW, srcH);
  const headLen = Math.min(len * 0.45, Math.max(arrow.strokeWidth * baseDim * 3.4, baseDim * 0.025));
  const angle = Math.atan2(dy, dx);
  const spread = Math.PI / 6;

  path.moveTo(x2, y2);
  path.lineTo(x2 - headLen * Math.cos(angle - spread), y2 - headLen * Math.sin(angle - spread));
  path.moveTo(x2, y2);
  path.lineTo(x2 - headLen * Math.cos(angle + spread), y2 - headLen * Math.sin(angle + spread));
  return path;
}
/**
 * Erzeugt ein echtes Mosaik-Bild fuer einen verpixelten Bereich, indem der Bildausschnitt
 * auf eine winzige Flaeche heruntergerechnet wird. Beim Zeichnen mit FilterMode.Nearest
 * entstehen scharfe Pixelbloecke.
 */
export function buildPixelatedPatch(image: SkImage, redact: RedactAnnotation): SkImage | null {
  const srcW = image.width();
  const srcH = image.height();
  const rect = normalizedRect(redact.start, redact.end, srcW, srcH);
  if (rect.w < 2 || rect.h < 2) {
    return null;
  }
  const blockSize = Math.max(10, Math.round(Math.max(srcW, srcH) / 55));
  const gridW = Math.max(2, Math.min(64, Math.round(rect.w / blockSize)));
  const gridH = Math.max(2, Math.min(64, Math.round(rect.h / blockSize)));

  const tinySurface = Skia.Surface.MakeOffscreen(gridW, gridH);
  if (tinySurface === null) {
    return null;
  }
  const canvas = tinySurface.getCanvas();
  const paint = Skia.Paint();
  canvas.drawImageRectOptions(
    image,
    Skia.XYWHRect(rect.x, rect.y, rect.w, rect.h),
    Skia.XYWHRect(0, 0, gridW, gridH),
    FilterMode.Linear,
    MipmapMode.None,
    paint,
  );
  tinySurface.flush();
  return tinySurface.makeImageSnapshot();
}
