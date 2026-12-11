import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';

import { getProjectBundle } from '../db/projectsRepository';
import { readTextFile, writeCacheTextFile } from './mediaStorage';
import { parseProjectJson, ProjectImportError, serializeBundle } from './projectFormat';
import type { ProjectBundle } from '../types/project';

export { ProjectImportError, parseProjectJson };

/** Erzeugt den JSON-Text eines Projekts (ohne lokale Pfade und ohne Schluessel). */
export async function exportProjectJson(projectId: string): Promise<string | null> {
  const bundle = await getProjectBundle(projectId);
  return bundle === null ? null : serializeBundle(bundle);
}

function fileNameFor(bundle: ProjectBundle): string {
  const slug = bundle.project.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${slug.length > 0 ? slug : 'projekt'}.luminalab.json`;
}

/** Schreibt die Projektdatei in den Cache und oeffnet das Teilen-Menue. */
export async function shareProjectFile(projectId: string): Promise<boolean> {
  const bundle = await getProjectBundle(projectId);
  if (bundle === null || !(await Sharing.isAvailableAsync())) {
    return false;
  }
  const uri = await writeCacheTextFile(fileNameFor(bundle), serializeBundle(bundle));
  await Sharing.shareAsync(uri, {
    mimeType: 'application/json',
    dialogTitle: bundle.project.name,
    UTI: 'public.json',
  });
  return true;
}

/** Laesst den Nutzer eine Projektdatei waehlen und liefert deren Text (null bei Abbruch). */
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
