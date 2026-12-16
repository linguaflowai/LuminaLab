import {
  ClipOp,
  FilterMode,
  ImageFormat,
  MipmapMode,
  PaintStyle,
  Skia,
  StrokeCap,
  StrokeJoin,
  type SkCanvas,
  type SkImage,
} from '@shopify/react-native-skia';

import {
  buildArrowPath,
  buildPenPath,
  buildPixelatedPatch,
  normalizedRect,
} from './annotationsRender';
import { buildColorMatrix, outputSize, type ImageAnnotation, type ImageEditState } from './editState';

/** Laengste Kante des exportierten Bildes in Pixeln (begrenzt den Speicherbedarf). */
export const EXPORT_MAX_EDGE = 4096;
/** JPEG-Qualitaet des Exports (0 bis 100). */
export const EXPORT_JPEG_QUALITY = 92;

export interface RenderedImage {
  bytes: Uint8Array;
  width: number;
  height: number;
}

function drawAnnotationOnCanvas(
  canvas: SkCanvas,
  image: SkImage,
  annotation: ImageAnnotation,
  srcW: number,
  srcH: number,
  baseDim: number,
): void {
  if (annotation.kind === 'pen' || annotation.kind === 'arrow') {
    const paint = Skia.Paint();
    paint.setStyle(PaintStyle.Stroke);
    paint.setColor(Skia.Color(annotation.color));
    paint.setStrokeWidth(Math.max(2, annotation.strokeWidth * baseDim));
    paint.setStrokeCap(StrokeCap.Round);
    paint.setStrokeJoin(StrokeJoin.Round);
    paint.setAntiAlias(true);
    const path = annotation.kind === 'pen' ? buildPenPath(annotation, srcW, srcH) : buildArrowPath(annotation, srcW, srcH);
    canvas.drawPath(path, paint);
    return;
  }
  if (annotation.kind === 'rect') {
    const rect = normalizedRect(annotation.start, annotation.end, srcW, srcH);
    const paint = Skia.Paint();
    paint.setStyle(PaintStyle.Stroke);
    paint.setColor(Skia.Color(annotation.color));
    paint.setStrokeWidth(Math.max(2, annotation.strokeWidth * baseDim));
    paint.setAntiAlias(true);
    canvas.drawRect(Skia.XYWHRect(rect.x, rect.y, rect.w, rect.h), paint);
    return;
  }
  const rect = normalizedRect(annotation.start, annotation.end, srcW, srcH);
  const dstRect = Skia.XYWHRect(rect.x, rect.y, rect.w, rect.h);
  if (annotation.style === 'pixelate') {
    const patch = buildPixelatedPatch(image, annotation);
    if (patch !== null) {
      const paint = Skia.Paint();
      canvas.drawImageRectOptions(
        patch,
        Skia.XYWHRect(0, 0, patch.width(), patch.height()),
        dstRect,
        FilterMode.Nearest,
        MipmapMode.None,
        paint,
      );
      return;
    }
  }
  const fillPaint = Skia.Paint();
  fillPaint.setStyle(PaintStyle.Fill);
  fillPaint.setColor(Skia.Color('#0A0A0F'));
  canvas.drawRect(dstRect, fillPaint);
}
/**
 * Wendet Zuschnitt, Drehung, Farbkorrektur und Markierungen auf das Quellbild an
 * und liefert das Ergebnis als JPEG.
 */
export function renderEditedJpeg(
  image: SkImage,
  edit: ImageEditState,
  maxEdge: number = EXPORT_MAX_EDGE,
  quality: number = EXPORT_JPEG_QUALITY,
): RenderedImage {
  const srcW = image.width();
  const srcH = image.height();
  const baseDim = Math.max(srcW, srcH);
  const out = outputSize(srcW, srcH, edit, maxEdge);
  const surface = Skia.Surface.MakeOffscreen(out.width, out.height);
  if (surface === null) {
    throw new Error('Offscreen-Flaeche konnte nicht angelegt werden.');
  }

  const canvas = surface.getCanvas();
  canvas.clear(Skia.Color('#000000'));

  const paint = Skia.Paint();
  paint.setColorFilter(Skia.ColorFilter.MakeMatrix(buildColorMatrix(edit.brightness, edit.contrast, edit.saturation)));

  const { crop } = out;
  canvas.save();
  canvas.translate(out.width / 2, out.height / 2);
  canvas.scale(out.scale, out.scale);
  canvas.rotate(edit.rotation, 0, 0);
  canvas.translate(-(crop.x + crop.w / 2), -(crop.y + crop.h / 2));
  canvas.clipRect(Skia.XYWHRect(crop.x, crop.y, crop.w, crop.h), ClipOp.Intersect, true);
  canvas.drawImage(image, 0, 0, paint);

  for (const annotation of edit.annotations) {
    drawAnnotationOnCanvas(canvas, image, annotation, srcW, srcH, baseDim);
  }

  canvas.restore();

  surface.flush();
  const snapshot = surface.makeImageSnapshot();
  const bytes = snapshot.encodeToBytes(ImageFormat.JPEG, quality);
  if (bytes.length === 0) {
    throw new Error('Das Bild konnte nicht kodiert werden.');
  }
  return { bytes, width: out.width, height: out.height };
}
