import { Directory, File, Paths } from 'expo-file-system';
import { copyAsync } from 'expo-file-system/legacy';

function projectDirectory(projectId: string): Directory {
  return new Directory(Paths.document, 'media', projectId);
}

/** Laedt eine Datei (mit Header) direkt in den Medienordner des Projekts. */
export async function downloadToProject(
  url: string,
  projectId: string,
  filename: string,
  headers: Record<string, string>,
): Promise<string> {
  const directory = projectDirectory(projectId);
  if (!directory.exists) {
    directory.create({ intermediates: true });
  }
  const destination = new File(directory, filename);
  const result = await File.downloadFileAsync(url, destination, { headers, idempotent: true });
  return result.uri;
}

export function deleteProjectMedia(projectId: string): void {
  const directory = projectDirectory(projectId);
  if (directory.exists) {
    directory.delete();
  }
}

export function deleteMediaFile(uri: string): void {
  const file = new File(uri);
  if (file.exists) {
    file.delete();
  }
}

/** Schreibt Text in eine Cache-Datei und gibt deren Pfad zurueck. */
export async function writeCacheTextFile(filename: string, content: string): Promise<string> {
  const file = new File(Paths.cache, filename);
  if (file.exists) {
    file.delete();
  }
  file.create();
  await file.write(content);
  return file.uri;
}

export async function readTextFile(uri: string): Promise<string> {
  return new File(uri).text();
}

/** Kopiert eine Datei asynchron und vollstaendig (auch grosse Cloud-Videos) in den Medienordner des Projekts. */
export async function copyIntoProject(sourceUri: string, projectId: string, filename: string): Promise<string> {
  const directory = projectDirectory(projectId);
  if (!directory.exists) {
    directory.create({ intermediates: true });
  }
  const destination = new File(directory, filename);
  if (destination.exists) {
    destination.delete();
  }
  await copyAsync({
    from: sourceUri,
    to: destination.uri,
  });
  if (!destination.exists || destination.size === 0) {
    throw new Error('Die Datei konnte nicht vollstaendig kopiert werden.');
  }
  return destination.uri;
}

/** Schreibt Binaerdaten (z. B. ein exportiertes Bild) in den Medienordner des Projekts. */
export async function writeBytesToProject(projectId: string, filename: string, bytes: Uint8Array): Promise<string> {
  const directory = projectDirectory(projectId);
  if (!directory.exists) {
    directory.create({ intermediates: true });
  }
  const file = new File(directory, filename);
  if (file.exists) {
    file.delete();
  }
  file.create();
  await file.write(bytes);
  return file.uri;
}

/** Liefert den Zielpfad fuer eine neue Datei im Medienordner des Projekts; eine vorhandene Datei gleichen Namens wird entfernt. */
export function newProjectFileUri(projectId: string, filename: string): string {
  const directory = projectDirectory(projectId);
  if (!directory.exists) {
    directory.create({ intermediates: true });
  }
  const file = new File(directory, filename);
  if (file.exists) {
    file.delete();
  }
  return file.uri;
}

/** Liest eine Datei als Base64-Text (fuer die KI-Analyse). */
export async function readFileBase64(uri: string): Promise<{ base64: string; size: number }> {
  const file = new File(uri);
  return { base64: await file.base64(), size: file.size };
}
