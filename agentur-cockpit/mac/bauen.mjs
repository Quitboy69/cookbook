// Baut das Mac-Programm (nur auf einem Mac mit Xcode, siehe .github/workflows/agentur-cockpit-mac.yml):
//
//   node mac/bauen.mjs                -> dist/Agentur-Cockpit.app und dist/Agentur-Cockpit-Mac.dmg
//   node mac/bauen.mjs --nur-pruefen  -> nur die Swift-Quellen pruefen
//   node mac/bauen.mjs --ohne-dmg     -> ohne Installationsdatei
//   node mac/bauen.mjs --chip arm64   -> fuer Apple-Chips, auch wenn dieser Mac einen Intel-Prozessor hat
//
// Im Paket liegen das Programm (Swift), der Server aus src/ und public/, das offizielle Node.js und cloudflared.
// Beides wird geladen und gegen die veroeffentlichten Pruefsummen geprueft.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DIST, NODE, ROOT, copyServer, load, nodeFile, pkg, programTexts, sha, size, step, translations } from '../scripts/packen.mjs';
import { RELEASE, TOOL_FILES, TOOL_VERSION } from '../src/lib/cloudflared.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const has = (arg) => process.argv.includes(arg);
/** arm64 = Apple-Chip, x64 = Intel. Ohne Angabe der Prozessor dieses Macs */
const CPU = has('--chip') ? process.argv[process.argv.indexOf('--chip') + 1] : process.arch;
const FOREIGN = CPU !== process.arch;
const CHIP = `darwin-${CPU}`;
const WORK = path.join(DIST, `mac-${CPU}`);
const APP = path.join(FOREIGN ? WORK : DIST, 'Agentur-Cockpit.app');
const NAME = 'Agentur-Cockpit';

/** Texte, mit denen macOS um Erlaubnis fragt, und der Eintrag im Dienste-Menue */
const ASK = {
  NSMicrophoneUsageDescription: 'Damit du Gesprächsnotizen sprechen kannst. Die Aufnahme bleibt auf diesem Mac.',
  NSSpeechRecognitionUsageDescription: 'Damit aus deiner gesprochenen Notiz Text wird. Das geschieht auf diesem Mac.',
  NSDownloadsFolderUsageDescription: 'Damit Rechnungen, Listen und QR-Codes im Ordner „Downloads“ gespeichert werden können.',
  NSLocalNetworkUsageDescription: 'Damit du das Cockpit am Handy im selben WLAN öffnen kannst.',
};
const SERVICE = 'Im Agentur-Cockpit als Lead anlegen';

const run = (cmd, args, options = {}) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', maxBuffer: 1 << 26, ...options });

// ---------------------------------------------------------------- Swift
const SOURCES = fs.readdirSync(path.join(HERE, 'Sources')).filter((f) => f.endsWith('.swift')).sort().map((f) => path.join(HERE, 'Sources', f));
const flags = (cpu) => ['-swift-version', '5', '-default-isolation', 'MainActor', '-module-name', 'AgenturCockpit', '-target', `${cpu === 'arm64' ? 'arm64' : 'x86_64'}-apple-macos14.0`];

function check() {
  step(`Swift pruefen (${SOURCES.length} Dateien)`);
  execFileSync('swiftc', ['-typecheck', ...flags(CPU), ...SOURCES], { stdio: 'inherit' });
  console.log('  ✔ keine Fehler');
}

function compile(cpu) {
  step(`Programm uebersetzen (${cpu})`);
  const out = path.join(WORK, cpu, NAME);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  // FoundationModels gibt es erst ab macOS 26: schwach binden, damit das Programm auch ab macOS 14 startet
  execFileSync('swiftc', ['-O', '-whole-module-optimization', ...flags(cpu), '-Xlinker', '-weak_framework', '-Xlinker', 'FoundationModels', '-o', out, ...SOURCES], { stdio: 'inherit' });
  run('strip', ['-x', out]);
  console.log(`  ✔ ${NAME} (${size(out)})`);
  return out;
}

// ---------------------------------------------------------------- Node.js und cloudflared
async function node() {
  const inside = `node-${NODE}-${CHIP}`;
  run('tar', ['-xzf', await nodeFile(`${inside}.tar.gz`), '-C', WORK, `${inside}/bin/node`, `${inside}/LICENSE`]);
  return { program: path.join(WORK, inside, 'bin/node'), license: path.join(WORK, inside, 'LICENSE') };
}

async function cloudflared() {
  const { file: name, sha256 } = TOOL_FILES[CHIP];
  const file = await load(RELEASE + name, `${TOOL_VERSION}-${name}`);
  run('tar', ['-xzf', file, '-C', WORK, 'cloudflared']);
  const program = path.join(WORK, 'cloudflared');
  if (sha(fs.readFileSync(program)) !== sha256) { fs.rmSync(file); throw new Error(`Pruefsumme falsch: ${name}`); }
  const license = await load(`https://raw.githubusercontent.com/cloudflare/cloudflared/${TOOL_VERSION}/LICENSE`, `cloudflared-${TOOL_VERSION}-LICENSE`);
  console.log(`  ✔ cloudflared ${TOOL_VERSION}, Pruefsumme stimmt`);
  return { program, license };
}

// ---------------------------------------------------------------- Texte und Info.plist
/** Alle deutschen Texte des Mac-Programms */
export const swiftTexts = () => [...new Set([...Object.values(ASK), SERVICE, ...programTexts(SOURCES)])];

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
  const out = translations(swiftTexts());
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
  const program = compile(CPU);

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
  copyServer(inside('Resources/server'));
  languages(inside('Resources'));

  // Symbol und Fensterbild zeichnet das Programm selbst, dafuer muss es auf diesem Mac laufen
  const ready = path.join(DIST, `mac-${process.arch}`, process.arch, NAME);
  run(FOREIGN ? (fs.existsSync(ready) ? ready : compile(process.arch)) : program, ['--zeichnen', WORK]);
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
  const file = path.join(DIST, `${NAME}-Mac${CPU === 'arm64' ? '' : '-Intel'}.dmg`);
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
