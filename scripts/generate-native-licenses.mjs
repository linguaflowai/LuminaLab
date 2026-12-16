import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const OUT_PATH = path.join(process.cwd(), 'src', 'legal', 'generatedNativeLicenses.ts');
const GOOGLE_MAVEN_HOST = ['dl', 'google', 'com'].join('.');
const CENTRAL_MAVEN_HOST = ['repo1', 'maven', 'org'].join('.');
const MAVEN_REPOS = [
  `https://${GOOGLE_MAVEN_HOST}/dl/android/maven2`,
  `https://${CENTRAL_MAVEN_HOST}/maven2`,
];
const COORD_PATTERN = /([A-Za-z0-9_.-]+):([A-Za-z0-9_.-]+):([0-9][A-Za-z0-9_.+-]*)/g;

function getGradleCacheDirs() {
  const roots = new Set();
  if (process.env.GRADLE_USER_HOME) {
    roots.add(process.env.GRADLE_USER_HOME);
  }
  roots.add(path.join(os.homedir(), '.gradle'));
  return [...roots].map((r) => path.join(r, 'caches', 'modules-2', 'files-2.1'));
}

const CACHE_DIRS = getGradleCacheDirs();

function classifyLicense(name, url) {
  const combined = `${name} ${url}`.toLowerCase();
  if (/apache/.test(combined)) return 'apache';
  if (/(^|[^a-z])mit([^a-z]|$)/.test(combined)) return 'mit';
  if (/bsd/.test(combined)) return 'bsd3';
  return 'other';
}

function readXmlTag(xml, tagName) {
  const match = xml.match(new RegExp(`<${tagName}>([\\s\\S]*?)</${tagName}>`));
  return match ? match[1].replace(/<!\[CDATA\[|\]\]>/g, '').replace(/\s+/g, ' ').trim() : '';
}

function extractPomInfo(xml) {
  const licenses = [];
  const block = xml.match(/<licenses>([\s\S]*?)<\/licenses>/);
  if (block) {
    for (const item of block[1].matchAll(/<license>([\s\S]*?)<\/license>/g)) {
      licenses.push({ name: readXmlTag(item[1], 'name'), url: readXmlTag(item[1], 'url') });
    }
  }
  const org = xml.match(/<organization>([\s\S]*?)<\/organization>/);
  const dev = xml.match(/<developer>([\s\S]*?)<\/developer>/);
  const scm = xml.match(/<scm>([\s\S]*?)<\/scm>/);
  const parent = xml.match(/<parent>([\s\S]*?)<\/parent>/);
  const withoutParent = xml.replace(/<parent>[\s\S]*?<\/parent>/, '');
  return {
    licenses,
    holder: (org && readXmlTag(org[1], 'name')) || (dev && readXmlTag(dev[1], 'name')) || '',
    url: readXmlTag(withoutParent, 'url') || (scm && readXmlTag(scm[1], 'url')) || '',
    year: readXmlTag(withoutParent, 'inceptionYear'),
    parent: parent
      ? { g: readXmlTag(parent[1], 'groupId'), a: readXmlTag(parent[1], 'artifactId'), v: readXmlTag(parent[1], 'version') }
      : null,
  };
}

function readCachedPom(g, a, v) {
  for (const base of CACHE_DIRS) {
    const pkgDir = path.join(base, g, a, v);
    try {
      if (!fs.existsSync(pkgDir)) continue;
      for (const hashDir of fs.readdirSync(pkgDir)) {
        const candidate = path.join(pkgDir, hashDir, `${a}-${v}.pom`);
        if (fs.existsSync(candidate)) {
          return fs.readFileSync(candidate, 'utf8');
        }
      }
    } catch {
      // Cache-Lesefehler ignorieren
    }
  }
  return null;
}

async function downloadPom(g, a, v) {
  const cached = readCachedPom(g, a, v);
  if (cached) return cached;
  const relPath = `${g.replace(/\./g, '/')}/${a}/${v}/${a}-${v}.pom`;
  for (const repo of MAVEN_REPOS) {
    try {
      const res = await fetch(`${repo}/${relPath}`, {
        headers: { 'User-Agent': 'LuminaLab-License-Scanner/1.0' },
        signal: AbortSignal.timeout(20000),
      });
      if (res.ok) return await res.text();
    } catch {
      // Naechstes Repository pruefen
    }
  }
  return null;
}

async function resolvePom(g, a, v, depth = 0) {
  const xml = await downloadPom(g, a, v);
  if (!xml) return null;
  const info = extractPomInfo(xml);
  if (depth < 4 && info.parent && (info.licenses.length === 0 || !info.holder)) {
    const parentInfo = await resolvePom(info.parent.g, info.parent.a, info.parent.v, depth + 1);
    if (parentInfo) {
      if (info.licenses.length === 0) info.licenses = parentInfo.licenses;
      if (!info.holder) info.holder = parentInfo.holder;
      if (!info.url) info.url = parentInfo.url;
    }
  }
  return info;
}

async function run(depsFile) {
  const artifacts = new Map();
  for (const match of fs.readFileSync(depsFile, 'utf8').matchAll(COORD_PATTERN)) {
    const [, g, a, v] = match;
    if (g === 'host.exp.exponent' || g.startsWith('expo.modules') || g === 'project') continue;
    if (/\.(kt|kts|java|gradle|xml|json)$/i.test(g) || !/^[A-Za-z]/.test(a)) continue;
    const key = `${g}:${a}`;
    const prev = artifacts.get(key);
    if (!prev || v.localeCompare(prev, undefined, { numeric: true }) > 0) artifacts.set(key, v);
  }

  const queue = [...artifacts.entries()].map(([key, v]) => {
    const [g, a] = key.split(':');
    return { g, a, v };
  });

  const entries = [];
  let cursor = 0;
  let resolvedCount = 0;
  const worker = async () => {
    while (cursor < queue.length) {
      const item = queue[cursor++];
      const info = await resolvePom(item.g, item.a, item.v);
      const lic = info?.licenses?.[0];
      if (lic) resolvedCount += 1;
      const kind = lic ? classifyLicense(lic.name, lic.url) : 'other';
      const holder = info?.holder || item.g;
      entries.push({
        n: `${item.g}:${item.a}`,
        v: item.v,
        l: lic?.name || 'Unknown',
        k: kind,
        c: `Copyright${info?.year ? ' ' + info.year : ''} ${holder}`,
        u: info?.url || lic?.url || '',
      });
    }
  };

  await Promise.all(Array.from({ length: 8 }, worker));
  entries.sort((a, b) => a.n.localeCompare(b.n));

  const output = `// Generiert durch scripts/generate-native-licenses.mjs
export interface GeneratedNativeLicense {
  n: string;
  v: string;
  l: string;
  k: 'apache' | 'mit' | 'bsd3' | 'other';
  c: string;
  u: string;
}

export const GENERATED_NATIVE_LICENSES: GeneratedNativeLicense[] = ${JSON.stringify(entries)};
`;
  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, output);
  console.log(`Native Lizenzen erfasst: ${entries.length} Pakete (${resolvedCount} mit POM-Lizenz).`);
}

if (process.argv[2]) await run(process.argv[2]);
