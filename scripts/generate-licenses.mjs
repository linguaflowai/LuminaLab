// Erzeugt src/legal/generatedLicenses.ts aus dem tatsaechlichen Produktions-Abhaengigkeitsbaum (node_modules).
// Aufruf im Workflow nach "npm install": node scripts/generate-licenses.mjs
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const OUT = path.join(root, 'src', 'legal', 'generatedLicenses.ts');
const MAX_TEXT = 40000;

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const rootPkg = readJson(path.join(root, 'package.json'));

const findPkgDir = (name, fromDir) => {
  let dir = fromDir;
  for (;;) {
    const cand = path.join(dir, 'node_modules', name);
    if (fs.existsSync(path.join(cand, 'package.json'))) return cand;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
};

const licenseOf = (pkg) => {
  if (typeof pkg.license === 'string') return pkg.license;
  if (pkg.license && typeof pkg.license.type === 'string') return pkg.license.type;
  if (Array.isArray(pkg.licenses)) {
    return pkg.licenses.map((l) => (typeof l === 'string' ? l : l.type)).filter(Boolean).join(' OR ');
  }
  return 'UNKNOWN';
};

const urlOf = (pkg) => {
  let u = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url || pkg.homepage || '';
  u = String(u).replace(/^git\+/, '').replace(/^git:\/\//, 'https://').replace(/\.git$/, '');
  if (/^github:/.test(u)) u = `https://github.com/${u.slice(7)}`;
  if (/^[\w.-]+\/[\w.-]+$/.test(u)) u = `https://github.com/${u}`;
  return u;
};

const authorOf = (pkg) =>
  typeof pkg.author === 'string' ? pkg.author.replace(/\s*[<(].*$/, '') : pkg.author?.name || '';

const readTextFiles = (dir) => {
  let files = [];
  try {
    files = fs.readdirSync(dir);
  } catch {
    return '';
  }
  const pick = (re) => files.filter((f) => re.test(f)).sort();
  const main = [...pick(/^licen[sc]e(\.|$)/i), ...pick(/^copying(\.|$)/i)];
  const notice = pick(/^notice(\.|$)/i);
  const parts = [];
  for (const f of [...main.slice(0, 1), ...notice.slice(0, 1)]) {
    const full = path.join(dir, f);
    try {
      if (fs.statSync(full).isFile()) parts.push(fs.readFileSync(full, 'utf8').trim());
    } catch {
      // Datei nicht lesbar
    }
  }
  return parts.join('\n\n----- NOTICE -----\n\n').slice(0, MAX_TEXT);
};

const MIT_BODY =
  'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.';

const BSD3_BODY =
  'Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:\n\n1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.\n\n2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.\n\n3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.\n\nTHIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.';

const UNLICENSE_TEXT =
  'This is free and unencumbered software released into the public domain.\n\nAnyone is free to copy, modify, publish, use, compile, sell, or distribute this software, either in source code form or as a compiled binary, for any purpose, commercial or non-commercial, and by any means.\n\nIn jurisdictions that recognize copyright laws, the author or authors of this software dedicate any and all copyright interest in the software to the public domain. We make this dedication for the benefit of the public at large and to the detriment of our heirs and successors. We intend this dedication to be an overt act of relinquishment in perpetuity of all present and future rights to this software under copyright law.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.\n\nFor more information, please refer to <https://unlicense.org>';

// Bei "A OR B" eine der Lizenzen waehlen (MIT bevorzugt)
const chooseSpdx = (license) => {
  const parts = license.replace(/[()]/g, '').split(/\s+OR\s+/i).map((x) => x.trim());
  for (const pref of ['MIT', 'BSD-3-Clause', 'Unlicense', 'Apache-2.0']) {
    const hit = parts.find((x) => x.toLowerCase() === pref.toLowerCase());
    if (hit) return hit;
  }
  return parts[0];
};

// Von Hand an den Quell-Repositories geprueft (Pakete ohne eigene Lizenzdatei)
const OVERRIDES = {
  '@react-native/debugger-frontend': () =>
    `BSD 3-Clause License\n\nCopyright (c) Meta Platforms, Inc. and affiliates.\nCopyright 2014 The Chromium Authors.\n\nBasiert auf Chrome DevTools (ChromeDevTools/devtools-frontend).\n\n${BSD3_BODY.replace('the copyright holder', 'Google LLC')}`,
  'fb-dotslash': () =>
    `Lizenziert unter MIT und Apache-2.0 (Wahlmoeglichkeit). Hier angegeben: MIT.\n\nMIT License\n\nCopyright (c) Meta Platforms, Inc. and affiliates.\n\n${MIT_BODY}`,
  'stream-buffers': () => `node-stream-buffer von Sam Day\n\n${UNLICENSE_TEXT}`,
};

// Standardtext, wenn das Paket keine Lizenzdatei mitbringt
const fallbackText = (pkg, license) => {
  if (OVERRIDES[pkg.name]) return OVERRIDES[pkg.name]();
  const spdx = chooseSpdx(license);
  const cr = copyrightOf('', pkg) || `Copyright (c) ${pkg.name} contributors`;
  if (/^MIT$/i.test(spdx)) return `MIT License\n\n${cr}\n\n${MIT_BODY}`;
  if (/^BSD-3-Clause$/i.test(spdx)) return `BSD 3-Clause License\n\n${cr}\n\n${BSD3_BODY}`;
  if (/^Unlicense$/i.test(spdx)) return UNLICENSE_TEXT;
  return null;
};

const copyrightOf = (text, pkg) => {
  const m = text.split(/\r?\n/).find((l) => /^\s*(copyright|\(c\)|©)/i.test(l));
  if (m) return m.trim();
  const a = authorOf(pkg);
  return a ? `Copyright (c) ${a}` : '';
};

const packages = new Map();
const queue = [];
const enqueue = (name, fromDir) => {
  const dir = findPkgDir(name, fromDir);
  if (dir && !packages.has(dir)) {
    packages.set(dir, null);
    queue.push(dir);
  }
};

for (const name of Object.keys(rootPkg.dependencies || {})) enqueue(name, root);

while (queue.length) {
  const dir = queue.shift();
  let pkg;
  try {
    pkg = readJson(path.join(dir, 'package.json'));
  } catch {
    continue;
  }
  const deps = { ...(pkg.dependencies || {}), ...(pkg.optionalDependencies || {}) };
  for (const name of Object.keys(deps)) enqueue(name, dir);
  packages.set(dir, pkg);
}

const texts = [];
const textIndex = new Map();
const entries = [];
const missing = [];

for (const [dir, pkg] of packages) {
  if (!pkg || !pkg.name) continue;
  const license = licenseOf(pkg);
  let text = readTextFiles(dir);
  if (!text) {
    const fb = fallbackText(pkg, license);
    if (fb) {
      text = fb;
    } else {
      text = `${license}\n\n${urlOf(pkg)}`;
      missing.push(`${pkg.name}@${pkg.version} (${license})`);
    }
  }
  let ti = textIndex.get(text);
  if (ti === undefined) {
    ti = texts.length;
    texts.push(text);
    textIndex.set(text, ti);
  }
  entries.push({ n: pkg.name, v: pkg.version || '', l: license, c: copyrightOf(text, pkg), u: urlOf(pkg), t: ti });
}

entries.sort((a, b) => a.n.localeCompare(b.n) || a.v.localeCompare(b.v));

const out = `// Automatisch erzeugt von scripts/generate-licenses.mjs. Nicht von Hand aendern.
export interface GeneratedLicense {
  n: string;
  v: string;
  l: string;
  c: string;
  u: string;
  t: number;
}

export const GENERATED_LICENSES_AT: string | null = ${JSON.stringify(new Date().toISOString())};
export const GENERATED_LICENSE_TEXTS: string[] = ${JSON.stringify(texts)};
export const GENERATED_LICENSES: GeneratedLicense[] = ${JSON.stringify(entries)};
`;
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, out);
console.log(`Lizenzen erfasst: ${entries.length} Pakete, ${texts.length} verschiedene Texte.`);
if (missing.length) console.log(`::warning::Ohne Lizenzdatei (nur Kurzangabe): ${missing.join(', ')}`);
