// Baut das Mac-Programm (nur auf einem Mac mit Xcode, siehe .github/workflows/agentur-cockpit-mac.yml):
//
//   node mac/bauen.mjs                -> dist/Agentur-Cockpit.app und dist/Agentur-Cockpit-Mac.dmg
//   node mac/bauen.mjs --nur-pruefen  -> nur die Swift-Quellen pruefen
//   node mac/bauen.mjs --ohne-dmg     -> ohne Installationsdatei
//
// Im Paket liegen das Programm (Swift), der Server aus src/ und public/, das offizielle Node.js und cloudflared.
// Beides wird geladen und gegen die veroeffentlichten Pruefsummen geprueft.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RELEASE, TOOL_FILES, TOOL_VERSION } from '../src/lib/cloudflared.js';
import { WORDS } from '../src/i18n/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const DIST = path.join(ROOT, 'dist');
const NODE = 'v22.24.0';
const CACHE = path.join(DIST, 'cache');
const WORK = path.join(DIST, 'mac');
const APP = path.join(DIST, 'Agentur-Cockpit.app');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const NAME = 'Agentur-Cockpit';
const has = (arg) => process.argv.includes(arg);

/** Texte, mit denen macOS um Erlaubnis fragt, und der Eintrag im Dienste-Menue */
const ASK = {
  NSMicrophoneUsageDescription: 'Damit du Gesprächsnotizen sprechen kannst. Die Aufnahme bleibt auf diesem Mac.',
  NSSpeechRecognitionUsageDescription: 'Damit aus deiner gesprochenen Notiz Text wird. Das geschieht auf diesem Mac.',
  NSDownloadsFolderUsageDescription: 'Damit Rechnungen, Listen und QR-Codes im Ordner „Downloads“ gespeichert werden können.',
  NSLocalNetworkUsageDescription: 'Damit du das Cockpit am Handy im selben WLAN öffnen kannst.',
};
const SERVICE = 'Im Agentur-Cockpit als Lead anlegen';

const step = (text) => console.log(`\n▸ ${text}`);
const run = (cmd, args, options = {}) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', maxBuffer: 1 << 26, ...options });
const sha = (data) => createHash('sha256').update(data).digest('hex');
const size = (file) => `${(fs.statSync(file).size / 1048576).toFixed(1)} MB`;

// ---------------------------------------------------------------- Swift
const SOURCES = fs.readdirSync(path.join(HERE, 'Sources')).filter((f) => f.endsWith('.swift')).sort().map((f) => path.join(HERE, 'Sources', f));
const ARCH = process.arch === 'arm64' ? 'arm64' : 'x86_64';
const FLAGS = ['-swift-version', '5', '-default-isolation', 'MainActor', '-module-name', 'AgenturCockpit', '-target', `${ARCH}-apple-macos14.0`];

function check() {
  step(`Swift pruefen (${SOURCES.length} Dateien)`);
  execFileSync('swiftc', ['-typecheck', ...FLAGS, ...SOURCES], { stdio: 'inherit' });
  console.log('  ✔ keine Fehler');
}

function compile() {
  step('Programm uebersetzen');
  const out = path.join(WORK, NAME);
  // FoundationModels gibt es erst ab macOS 26: schwach binden, damit das Programm auch ab macOS 14 startet
  execFileSync('swiftc', ['-O', '-whole-module-optimization', ...FLAGS, '-Xlinker', '-weak_framework', '-Xlinker', 'FoundationModels', '-o', out, ...SOURCES], { stdio: 'inherit' });
  run('strip', ['-x', out]);
  console.log(`  ✔ ${NAME} (${size(out)})`);
  return out;
}

// ---------------------------------------------------------------- Node.js und cloudflared
async function load(url, name) {
  const file = path.join(CACHE, name);
  if (fs.existsSync(file)) return file;
  console.log(`  lade ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  fs.mkdirSync(CACHE, { recursive: true });
  fs.writeFileSync(`${file}.part`, Buffer.from(await res.arrayBuffer()));
  fs.renameSync(`${file}.part`, file);
  return file;
}

async function node() {
  const name = `node-${NODE}-darwin-arm64.tar.gz`;
  const base = `https://nodejs.org/dist/${NODE}/`;
  const file = await load(base + name, name);
  const sums = fs.readFileSync(await load(`${base}SHASUMS256.txt`, `SHASUMS256-${NODE}.txt`), 'utf8');
  const expected = sums.split('\n').find((l) => l.endsWith(`  ${name}`))?.split(/\s+/)[0];
  if (!expected || sha(fs.readFileSync(file)) !== expected) { fs.rmSync(file); throw new Error(`Pruefsumme falsch: ${name}`); }
  const inside = `node-${NODE}-darwin-arm64`;
  run('tar', ['-xzf', file, '-C', WORK, `${inside}/bin/node`, `${inside}/LICENSE`]);
  console.log(`  ✔ Node.js ${NODE}, Pruefsumme stimmt`);
  return { program: path.join(WORK, inside, 'bin/node'), license: path.join(WORK, inside, 'LICENSE') };
}

async function cloudflared() {
  const { file: name, sha256 } = TOOL_FILES['darwin-arm64'];
  const file = await load(RELEASE + name, `${TOOL_VERSION}-${name}`);
  run('tar', ['-xzf', file, '-C', WORK, 'cloudflared']);
  const program = path.join(WORK, 'cloudflared');
  if (sha(fs.readFileSync(program)) !== sha256) { fs.rmSync(file); throw new Error(`Pruefsumme falsch: ${name}`); }
  const license = await load(`https://raw.githubusercontent.com/cloudflare/cloudflared/${TOOL_VERSION}/LICENSE`, `cloudflared-${TOOL_VERSION}-LICENSE`);
  console.log(`  ✔ cloudflared ${TOOL_VERSION}, Pruefsumme stimmt`);
  return { program, license };
}

// ---------------------------------------------------------------- Texte und Info.plist
/** Deutsche Texte aus den Swift-Quellen: T("…") */
export function swiftTexts() {
  const found = new Set([...Object.values(ASK), SERVICE]);
  for (const file of SOURCES) {
    for (const [, text] of fs.readFileSync(file, 'utf8').matchAll(/\bT\("((?:[^"\\]|\\.)*)"/g)) found.add(JSON.parse(`"${text}"`));
  }
  return [...found];
}

const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const plist = (v) => (v === true ? '<true/>' : v === false ? '<false/>' : Array.isArray(v) ? `<array>${v.map(plist).join('')}</array>`
  : v && typeof v === 'object' ? `<dict>${Object.entries(v).map(([k, x]) => `<key>${xml(k)}</key>${plist(x)}`).join('\n')}</dict>` : `<string>${xml(v)}</string>`);

function info(extra) {
  const values = {
    CFBundleIdentifier: 'com.vollgebucht.cockpit',
    CFBundleName: NAME,
    CFBundleDisplayName: NAME,
    CFBundleExecutable: NAME,
    CFBundlePackageType: 'APPL',
    CFBundleInfoDictionaryVersion: '6.0',
    CFBundleShortVersionString: pkg.version,
    CFBundleVersion: pkg.version,
    CFBundleIconFile: 'AppIcon',
    CFBundleDevelopmentRegion: 'de',
    CFBundleLocalizations: ['de', 'en', 'tr', 'hr'],
    LSMinimumSystemVersion: '14.0',
    LSApplicationCategoryType: 'public.app-category.business',
    NSPrincipalClass: 'NSApplication',
    NSHighResolutionCapable: true,
    NSSupportsAutomaticTermination: false,
    NSSupportsSuddenTermination: false,
    NSHumanReadableCopyright: `Enthält Node.js ${NODE} (MIT-Lizenz) und cloudflared ${TOOL_VERSION} (Apache-Lizenz 2.0)`,
    NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
    ...ASK,
    CFBundleDocumentTypes: [{ CFBundleTypeName: 'Foto oder PDF', CFBundleTypeRole: 'Viewer', LSHandlerRank: 'Alternate', LSItemContentTypes: ['public.image', 'com.adobe.pdf'] }],
    NSServices: [{ NSMenuItem: { default: SERVICE }, NSMessage: 'leadAnlegen', NSPortName: NAME, NSSendTypes: ['NSStringPboardType'], NSRequiredContext: {} }],
    ...extra,
  };
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">${plist(values)}</plist>\n`;
}

/** Uebersetzungen fuer das Programm und fuer die Fragen von macOS */
function languages(resources) {
  const texts = swiftTexts();
  const out = Object.fromEntries(Object.entries(WORDS).filter(([code]) => ['en', 'tr', 'bs'].includes(code)).map(([code, words]) => [code, Object.fromEntries(texts.filter((t) => words[t]).map((t) => [t, words[t]]))]));
  fs.writeFileSync(path.join(resources, 'texte.json'), JSON.stringify(out));
  for (const [folder, code] of [['de', 'de'], ['en', 'en'], ['tr', 'tr'], ['hr', 'bs']]) {
    const dir = path.join(resources, `${folder}.lproj`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'InfoPlist.strings'), Object.entries(ASK).map(([k, t]) => `${k} = ${JSON.stringify(out[code]?.[t] || t)};\n`).join(''));
    fs.writeFileSync(path.join(dir, 'ServicesMenu.strings'), `${JSON.stringify(SERVICE)} = ${JSON.stringify(out[code]?.[SERVICE] || SERVICE)};\n`);
  }
}

// ---------------------------------------------------------------- Paket
async function bundle() {
  step('Beigaben laden');
  const parts = { node: await node(), cloudflared: await cloudflared() };
  const program = compile();

  step('Paket zusammenstellen');
  fs.rmSync(APP, { recursive: true, force: true });
  const inside = (...p) => path.join(APP, 'Contents', ...p);
  for (const dir of ['MacOS', 'Helpers', 'Resources/server', 'Resources/Lizenzen']) fs.mkdirSync(inside(dir), { recursive: true });
  fs.copyFileSync(program, inside('MacOS', NAME));
  for (const [name, part] of Object.entries(parts)) {
    fs.copyFileSync(part.program, inside('Helpers', name));
    fs.chmodSync(inside('Helpers', name), 0o755);
    fs.copyFileSync(part.license, inside('Resources/Lizenzen', `${name}.txt`));
  }
  for (const part of ['src', 'public', 'package.json']) fs.cpSync(path.join(ROOT, part), inside('Resources/server', part), { recursive: true });
  fs.cpSync(path.join(ROOT, 'node_modules/nodemailer'), inside('Resources/server/node_modules/nodemailer'), { recursive: true });
  languages(inside('Resources'));

  run(program, ['--zeichnen', WORK]);
  run('iconutil', ['-c', 'icns', path.join(WORK, 'Symbol.iconset'), '-o', inside('Resources/AppIcon.icns')]);
  fs.writeFileSync(inside('Info.plist'), info({}));
  fs.writeFileSync(inside('PkgInfo'), 'APPL????');
  run('plutil', ['-lint', inside('Info.plist')]);

  // Node.js und cloudflared behalten die Unterschrift ihrer Hersteller, das Paket selbst bekommt eine ohne Zertifikat
  run('codesign', ['--force', '--sign', '-', '--identifier', 'com.vollgebucht.cockpit', APP]);
  execFileSync('codesign', ['--verify', '--deep', '--strict', '--verbose=1', APP], { stdio: 'inherit' });
  console.log(`  ✔ ${path.relative(ROOT, APP)}`);
}

function dmg() {
  step('Installationsdatei bauen');
  const file = path.join(DIST, `${NAME}-Mac.dmg`);
  fs.rmSync(file, { force: true });
  const settings = path.join(WORK, 'dmg.py');
  fs.writeFileSync(settings, `
files = [${JSON.stringify(APP)}]
symlinks = {'Programme': '/Applications'}
icon = ${JSON.stringify(path.join(APP, 'Contents/Resources/AppIcon.icns'))}
background = ${JSON.stringify(path.join(WORK, 'fenster.png'))}
format = 'ULMO'
window_rect = ((240, 180), (660, 448))
icon_size = 112
text_size = 13
icon_locations = {'${NAME}.app': (180, 204), 'Programme': (480, 204)}
show_status_bar = False
show_toolbar = False
show_pathbar = False
show_sidebar = False
`);
  execFileSync('dmgbuild', ['-s', settings, NAME, file], { stdio: 'inherit' });
  run('codesign', ['--force', '--sign', '-', file]);
  console.log(`  ✔ ${path.relative(ROOT, file)} (${size(file)})`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.platform !== 'darwin') throw new Error('Das Mac-Programm laesst sich nur auf einem Mac bauen.');
  if (has('--nur-pruefen')) check();
  else {
    fs.rmSync(WORK, { recursive: true, force: true });
    fs.mkdirSync(WORK, { recursive: true });
    await bundle();
    if (!has('--ohne-dmg')) dmg();
    console.log('\nFertig.');
  }
}
