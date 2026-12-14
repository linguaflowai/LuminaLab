import { useCallback, useMemo, useState, type ReactElement } from 'react';
import { Image as NativeImage, StyleSheet } from 'react-native';

import { isDefaultImageEdit, parseImageEdit } from '../editor/editState';
import { loadEditedImageModule } from '../editor/lazyModules';
import { useTheme } from '../theme/ThemeContext';
import { ErrorGuard } from './ErrorGuard';

interface MediaImagePreviewProps {
  uri: string;
  /** Gespeicherter Bearbeitungszustand (JSON-Text) oder null */
  editState: string | null;
  width: number;
  height: number;
  accessibilityLabel: string;
  /** Ohne Hintergrundfarbe und Rundung, z. B. fuer die Vollbild-Ansicht. */
  plain?: boolean;
}

/**
 * Zeigt ein Bild im Betrachter. Unbearbeitete Bilder nutzen das normale Bildelement,
 * bearbeitete Bilder Skia. Faellt Skia aus, wird das Originalbild gezeigt.
 */
export function MediaImagePreview({
  uri,
  editState,
  width,
  height,
  accessibilityLabel,
  plain = false,
}: MediaImagePreviewProps): ReactElement {
  const { theme } = useTheme();
  const edit = useMemo(() => parseImageEdit(editState), [editState]);
  const edited = !isDefaultImageEdit(edit);
  const [failed, setFailed] = useState(false);
  const handleFailed = useCallback((): void => setFailed(true), []);
  const loaded = useMemo(() => (edited ? loadEditedImageModule() : null), [edited]);

  const original = (
    <NativeImage
      source={{ uri }}
      style={[
        styles.native,
        plain ? { width, height } : { width, height, backgroundColor: theme.colors.surface, borderRadius: theme.radius },
      ]}
      resizeMode="contain"
      accessibilityLabel={accessibilityLabel}
    />
  );

  if (!edited || failed || loaded === null || !loaded.ok) {
    return original;
  }

  const Preview = loaded.value.SkiaMediaPreview;
  return (
    <ErrorGuard fallback={() => original}>
      <Preview
        uri={uri}
        edit={edit}
        width={width}
        height={height}
        accessibilityLabel={accessibilityLabel}
        plain={plain}
        onFailed={handleFailed}
      />
    </ErrorGuard>
  );
}

const styles = StyleSheet.create({
  native: { alignSelf: 'center' },
});
