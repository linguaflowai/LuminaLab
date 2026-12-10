/**
 * Uebersetzt src/i18n/locales/en.json in alle Sprachen aus src/i18n/languages.json.
 * Nutzt die Gemini-API (Schluessel des Entwicklers aus dem GitHub-Secret GEMINI_API_KEY).
 *
 * Umgebungsvariablen:
 *   GEMINI_API_KEY    (Pflicht)
 *   GEMINI_MODEL      (Standard: gemini-2.5-flash)
 *   TARGET_LANGS      ("all" oder kommagetrennte Codes, Standard: all)
 *   FORCE             ("true" uebersetzt alle Schluessel neu, Standard: false)
 *   REQUEST_DELAY_MS  (Pause zwischen Anfragen, Standard: 4000)
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCALES_DIR = path.join(ROOT, 'src', 'i18n', 'locales');
const LANGUAGES_FILE = path.join(ROOT, 'src', 'i18n', 'languages.json');
const SOURCE_CODE = 'en';
/** Von Hand gepflegte Sprachen: nur bei expliziter Nennung in TARGET_LANGS ueberschrieben. */
const MANUAL_CODES = new Set(['en', 'de']);
const CHUNK_SIZE = 80;
const MAX_ATTEMPTS = 5;

const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
const model = (process.env.GEMINI_MODEL ?? 'gemini-2.5-flash').trim();
const force = (process.env.FORCE ?? 'false').trim() === 'true';
const targetArg = (process.env.TARGET_LANGS ?? 'all').trim() || 'all';
const delayMs = Number(process.env.REQUEST_DELAY_MS ?? 4000);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function flatten(object, prefix = '', out = {}) {
  for (const [key, value] of Object.entries(object)) {
    if (key.includes('.')) {
      throw new Error(`Schluessel darf keinen Punkt enthalten: ${prefix}${key}`);
    }
    if (value !== null && typeof value === 'object') {
      flatten(value, `${prefix}${key}.`, out);
    } else if (typeof value === 'string') {
      out[`${prefix}${key}`] = value;
    } else {
      throw new Error(`Nur Strings erlaubt: ${prefix}${key}`);
    }
  }
  return out;
}

function unflatten(flat) {
  const root = {};
  for (const [pathKey, value] of Object.entries(flat)) {
    const parts = pathKey.split('.');
    let node = root;
    parts.forEach((part, index) => {
      if (index === parts.length - 1) {
        node[part] = value;
      } else {
        node[part] = node[part] ?? {};
        node = node[part];
      }
    });
  }
  return root;
}

const placeholders = (text) =>
  (text.match(/\{\{\s*\w+\s*\}\}/g) ?? []).map((item) => item.replace(/\s/g, '')).sort().join('|');

function buildSystemPrompt(language) {
  return [
    `You are a professional software localization translator.`,
    `Translate the values of the given JSON object from English into ${language.name} (language code: ${language.code}).`,
    `Rules:`,
    `1. Return ONLY a valid JSON object with exactly the same keys as the input. No explanations, no code fences.`,
    `2. Keep placeholders like {{field}} exactly unchanged.`,
    `3. Do not translate the names LuminaLab, LinguaflowAI, JSON, AMOLED, Hex.`,
    `4. Keep strings short and natural for mobile app buttons and labels.`,
    `5. Use a polite, neutral register that is common in software for the target language.`,
  ].join('\n');
}

async function callGemini(language, payload) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const body = {
    systemInstruction: { parts: [{ text: buildSystemPrompt(language) }] },
    contents: [{ role: 'user', parts: [{ text: JSON.stringify(payload) }] }],
    generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
  };

  let lastError = new Error('Unbekannter Fehler');
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify(body),
      });
      if (response.status === 429 || response.status >= 500) {
        throw new Error(`HTTP ${response.status} (voruebergehend)`);
      }
      if (!response.ok) {
        const text = await response.text();
        const fatal = new Error(`HTTP ${response.status}: ${text.slice(0, 300)}`);
        fatal.fatal = true;
        throw fatal;
      }
      const data = await response.json();
      const text = data?.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('') ?? '';
      const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
      return JSON.parse(cleaned);
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      if (lastError.fatal || attempt === MAX_ATTEMPTS) {
        break;
      }
      const wait = attempt * 15000;
      console.warn(`  Versuch ${attempt} fehlgeschlagen (${lastError.message}). Neuer Versuch in ${wait / 1000}s.`);
      await sleep(wait);
    }
  }
  throw lastError;
}

function validate(result, expected) {
  if (result === null || typeof result !== 'object' || Array.isArray(result)) {
    throw new Error('Antwort ist kein JSON-Objekt');
  }
  for (const [key, source] of Object.entries(expected)) {
    const value = result[key];
    if (typeof value !== 'string' || value.trim() === '') {
      throw new Error(`Schluessel fehlt oder leer: ${key}`);
    }
    if (placeholders(value) !== placeholders(source)) {
      throw new Error(`Platzhalter stimmen nicht ueberein: ${key}`);
    }
  }
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

async function main() {
  if (apiKey === '') {
    console.error('GEMINI_API_KEY ist nicht gesetzt.');
    process.exit(1);
  }
  const languages = JSON.parse(await readFile(LANGUAGES_FILE, 'utf8'));
  const byCode = new Map(languages.map((language) => [language.code, language]));
  const source = flatten(JSON.parse(await readFile(path.join(LOCALES_DIR, `${SOURCE_CODE}.json`), 'utf8')));
  const sourceKeys = Object.keys(source);

  let targets;
  if (targetArg === 'all') {
    targets = languages.map((language) => language.code).filter((code) => !MANUAL_CODES.has(code));
  } else {
    targets = targetArg.split(',').map((code) => code.trim()).filter(Boolean);
    for (const code of targets) {
      if (!byCode.has(code)) {
        console.error(`Unbekannter Sprachcode: ${code}`);
        process.exit(1);
      }
      if (code === SOURCE_CODE) {
        console.error('Die Quellsprache en wird nicht uebersetzt.');
        process.exit(1);
      }
    }
  }

  console.log(`Modell: ${model} | Sprachen: ${targets.length} | Neu uebersetzen: ${force}`);
  const failed = [];
  let changed = 0;

  for (const code of targets) {
    const language = byCode.get(code);
    const file = path.join(LOCALES_DIR, `${code}.json`);
    const existing = flatten(await readJson(file, {}));
    const missing = sourceKeys.filter((key) => force || typeof existing[key] !== 'string' || existing[key].trim() === '');
    const obsolete = Object.keys(existing).filter((key) => !(key in source));

    if (missing.length === 0 && obsolete.length === 0) {
      console.log(`[${code}] aktuell`);
      continue;
    }

    try {
      const merged = { ...existing };
      for (const key of obsolete) {
        delete merged[key];
      }
      for (let start = 0; start < missing.length; start += CHUNK_SIZE) {
        const chunkKeys = missing.slice(start, start + CHUNK_SIZE);
        const payload = Object.fromEntries(chunkKeys.map((key) => [key, source[key]]));
        console.log(`[${code}] ${language.name}: ${chunkKeys.length} Schluessel`);
        const result = await callGemini(language, payload);
        validate(result, payload);
        for (const key of chunkKeys) {
          merged[key] = result[key];
        }
        await sleep(delayMs);
      }
      const ordered = Object.fromEntries(sourceKeys.map((key) => [key, merged[key]]));
      await writeFile(file, `${JSON.stringify(unflatten(ordered), null, 2)}\n`, 'utf8');
      changed += 1;
    } catch (error) {
      console.error(`[${code}] FEHLER: ${error instanceof Error ? error.message : String(error)}`);
      failed.push(code);
    }
  }

  console.log(`Fertig. Aktualisiert: ${changed}, fehlgeschlagen: ${failed.length}`);
  if (failed.length > 0) {
    console.error(`Fehlgeschlagene Sprachen: ${failed.join(', ')}`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
