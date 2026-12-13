import * as Crypto from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';

import type { NewMediaItem } from '../types/project';
import { safeFilename } from './filenames';
import { copyIntoProject } from './mediaStorage';
import { readMediaMetadata } from './mediaMetadata';

/**
 * Oeffnet die System-Mediengalerie (ohne Konto und ohne Einrichtung) und kopiert die
 * gewaehlten Bilder und Videos in den Medienordner des Projekts. Die Auswahl ist nur durch
 * das Geraet begrenzt (selectionLimit 0 = Systemmaximum). Das Aufnahmedatum wird aus der
 * kopierten Datei gelesen.
 */
export async function pickFromGallery(projectId: string): Promise<NewMediaItem[]> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images', 'videos'],
    allowsMultipleSelection: true,
    selectionLimit: 0,
    exif: false,
  });
  if (result.canceled) {
    return [];
  }
  const items: NewMediaItem[] = [];
  for (const asset of result.assets) {
    const isVideo = asset.type === 'video' || (asset.mimeType ?? '').startsWith('video/');
    const kind = isVideo ? 'video' : 'image';
    const filename = asset.fileName ?? `${kind}-${Date.now()}`;
    const fileUri = copyIntoProject(asset.uri, projectId, safeFilename(Crypto.randomUUID(), filename));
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
