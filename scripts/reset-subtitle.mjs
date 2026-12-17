import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCALES_DIR = path.join(ROOT, 'src', 'i18n', 'locales');

const enData = JSON.parse(await readFile(path.join(LOCALES_DIR, 'en.json'), 'utf8'));

function orderLikeTemplate(target, template) {
  if (target === null || typeof target !== 'object' || Array.isArray(target)) {
    return target;
  }
  const ordered = {};
  for (const key of Object.keys(template)) {
    if (Object.prototype.hasOwnProperty.call(target, key)) {
      ordered[key] = orderLikeTemplate(target[key], template[key]);
    }
  }
  for (const key of Object.keys(target)) {
    if (!Object.prototype.hasOwnProperty.call(ordered, key)) {
      ordered[key] = target[key];
    }
  }
  return ordered;
}

const files = await readdir(LOCALES_DIR);
let updated = 0;

for (const file of files) {
  if (!file.endsWith('.json') || file === 'de.json' || file === 'en.json') {
    continue;
  }
  const fullPath = path.join(LOCALES_DIR, file);
  const data = JSON.parse(await readFile(fullPath, 'utf8'));
  if (data.home && Object.prototype.hasOwnProperty.call(data.home, 'subtitle')) {
    delete data.home.subtitle;
    const sorted = orderLikeTemplate(data, enData);
    await writeFile(fullPath, `${JSON.stringify(sorted, null, 2)}\n`, 'utf8');
    updated += 1;
  }
}

console.log(`home.subtitle aus ${updated} Sprachdateien entfernt und Schluesselreihenfolge an en.json angeglichen.`);
