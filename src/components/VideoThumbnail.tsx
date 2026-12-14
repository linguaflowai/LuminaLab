import { useEffect, useState, type ReactElement } from 'react';
import { Image, type ImageStyle, type StyleProp } from 'react-native';

import { getVideoThumbnail, peekVideoThumbnail } from '../services/videoThumbnails';

interface VideoThumbnailProps {
  uri: string;
  style: StyleProp<ImageStyle>;
}

/** Zeigt das Vorschaubild eines Videos. Solange es fehlt oder nicht erzeugt werden kann, wird nichts gezeichnet. */
export function VideoThumbnail({ uri, style }: VideoThumbnailProps): ReactElement | null {
  const [thumbnail, setThumbnail] = useState<string | null>(() => peekVideoThumbnail(uri) ?? null);

  useEffect(() => {
    let active = true;
    const known = peekVideoThumbnail(uri);
    if (known !== undefined) {
      setThumbnail(known);
      return undefined;
    }
    setThumbnail(null);
    getVideoThumbnail(uri)
      .then((result) => {
        if (active) {
          setThumbnail(result);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [uri]);

  if (thumbnail === null) {
    return null;
  }
  return (
    <Image
      source={{ uri: thumbnail }}
      style={style}
      resizeMode="cover"
      resizeMethod="resize"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}
