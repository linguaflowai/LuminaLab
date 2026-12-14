import { useMemo, type ReactElement } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import {
  Canvas,
  ColorMatrix,
  Group,
  Image as SkiaImage,
  Skia,
  useImage,
  type SkImage,
} from '@shopify/react-native-skia';

import { buildColorMatrix, layoutFor, type ImageEditState } from '../editor/editState';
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

/** Zeichnet ein bereits geladenes Skia-Bild mit Zuschnitt, Drehung und Farbkorrektur in eine feste Flaeche. */
export function EditedImage({ image, edit, width, height }: EditedImageProps): ReactElement {
  const srcW = image.width();
  const srcH = image.height();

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
