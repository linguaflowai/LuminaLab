// Erzeugt src/legal/generatedNativeLicenses.ts aus der Gradle-Abhaengigkeitsliste.
// Lizenz und Rechteinhaber stammen aus den POM-Dateien der Pakete (Google Maven / Maven Central).
// Aufruf im Workflow: node scripts/generate-native-licenses.mjs android-deps.txt
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.join(process.cwd(), 'src', 'legal', 'generatedNativeLicenses.ts');
const REPOS = ['https://dl.google.com/dl/android/maven2', 'https://repo1.maven.org/maven2'];
const COORD = /([A-Za-z0-9_.-]+):([A-Za-z0-9_.-]+):([0-9][A-Za-z0-9_.+-]*)/g;

export const kindOf = (name, url) => {
  const s = `${name} ${url}`.toLowerCase();
  if (/apache/.test(s)) return 'apache';
  if (/(^|[^a-z])mit([^a-z]|$)/.test(s)) return 'mit';
  if (/bsd/.test(s)) return 'bsd3';
  return 'other';
};

const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
  return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, '').replace(/\s+/g, ' ').trim() : '';
};

export const parsePom = (xml) => {
  const licenses = [];
  const block = xml.match(/<licenses>([\s\S]*?)<\/licenses>/);
  if (block) {
    for (const m of block[1].matchAll(/<license>([\s\S]*?)<\/license>/g)) {
      licenses.push({ name: tag(m[1], 'name'), url: tag(m[1], 'url') });
    }
  }
  const org = xml.match(/<organization>([\s\S]*?)<\/organization>/);
  const dev = xml.match(/<developer>([\s\S]*?)<\/developer>/);
  const scm = xml.match(/<scm>([\s\S]*?)<\/scm>/);
  const parent = xml.match(/<parent>([\s\S]*?)<\/parent>/);
  const noParent = xml.replace(/<parent>[\s\S]*?<\/parent>/, '');
  return {
    licenses,
    holder: (org && tag(org[1], 'name')) || (dev && tag(dev[1], 'name')) || '',
    url: tag(noParent, 'url') || (scm && tag(scm[1], 'url')) || '',
    year: tag(noParent, 'inceptionYear'),
    parent: parent
      ? { g: tag(parent[1], 'groupId'), a: tag(parent[1], 'artifactId'), v: tag(parent[1], 'version') }
      : null,
  };
};

const fetchPom = async (g, a, v) => {
  const rel = `${g.replace(/\./g, '/')}/${a}/${v}/${a}-${v}.pom`;
  for (const repo of REPOS) {
    try {
      const res = await fetch(`${repo}/${rel}`, { signal: AbortSignal.timeout(20000) });
      if (res.ok) return await res.text();
    } catch {
      // naechstes Repository
    }
  }
  return null;
};

const resolve = async (g, a, v, depth = 0) => {
  const xml = await fetchPom(g, a, v);
  if (!xml) return null;
  const info = parsePom(xml);
  if (depth < 4 && info.parent && (info.licenses.length === 0 || !info.holder)) {
    const up = await resolve(info.parent.g, info.parent.a, info.parent.v, depth + 1);
    if (up) {
      if (info.licenses.length === 0) info.licenses = up.licenses;
      if (!info.holder) info.holder = up.holder;
      if (!info.url) info.url = up.url;
    }
  }
  return info;
};

const main = async (file) => {
  const found = new Map();
  for (const m of fs.readFileSync(file, 'utf8').matchAll(COORD)) {
    const [, g, a, v] = m;
    if (g === 'host.exp.exponent' || g.startsWith('expo.modules') || g === 'project') continue;
    // Dateiangaben aus Gradle-Meldungen (z. B. Datei.kt:9:24) sind keine Pakete
    if (/\.(kt|kts|java|gradle|xml|json)$/i.test(g) || !/^[A-Za-z]/.test(a)) continue;
    const key = `${g}:${a}`;
    const prev = found.get(key);
    if (!prev || v.localeCompare(prev, undefined, { numeric: true }) > 0) found.set(key, v);
  }
  const list = [...found.entries()].map(([key, v]) => {
    const [g, a] = key.split(':');
    return { g, a, v };
  });
  const out = [];
  const unknown = [];
  let i = 0;
  const worker = async () => {
    while (i < list.length) {
      const it = list[i++];
      const info = await resolve(it.g, it.a, it.v);
      const lic = info?.licenses?.[0];
      const kind = lic ? kindOf(lic.name, lic.url) : 'other';
      if (!lic || kind === 'other') unknown.push(`${it.g}:${it.a}:${it.v} (${lic?.name || 'keine Angabe'})`);
      const holder = info?.holder || it.g;
      out.push({
        n: `${it.g}:${it.a}`,
        v: it.v,
        l: lic?.name || 'Unbekannt',
        k: kind,
        c: `Copyright${info?.year ? ' ' + info.year : ''} ${holder}`,
        u: info?.url || lic?.url || '',
      });
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  out.sort((x, y) => x.n.localeCompare(y.n));
  const ts = `// Automatisch erzeugt von scripts/generate-native-licenses.mjs. Nicht von Hand aendern.
export interface GeneratedNativeLicense {
  n: string;
  v: string;
  l: string;
  k: 'apache' | 'mit' | 'bsd3' | 'other';
  c: string;
  u: string;
}

export const GENERATED_NATIVE_LICENSES: GeneratedNativeLicense[] = ${JSON.stringify(out)};
`;
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, ts);
  console.log(`Native Lizenzen erfasst: ${out.length} Pakete.`);
  if (unknown.length) console.log(`::warning::Lizenzart nicht eindeutig: ${unknown.join(', ')}`);
};

if (process.argv[2]) await main(process.argv[2]);
