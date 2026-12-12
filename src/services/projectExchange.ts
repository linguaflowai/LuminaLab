import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';

import { getLibraryBundle } from '../db/projectsRepository';
import { readTextFile, writeCacheTextFile } from './mediaStorage';
import { parseProjectJson, ProjectImportError, serializeBundle } from './projectFormat';

export { ProjectImportError, parseProjectJson };

/** Erzeugt den JSON-Text der Mediathek-Daten (Bewertungen, Tags, Bearbeitungen; ohne Dateien, Pfade und Schluessel). */
export async function exportLibraryJson(): Promise<string> {
  return serializeBundle(await getLibraryBundle());
}

/** Schreibt die Austauschdatei in den Cache und oeffnet das Teilen-Menue. */
export async function shareLibraryFile(): Promise<boolean> {
  if (!(await Sharing.isAvailableAsync())) {
    return false;
  }
  const uri = await writeCacheTextFile('mediathek.luminalab.json', await exportLibraryJson());
  await Sharing.shareAsync(uri, { mimeType: 'application/json', dialogTitle: 'LuminaLab', UTI: 'public.json' });
  return true;
}

/** Laesst den Nutzer eine Austauschdatei waehlen und liefert deren Text (null bei Abbruch). */
export async function pickProjectFileText(): Promise<string | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });
  const asset = result.canceled ? undefined : result.assets[0];
  if (asset === undefined) {
    return null;
  }
  return readTextFile(asset.uri);
}
