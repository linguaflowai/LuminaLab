import { ClipOp, ImageFormat, Skia, type SkImage } from '@shopify/react-native-skia';

import { buildColorMatrix, outputSize, type ImageEditState } from './editState';

/** Laengste Kante des exportierten Bildes in Pixeln (begrenzt den Speicherbedarf). */
export const EXPORT_MAX_EDGE = 4096;
/** JPEG-Qualitaet des Exports (0 bis 100). */
export const EXPORT_JPEG_QUALITY = 92;

export interface RenderedImage {
  bytes: Uint8Array;
  width: number;
  height: number;
}

/**
 * Wendet Zuschnitt, Drehung und Farbkorrektur auf das Quellbild an und liefert das Ergebnis als JPEG.
 * Die Rechnung entspricht der Vorschau in EditedImage (gleiche Funktionen aus editState.ts).
 * Wirft einen Fehler, wenn Skia keine Zeichenflaeche anlegen oder das Bild nicht kodieren kann.
 */
export function renderEditedJpeg(
  image: SkImage,
  edit: ImageEditState,
  maxEdge: number = EXPORT_MAX_EDGE,
  quality: number = EXPORT_JPEG_QUALITY,
): RenderedImage {
  const out = outputSize(image.width(), image.height(), edit, maxEdge);
  const surface = Skia.Surface.MakeOffscreen(out.width, out.height);
  if (surface === null) {
    throw new Error('Offscreen-Flaeche konnte nicht angelegt werden.');
  }

  const canvas = surface.getCanvas();
  // JPEG kennt keine Transparenz: schwarzer Hintergrund unter dem Bild
  canvas.clear(Skia.Color('#000000'));

  const paint = Skia.Paint();
  paint.setColorFilter(Skia.ColorFilter.MakeMatrix(buildColorMatrix(edit.brightness, edit.contrast, edit.saturation)));

  const { crop } = out;
  canvas.save();
  // Reihenfolge entspricht der Vorschau: Zuschnittmitte in die Mitte, drehen, skalieren
  canvas.translate(out.width / 2, out.height / 2);
  canvas.scale(out.scale, out.scale);
  canvas.rotate(edit.rotation, 0, 0);
  canvas.translate(-(crop.x + crop.w / 2), -(crop.y + crop.h / 2));
  canvas.clipRect(Skia.XYWHRect(crop.x, crop.y, crop.w, crop.h), ClipOp.Intersect, true);
  canvas.drawImage(image, 0, 0, paint);
  canvas.restore();

  surface.flush();
  const snapshot = surface.makeImageSnapshot();
  const bytes = snapshot.encodeToBytes(ImageFormat.JPEG, quality);
  if (bytes.length === 0) {
    throw new Error('Das Bild konnte nicht kodiert werden.');
  }
  return { bytes, width: out.width, height: out.height };
}
