import { listMediaMissingTakenAt, setTakenAt } from '../db/projectsRepository';
import { readMediaMetadata } from './mediaMetadata';

let running = false;

/**
 * Traegt fuer bereits importierte Medien das Aufnahmedatum nach (einmal je Medium).
 * Findet sich keines in der Datei, gilt das Importdatum, damit nicht erneut gesucht wird.
 * Gibt die Anzahl aktualisierter Medien zurueck.
 */
export async function backfillTakenAt(): Promise<number> {
  if (running) {
    return 0;
  }
  running = true;
  let updated = 0;
  try {
    const pending = await listMediaMissingTakenAt();
    for (const entry of pending) {
      const metadata = await readMediaMetadata(entry.fileUri, entry.kind);
      await setTakenAt(entry.id, metadata.takenAt ?? entry.createdAt);
      updated += 1;
    }
  } finally {
    running = false;
  }
  return updated;
}
