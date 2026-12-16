import { useMemo, type ReactElement } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import {
  Canvas,
  ColorMatrix,
  FilterMode,
  Group,
  Image as SkiaImage,
  MipmapMode,
  Path,
  Rect as SkiaRect,
  Skia,
  useImage,
  type SkImage,
} from '@shopify/react-native-skia';

import {
  buildArrowPath,
  buildPenPath,
  buildPixelatedPatch,
  normalizedRect,
} from '../editor/annotationsRender';
import { buildColorMatrix, layoutFor, type ImageAnnotation, type ImageEditState } from '../editor/editState';
import { useTheme } from '../theme/ThemeContext';

/**
 * Diese Datei importiert Skia direkt. Sie wird deshalb nur ueber editor/lazyModules.ts geladen,
 * damit ein Skia-Problem nicht schon beim Start der App auftritt.
 */

interface EditedImageProps {
  image: SkImage;
  edit: ImageEditState;
  width: number;
  height: number;
}

interface AnnotationLayerProps {
  image: SkImage;
  annotation: ImageAnnotation;
  srcW: number;
  srcH: number;
  baseDim: number;
}

function AnnotationLayer({ image, annotation, srcW, srcH, baseDim }: AnnotationLayerProps): ReactElement | null {
  if (annotation.kind === 'pen') {
    const path = buildPenPath(annotation, srcW, srcH);
    return (
      <Path
        path={path}
        color={annotation.color}
        style="stroke"
        strokeWidth={Math.max(2, annotation.strokeWidth * baseDim)}
        strokeCap="round"
        strokeJoin="round"
      />
    );
  }
  if (annotation.kind === 'arrow') {
    const path = buildArrowPath(annotation, srcW, srcH);
    return (
      <Path
        path={path}
        color={annotation.color}
        style="stroke"
        strokeWidth={Math.max(2, annotation.strokeWidth * baseDim)}
        strokeCap="round"
        strokeJoin="round"
      />
    );
  }
  if (annotation.kind === 'rect') {
    const rect = normalizedRect(annotation.start, annotation.end, srcW, srcH);
    return (
      <SkiaRect
        x={rect.x}
        y={rect.y}
        width={rect.w}
        height={rect.h}
        color={annotation.color}
        style="stroke"
        strokeWidth={Math.max(2, annotation.strokeWidth * baseDim)}
      />
    );
  }
  const rect = normalizedRect(annotation.start, annotation.end, srcW, srcH);
  if (annotation.style === 'solid') {
    return <SkiaRect x={rect.x} y={rect.y} width={rect.w} height={rect.h} color="#0A0A0F" style="fill" />;
  }
  const patch = buildPixelatedPatch(image, annotation);
  if (patch === null) {
    return <SkiaRect x={rect.x} y={rect.y} width={rect.w} height={rect.h} color="#0A0A0F" style="fill" />;
  }
  return (
    <SkiaImage
      image={patch}
      x={rect.x}
      y={rect.y}
      width={rect.w}
      height={rect.h}
      fit="fill"
      sampling={{ filter: FilterMode.Nearest, mipmap: MipmapMode.None }}
    />
  );
}/** Zeichnet ein bereits geladenes Skia-Bild mit Zuschnitt, Drehung, Farbkorrektur und Markierungen. */
export function EditedImage({ image, edit, width, height }: EditedImageProps): ReactElement {
  const srcW = image.width();
  const srcH = image.height();
  const baseDim = Math.max(srcW, srcH);

  const matrix = useMemo(
    () => buildColorMatrix(edit.brightness, edit.contrast, edit.saturation),
    [edit.brightness, edit.contrast, edit.saturation],
  );

  const layout = useMemo(() => layoutFor(srcW, srcH, edit, width, height), [srcW, srcH, edit, width, height]);
  const { crop } = layout;
  const clipRect = useMemo(() => Skia.XYWHRect(crop.x, crop.y, crop.w, crop.h), [crop.x, crop.y, crop.w, crop.h]);

  return (
    <Canvas style={{ width, height }}>
      <Group
        transform={[
          { translateX: width / 2 },
          { translateY: height / 2 },
          { scale: layout.scale },
          { rotate: (edit.rotation * Math.PI) / 180 },
          { translateX: -(crop.x + crop.w / 2) },
          { translateY: -(crop.y + crop.h / 2) },
        ]}
      >
        <Group clip={clipRect}>
          <SkiaImage image={image} x={0} y={0} width={srcW} height={srcH} fit="fill">
            <ColorMatrix matrix={matrix} />
          </SkiaImage>
          {edit.annotations.map((annotation, idx) => (
            <AnnotationLayer
              key={`${annotation.kind}-${String(idx)}`}
              image={image}
              annotation={annotation}
              srcW={srcW}
              srcH={srcH}
              baseDim={baseDim}
            />
          ))}
        </Group>
      </Group>
    </Canvas>
  );
}

interface SkiaMediaPreviewProps {
  uri: string;
  edit: ImageEditState;
  width: number;
  height: number;
  accessibilityLabel: string;
  /** Ohne Hintergrundfarbe und Rundung, z. B. fuer die Vollbild-Ansicht. */
  plain?: boolean;
  /** Muss stabil sein (useCallback), weil der Ladehaken sonst neu startet. */
  onFailed: () => void;
}

/** Laedt das Bild mit Skia und zeigt es mit dem Bearbeitungszustand (fuer den Betrachter). */
export function SkiaMediaPreview({
  uri,
  edit,
  width,
  height,
  accessibilityLabel,
  plain = false,
  onFailed,
}: SkiaMediaPreviewProps): ReactElement {
  const { theme } = useTheme();
  const image = useImage(uri, onFailed);
  const boxStyle = plain
    ? { width, height }
    : { width, height, backgroundColor: theme.colors.surface, borderRadius: theme.radius };

  if (image === null) {
    return (
      <View style={[styles.center, boxStyle]}>
        <ActivityIndicator color={theme.colors.accent} />
      </View>
    );
  }

  return (
    <View style={[styles.clip, boxStyle]} accessible accessibilityRole="image" accessibilityLabel={accessibilityLabel}>
      <EditedImage image={image} edit={edit} width={width} height={height} />
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden', alignSelf: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
});

