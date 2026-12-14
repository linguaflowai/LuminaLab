import * as Crypto from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';

import type { NewMediaItem } from '../types/project';
import { safeFilename } from './filenames';
import { copyIntoProject } from './mediaStorage';
import { readMediaMetadata } from './mediaMetadata';

function cleanDisplayName(rawName: string | null | undefined, kind: 'image' | 'video'): string {
  const fallbackExt = kind === 'video' ? '.mp4' : '.jpg';
  const fallback = `${kind}-${new Date().toISOString().slice(0, 10)}${fallbackExt}`;
  if (!rawName || rawName.trim().length === 0) {
    return fallback;
  }
  // Erkennt reine UUID-Dateinamen von Android Cloud-Pickern und macht sie lesbar
  const isUuidName = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\.[a-z0-9]+)?$/i.test(rawName.trim());
  if (isUuidName) {
    const extMatch = rawName.match(/\.[a-z0-9]+$/i);
    return `${kind}-${new Date().toISOString().slice(0, 10)}${extMatch ? extMatch[0] : fallbackExt}`;
  }
  return rawName;
}

/**
 * Oeffnet die System-Mediengalerie (ohne Konto und ohne Einrichtung) und kopiert die
 * gewaehlten Bilder und Videos vollstaendig und asynchron in den Medienordner des Projekts.
 */
export async function pickFromGallery(projectId: string): Promise<NewMediaItem[]> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images', 'videos'],
    allowsMultipleSelection: true,
    selectionLimit: 0,
    exif: false,
    quality: 1,
    videoExportPreset: ImagePicker.VideoExportPreset.Passthrough,
  });
  if (result.canceled) {
    return [];
  }
  const items: NewMediaItem[] = [];
  for (const asset of result.assets) {
    const isVideo = asset.type === 'video' || (asset.mimeType ?? '').startsWith('video/');
    const kind = isVideo ? 'video' : 'image';
    const filename = cleanDisplayName(asset.fileName, kind);
    const fileUri = await copyIntoProject(asset.uri, projectId, safeFilename(Crypto.randomUUID(), filename));
    const metadata = await readMediaMetadata(fileUri, kind);
    items.push({
      kind,
      source: 'local',
      filename,
      mimeType: asset.mimeType ?? (isVideo ? 'video/mp4' : 'image/jpeg'),
      width: asset.width > 0 ? asset.width : null,
      height: asset.height > 0 ? asset.height : null,
      fileUri,
      takenAt: metadata.takenAt,
    });
  }
  return items;
}
