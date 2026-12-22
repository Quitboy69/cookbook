// Gemeinsames Werkzeug fuer mac/bauen.mjs und windows/bauen.mjs: laden, pruefen, Server beilegen, Texte sammeln.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WORDS } from '../src/i18n/index.js';
import { LANGS } from '../src/lib/i18n.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DIST = path.join(ROOT, 'dist');
export const NODE = 'v22.24.0';
export const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const CACHE = path.join(DIST, 'cache');

export const step = (text) => console.log(`\n▸ ${text}`);
export const sha = (data) => createHash('sha256').update(data).digest('hex');
export const size = (file) => `${(fs.statSync(file).size / 1048576).toFixed(1)} MB`;

/** Datei laden und fuer den naechsten Bau aufheben */
export async function load(url, name) {
  const file = path.join(CACHE, name);
  if (fs.existsSync(file)) return file;
  console.log(`  lade ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.part`, Buffer.from(await res.arrayBuffer()));
  fs.renameSync(`${file}.part`, file);
  return file;
}

/** Datei aus der offiziellen Veroeffentlichung von Node.js, gegen deren Pruefsumme verglichen */
export async function nodeFile(name) {
  const base = `https://nodejs.org/dist/${NODE}/`;
  const file = await load(base + name, `${NODE}-${name.replace('/', '-')}`);
  const sums = fs.readFileSync(await load(`${base}SHASUMS256.txt`, `${NODE}-SHASUMS256.txt`), 'utf8');
  const expected = sums.split('\n').find((l) => l.endsWith(`  ${name}`))?.split(/\s+/)[0];
  if (!expected || sha(fs.readFileSync(file)) !== expected) { fs.rmSync(file); throw new Error(`Pruefsumme falsch: ${name}`); }
  console.log(`  ✔ Node.js ${NODE}, Pruefsumme stimmt`);
  return file;
}

/** Der Server, wie er im Programm liegt */
export function copyServer(target) {
  fs.mkdirSync(path.join(target, 'node_modules'), { recursive: true });
  for (const part of ['src', 'public', 'package.json', 'node_modules/nodemailer']) fs.cpSync(path.join(ROOT, part), path.join(target, part), { recursive: true });
}

/** Deutsche Texte aus Swift oder C#: T("…") */
export function programTexts(files) {
  const found = new Set();
  for (const file of files) for (const [, text] of fs.readFileSync(file, 'utf8').matchAll(/\bT\("((?:[^"\\]|\\.)*)"/g)) found.add(JSON.parse(`"${text}"`));
  return [...found];
}

/** { en: { deutsch: englisch }, … } nur fuer die Texte des Programms */
export function translations(texts) {
  return Object.fromEntries(Object.keys(LANGS).filter((code) => LANGS[code].ui && WORDS[code]).map((code) => [code, Object.fromEntries(texts.filter((t) => WORDS[code][t]).map((t) => [t, WORDS[code][t]]))]));
}
