import fs from 'node:fs';
import path from 'node:path';

const projectRoot = process.cwd();
const targetFile = path.join(projectRoot, 'src', 'legal', 'generatedLicenses.ts');
const MAX_BODY = 40000;

const loadJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const rootManifest = loadJson(path.join(projectRoot, 'package.json'));

function locateModule(pkgName, startDir) {
  let cursor = startDir;
  while (true) {
    const candidate = path.join(cursor, 'node_modules', pkgName);
    if (fs.existsSync(path.join(candidate, 'package.json'))) {
      return candidate;
    }
    const parent = path.dirname(cursor);
    if (parent === cursor) {
      return null;
    }
    cursor = parent;
  }
}

function resolveSpdx(meta) {
  if (typeof meta.license === 'string') return meta.license;
  if (meta.license && typeof meta.license.type === 'string') return meta.license.type;
  if (Array.isArray(meta.licenses)) {
    return meta.licenses.map((item) => (typeof item === 'string' ? item : item.type)).filter(Boolean).join(' OR ');
  }
  return 'UNKNOWN';
}

function resolveRepoUrl(meta) {
  let raw = typeof meta.repository === 'string' ? meta.repository : meta.repository?.url || meta.homepage || '';
  raw = String(raw).replace(/^git\+/, '').replace(/^git:\/\//, 'https://').replace(/\.git$/, '');
  if (/^github:/.test(raw)) raw = `https://github.com{raw.slice(7)}`;
  if (/^[\w.-]+\/[\w.-]+$/.test(raw)) raw = `https://github.com{raw}`;
  return raw;
}

function resolveAuthor(meta) {
  return typeof meta.author === 'string' ? meta.author.replace(/\s*[<(].*$/, '') : meta.author?.name || '';
}

function extractNoticeText(dir) {
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return '';
  }
  const matchSorted = (pattern) => names.filter((n) => pattern.test(n)).sort();
  const primary = [...matchSorted(/^licen[sc]e(\.|$)/i), ...matchSorted(/^copying(\.|$)/i)];
  const notices = matchSorted(/^notice(\.|$)/i);
  const chunks = [];
  for (const fileName of [...primary.slice(0, 1), ...notices.slice(0, 1)]) {
    const fullPath = path.join(dir, fileName);
    try {
      if (fs.statSync(fullPath).isFile()) {
        chunks.push(fs.readFileSync(fullPath, 'utf8').trim());
      }
    } catch {
      // ignoriert
    }
  }
  return chunks.join('\n\n----- NOTICE -----\n\n').slice(0, MAX_BODY);
}
