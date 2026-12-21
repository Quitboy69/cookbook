// Baut die Desktop-Version des Cockpits als einzelne Programmdatei (Node.js "Single Executable Application").
//
//   npm run build:exe                 -> dist/Agentur-Cockpit-Windows.zip  (Agentur-Cockpit.exe + LIESMICH.txt)
//   node scripts/build-exe.mjs --linux -> dist/agentur-cockpit-linux       (zum Testen unter Linux)
//   node scripts/build-exe.mjs --all   -> beides
//
// Ablauf: Quellcode mit esbuild zu einer Datei buendeln -> mit Node in einen "SEA-Blob" packen
// (inkl. CSS/JS aus public/) -> offizielle node.exe laden (Pruefsumme wird kontrolliert) ->
// Icon und Versionsinfo setzen -> Blob einspritzen.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { build } from 'esbuild';
import postject from 'postject';
import * as ResEdit from 'resedit';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NODE_VERSION = process.env.SEA_NODE_VERSION || 'v22.24.0';
const DIST = path.join(ROOT, 'dist');
const CACHE = path.join(DIST, 'cache', NODE_VERSION);
const BUILD = path.join(DIST, 'build');
const FUSE = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2';
const ASSETS = fs.readdirSync(path.join(ROOT, 'public')).filter((f) => !f.startsWith('.')).sort(); // alles aus public/ kommt mit ins Programm
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

const args = process.argv.slice(2);
const targets = args.includes('--all') ? ['win', 'linux'] : args.includes('--linux') ? ['linux'] : ['win'];

const step = (msg) => console.log(`\n▸ ${msg}`);

async function download(url, file) {
  if (fs.existsSync(file)) return file;
  console.log(`  lade ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.part`, Buffer.from(await res.arrayBuffer()));
  fs.renameSync(`${file}.part`, file);
  return file;
}

let sums = null;
async function verify(file, name) {
  if (!sums) {
    const sumsFile = await download(`https://nodejs.org/dist/${NODE_VERSION}/SHASUMS256.txt`, path.join(CACHE, 'SHASUMS256.txt'));
    sums = fs.readFileSync(sumsFile, 'utf8');
  }
  const line = sums.split('\n').find((l) => l.trim().endsWith(`  ${name}`));
  if (!line) throw new Error(`Keine Pruefsumme fuer ${name}`);
  const expected = line.split(/\s+/)[0];
  const actual = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  if (actual !== expected) {
    fs.rmSync(file);
    throw new Error(`Pruefsumme falsch fuer ${name} – Download geloescht, bitte erneut versuchen.`);
  }
  console.log(`  ✔ Pruefsumme ok: ${name}`);
}

async function windowsNode() {
  const file = await download(`https://nodejs.org/dist/${NODE_VERSION}/win-x64/node.exe`, path.join(CACHE, 'win-x64', 'node.exe'));
  await verify(file, 'win-x64/node.exe');
  return file;
}

async function linuxNode() {
  const name = `node-${NODE_VERSION}-linux-x64.tar.xz`;
  const archive = await download(`https://nodejs.org/dist/${NODE_VERSION}/${name}`, path.join(CACHE, name));
  await verify(archive, name);
  const bin = path.join(CACHE, `node-${NODE_VERSION}-linux-x64`, 'bin', 'node');
  if (!fs.existsSync(bin)) execFileSync('tar', ['-xJf', archive, '-C', CACHE, `node-${NODE_VERSION}-linux-x64/bin/node`]);
  return bin;
}

/** Node-Programm, das den Blob erzeugt – muss exakt dieselbe Version wie die Ziel-exe sein. */
async function blobGenerator() {
  if (process.version === NODE_VERSION) return process.execPath;
  if (process.platform === 'linux' && process.arch === 'x64') return linuxNode();
  if (process.platform === 'win32' && process.arch === 'x64') return windowsNode();
  throw new Error(`Bitte mit Node ${NODE_VERSION} ausfuehren (gerade: ${process.version}).`);
}

async function bundle() {
  step('Quellcode buendeln (esbuild)');
  fs.mkdirSync(BUILD, { recursive: true });
  const outfile = path.join(BUILD, 'cockpit.cjs');
  await build({
    entryPoints: [path.join(ROOT, 'src', 'desktop.js')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    outfile,
    legalComments: 'none',
    logLevel: 'warning',
    logOverride: { 'empty-import-meta': 'silent' },
  });
  console.log(`  ✔ ${path.relative(ROOT, outfile)} (${(fs.statSync(outfile).size / 1024).toFixed(0)} KB)`);
  return outfile;
}

async function makeBlob(main) {
  step(`SEA-Blob erzeugen (Node ${NODE_VERSION})`);
  const blob = path.join(BUILD, 'sea-prep.blob');
  const seaConfig = {
    main,
    output: blob,
    disableExperimentalSEAWarning: true,
    useSnapshot: false,
    useCodeCache: false, // noetig, damit der Blob auch fuer Windows taugt
    assets: Object.fromEntries(ASSETS.map((a) => [a, path.join(ROOT, 'public', a)])),
  };
  const cfg = path.join(BUILD, 'sea-config.json');
  fs.writeFileSync(cfg, JSON.stringify(seaConfig, null, 2));
  execFileSync(await blobGenerator(), ['--experimental-sea-config', cfg], { stdio: 'inherit' });
  return fs.readFileSync(blob);
}

/** Icon, Versionsinfo; alte Signatur entfernen (sie waere nach dem Einspritzen ohnehin ungueltig). */
function brandWindowsExe(nodeExe) {
  const exe = ResEdit.NtExecutable.from(fs.readFileSync(nodeExe), { ignoreCert: true });
  const res = ResEdit.NtExecutableResource.from(exe);

  const ico = ResEdit.Data.IconFile.from(fs.readFileSync(path.join(ROOT, 'desktop', 'icon.ico')));
  for (const group of ResEdit.Resource.IconGroupEntry.fromEntries(res.entries)) {
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, group.id, group.lang, ico.icons.map((i) => i.data));
  }

  const [vi] = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
  const lang = vi.getAllLanguagesForStringValues()[0] || { lang: 1033, codepage: 1200 };
  const [a = 0, b = 0, c = 0] = pkg.version.split('.').map(Number);
  vi.setStringValues(lang, {
    FileDescription: 'Agentur-Cockpit',
    ProductName: 'Agentur-Cockpit',
    CompanyName: 'Agentur-Cockpit',
    InternalName: 'Agentur-Cockpit',
    OriginalFilename: 'Agentur-Cockpit.exe',
    FileVersion: pkg.version,
    ProductVersion: pkg.version,
    LegalCopyright: `Enthält Node.js ${NODE_VERSION} (MIT-Lizenz)`,
  });
  vi.setFileVersion(a, b, c, 0, lang.lang);
  vi.setProductVersion(a, b, c, 0, lang.lang);
  vi.outputToResourceEntries(res.entries);
  // allowShrink: Ressourcen-Abschnitt passend verkleinern (unser Icon ist kleiner als das von Node).
  // Sonst passen Datei- und Speichergroesse nicht zusammen und das Einspritzen beschaedigt die exe.
  res.outputResource(exe, false, true);
  return Buffer.from(exe.generate());
}

// --- Minimaler ZIP-Schreiber (Deflate), damit kein Zusatzprogramm noetig ist ---
function zip(file, entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const compressed = zlib.deflateRawSync(data, { level: 9 });
    const crc = zlib.crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8-Dateinamen
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    locals.push(local, nameBuf, compressed);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + compressed.length;
  }
  const centralSize = centrals.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  fs.writeFileSync(file, Buffer.concat([...locals, ...centrals, end]));
}

const README_WIN = `Agentur-Cockpit ${pkg.version} – Desktop-Version für Windows
=========================================================

START
1. "Agentur-Cockpit.exe" auf den Desktop ziehen und doppelklicken.
2. Erscheint "Der Computer wurde durch Windows geschützt":
   auf "Weitere Informationen" klicken, dann "Trotzdem ausführen".
   (Das kommt, weil die exe nicht mit einem kostenpflichtigen Zertifikat signiert ist.)
3. Ein schwarzes Fenster öffnet sich und das Cockpit erscheint im Browser.
   Beim ersten Start legst du dein Passwort fest.
4. Das schwarze Fenster offen lassen, solange du arbeitest.
   Fenster schließen = Cockpit beenden.

DEINE DATEN
   C:\\Users\\<dein Name>\\Agentur-Cockpit\\daten
   Dort liegt auch jeden Tag eine automatische Sicherung (Ordner "backups").
   Update: neue exe einfach über die alte kopieren – deine Daten bleiben.

NEU IN 0.8 (Cockpit als App auf iPhone 14/15 und Mac)
   Läuft das Cockpit online (eigene Adresse mit https), legst du es auf dem iPhone über Safari →
   Teilen → "Zum Home-Bildschirm" als App mit eigenem Symbol ab. Unten eine Tab-Leiste (Start,
   Kunden, Leads, Workflows, Mehr), nichts unter Notch/Dynamic Island/Home-Leiste, kein Zoom beim
   Antippen von Feldern, Querformat. Website-Vorschau mit "← Cockpit"-Knopf. Die Kunden-App
   deiner Betriebe bleibt unverändert.

NEU IN 0.7 (Komplett-Check: jede Seite, jeder Link, jeder Button geprüft)
   Alle 65 Seiten und jeder Button wurden im echten Browser durchgeklickt und geprüft.
   Handy-Ansicht: nichts ragt mehr über den Rand, Menü als wischbare Leiste, breite
   Tabellen scrollen in ihrer Karte. Langsame Aktionen (Firmensuche, Website-Check, KI)
   zeigen eine Ladeanzeige, Buttons sind gegen Doppelklick gesperrt. Saubere Fehlerseiten
   statt nackter Text. IT-Inventar: Absturz ohne Kunde behoben. Termin-Quelle auf Deutsch.

NEU IN 0.6 (Kunden-App: eine App für alle deine Firmen)
   Beim Kunden auf "Zugangsdaten erzeugen" klicken – das Cockpit schreibt Benutzername und
   Passwort. Der Betrieb meldet sich unter <deine Adresse>/app an und stellt dort selbst
   freie Zeiten, Urlaub, Leistungen und Termine ein und beantwortet Anfragen. Ist keine
   Zahlung bestätigt, sperren sich App und Online-Buchung von selbst.
   Wichtig: Die App läuft dort, wo das Cockpit läuft. Damit sich Betriebe von außen anmelden
   können, muss das Cockpit online erreichbar sein (siehe README).

NEU IN 0.5 (Automations-Dashboard: ein Dashboard, in jede Firma einsteigen)
   Automationen → Firma wählen → Workflows als verbundene Bausteine bauen: selbst, per
   Vorlage oder in einem Satz mit dem KI-Assistenten. Dazu Ausführungsverlauf, Status,
   Verbindungen, Webhooks und Statistik je Firma. Eingeschaltete Workflows laufen von
   selbst bei jeder Anfrage, jeder Buchung und jedem Storno.

NEU IN 0.4 (alles aus dem Businessplan, neues dunkles Design – umschaltbar mit ◐ unten links)
   Leistungen & Preise, Angebote, Kunden-Websites und Demo-Websites, Anfragen-Automation,
   Automationen mit Webhooks, Social Media, Kalender, Aufgaben & IT-Service, Kunden-Portal,
   Finanzen mit Budget und Planrechner, Agentur-Landingpage mit Gratis-Website-Check.

WICHTIG
   Lead-Suche, Website-Check, Angebote, Kunden, Abos, Rechnungen, Aufgaben und alle
   Auswertungen laufen komplett auf deinem PC.
   Alles, was deine Kunden und deren Kundschaft aufrufen (Buchungsbots, Kunden-Websites,
   Kontaktformulare, Kunden-Portal, Webhooks, Agentur-Landingpage), ist aber nur erreichbar,
   solange das Cockpit online läuft. Für echte zahlende Kunden: siehe README,
   Abschnitt "Kostenlos oder sehr günstig online bringen".

Einstellungen (KI-Schlüssel, E-Mail, Online-Adresse) findest du im Cockpit unter "Einstellungen".
Enthält Node.js ${NODE_VERSION} (MIT-Lizenz, https://nodejs.org).
`.replace(/\n/g, '\r\n');

async function buildWindows(blob) {
  step('Windows-exe bauen');
  const exeFile = path.join(DIST, 'Agentur-Cockpit.exe');
  fs.writeFileSync(exeFile, brandWindowsExe(await windowsNode()));
  console.log('  ✔ Icon und Versionsinfo gesetzt');
  await postject.inject(exeFile, 'NODE_SEA_BLOB', blob, { sentinelFuse: FUSE });
  console.log(`  ✔ ${path.relative(ROOT, exeFile)} (${(fs.statSync(exeFile).size / 1048576).toFixed(1)} MB)`);
  step('ZIP packen');
  const zipFile = path.join(DIST, 'Agentur-Cockpit-Windows.zip');
  zip(zipFile, [
    { name: 'Agentur-Cockpit.exe', data: fs.readFileSync(exeFile) },
    { name: 'LIESMICH.txt', data: Buffer.from(README_WIN, 'utf8') },
  ]);
  console.log(`  ✔ ${path.relative(ROOT, zipFile)} (${(fs.statSync(zipFile).size / 1048576).toFixed(1)} MB)`);
}

async function buildLinux(blob) {
  step('Linux-Programm bauen');
  const out = path.join(DIST, 'agentur-cockpit-linux');
  fs.copyFileSync(await linuxNode(), out);
  fs.chmodSync(out, 0o755);
  await postject.inject(out, 'NODE_SEA_BLOB', blob, { sentinelFuse: FUSE });
  console.log(`  ✔ ${path.relative(ROOT, out)} (${(fs.statSync(out).size / 1048576).toFixed(1)} MB)`);
}

const main = await bundle();
const blob = await makeBlob(main);
if (targets.includes('win')) await buildWindows(blob);
if (targets.includes('linux')) await buildLinux(blob);
console.log('\nFertig.');
