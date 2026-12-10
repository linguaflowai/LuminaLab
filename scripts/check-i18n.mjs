/**
 * Prueft die Uebersetzungsdateien:
 * - genau 68 eindeutige Sprachen in languages.json
 * - fuer jede Sprache existiert eine gueltige JSON-Datei
 * - en und de enthalten exakt dieselben Schluessel
 * - keine unbekannten Schluessel in anderen Sprachen
 * Fehlende Schluessel in uebrigen Sprachen sind erlaubt (Laufzeit-Fallback auf Englisch).
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCALES_DIR = path.join(ROOT, 'src', 'i18n', 'locales');
const EXPECTED_LANGUAGES = 68;

const flatten = (object, prefix = '', out = []) => {
  for (const [key, value] of Object.entries(object)) {
    if (value !== null && typeof value === 'object') {
      flatten(value, `${prefix}${key}.`, out);
    } else {
      out.push(`${prefix}${key}`);
    }
  }
  return out;
};

const errors = [];
const languages = JSON.parse(await readFile(path.join(ROOT, 'src', 'i18n', 'languages.json'), 'utf8'));
const codes = languages.map((language) => language.code);

if (codes.length !== EXPECTED_LANGUAGES || new Set(codes).size !== codes.length) {
  errors.push(`languages.json muss ${EXPECTED_LANGUAGES} eindeutige Sprachen enthalten (gefunden: ${codes.length}).`);
}

const enKeys = new Set();
let translated = 0;
for (const code of codes) {
  const file = path.join(LOCALES_DIR, `${code}.json`);
  let data;
  try {
    data = JSON.parse(await readFile(file, 'utf8'));
  } catch {
    errors.push(`${code}.json fehlt oder ist kein gueltiges JSON.`);
    continue;
  }
  const keys = flatten(data);
  if (code === 'en') {
    keys.forEach((key) => enKeys.add(key));
  } else {
    const unknown = keys.filter((key) => !enKeys.has(key));
    if (unknown.length > 0) {
      errors.push(`${code}.json enthaelt unbekannte Schluessel: ${unknown.slice(0, 5).join(', ')}`);
    }
    if (code === 'de') {
      const missing = [...enKeys].filter((key) => !keys.includes(key));
      if (missing.length > 0) {
        errors.push(`de.json fehlen Schluessel: ${missing.slice(0, 5).join(', ')}`);
      }
    }
    if (keys.length >= enKeys.size) {
      translated += 1;
    }
  }
}

console.log(`Sprachen: ${codes.length}, vollstaendig uebersetzt (ohne en): ${translated}/${codes.length - 1}`);
if (errors.length > 0) {
  errors.forEach((message) => console.error(`FEHLER: ${message}`));
  process.exit(1);
}
console.log('i18n-Pruefung bestanden.');
