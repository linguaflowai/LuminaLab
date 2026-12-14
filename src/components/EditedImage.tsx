import { useCallback, useMemo, useState, type ReactElement } from 'react';
import { ActivityIndicator, Image as NativeImage, StyleSheet, View } from 'react-native';
import {
  Canvas,
  ColorMatrix,
  Group,
  Image as SkiaImage,
  Skia,
  useImage,
  type SkImage,
} from '@shopify/react-native-skia';

import { buildColorMatrix, isDefaultImageEdit, layoutFor, parseImageEdit, type ImageEditState } from '../editor/editState';
import { useTheme } from '../theme/ThemeContext';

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

interface MediaImagePreviewProps {
  uri: string;
  /** Gespeicherter Bearbeitungszustand (JSON-Text) oder null */
  editState: string | null;
  width: number;
  height: number;
  accessibilityLabel: string;
}

/**
 * Zeigt ein Bild im Betrachter: unbearbeitete Bilder mit dem normalen Bildelement,
 * bearbeitete Bilder ueber Skia. Schlaegt das Laden mit Skia fehl, wird das Original gezeigt.
 */
export function MediaImagePreview({
  uri,
  editState,
  width,
  height,
  accessibilityLabel,
}: MediaImagePreviewProps): ReactElement {
  const { theme } = useTheme();
  const edit = useMemo(() => parseImageEdit(editState), [editState]);
  const edited = !isDefaultImageEdit(edit);
  const [failed, setFailed] = useState(false);
  const handleFailed = useCallback((): void => setFailed(true), []);
  // Das Skia-Bild wird nur geladen, wenn eine Bearbeitung vorliegt
  const image = useImage(edited && !failed ? uri : null, handleFailed);

  const boxStyle = { width, height, backgroundColor: theme.colors.surface, borderRadius: theme.radius };

  if (!edited || failed) {
    return (
      <NativeImage
        source={{ uri }}
        style={[styles.native, boxStyle]}
        resizeMode="contain"
        accessibilityLabel={accessibilityLabel}
      />
    );
  }

  if (image === null) {
    return (
      <View style={[styles.center, boxStyle]}>
        <ActivityIndicator color={theme.colors.accent} />
      </View>
    );
  }

  return (
    <View
      style={[styles.clip, boxStyle]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
    >
      <EditedImage image={image} edit={edit} width={width} height={height} />
    </View>
  );
}

const styles = StyleSheet.create({
  native: { alignSelf: 'center' },
  clip: { overflow: 'hidden', alignSelf: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
});
