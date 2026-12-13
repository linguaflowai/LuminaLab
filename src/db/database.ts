import * as SQLite from 'expo-sqlite';

const DATABASE_NAME = 'luminalab.db';
const SCHEMA_VERSION = 3;

let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function migrate(db: SQLite.SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  if (current >= SCHEMA_VERSION) {
    return;
  }
  await db.withTransactionAsync(async () => {
    if (current < 1) {
      await db.execAsync(`
        CREATE TABLE projects (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE media_items (
          id TEXT PRIMARY KEY NOT NULL,
          project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
          kind TEXT NOT NULL CHECK (kind IN ('image', 'video')),
          source TEXT NOT NULL CHECK (source IN ('local', 'google_photos', 'imported')),
          filename TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          width INTEGER,
          height INTEGER,
          file_uri TEXT,
          edit_state TEXT,
          created_at INTEGER NOT NULL,
          position INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX idx_media_items_project ON media_items(project_id, position);
      `);
    }
    if (current < 2) {
      await db.execAsync(`
        ALTER TABLE media_items ADD COLUMN rating INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE media_items ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE media_items ADD COLUMN description TEXT;
        CREATE TABLE media_tags (
          media_id TEXT NOT NULL REFERENCES media_items(id) ON DELETE CASCADE,
          kind TEXT NOT NULL CHECK (kind IN ('color', 'keyword')),
          tag TEXT NOT NULL,
          PRIMARY KEY (media_id, kind, tag)
        );
        CREATE INDEX idx_media_tags_tag ON media_tags(kind, tag);
        CREATE INDEX idx_media_items_created ON media_items(created_at);
      `);
    }
    if (current < 3) {
      await db.execAsync(`
        ALTER TABLE media_items ADD COLUMN taken_at INTEGER;
        CREATE INDEX idx_media_items_taken ON media_items(taken_at);
      `);
    }
    await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  });
}

/** Liefert die geoeffnete und migrierte Datenbank (einmalig initialisiert). */
export function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (databasePromise === null) {
    const created = (async () => {
      const db = await SQLite.openDatabaseAsync(DATABASE_NAME);
      await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
      await migrate(db);
      return db;
    })();
    created.catch(() => {
      databasePromise = null;
    });
    databasePromise = created;
  }
  return databasePromise;
}
