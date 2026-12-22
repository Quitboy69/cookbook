// Baut das Windows-Programm (auf Windows mit .NET SDK und Inno Setup, siehe .github/workflows/agentur-cockpit-windows.yml):
//
//   node windows/bauen.mjs               -> dist/windows/ und dist/Agentur-Cockpit-Windows-Setup.exe
//   node windows/bauen.mjs --ohne-setup  -> nur den Programmordner
//
// Im Ordner liegen das Programm (C#), der Server aus src/ und public/ und die offizielle, von der
// OpenJS Foundation unterschriebene node.exe. cloudflared laedt das Cockpit erst, wenn es gebraucht wird.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DIST, NODE, ROOT, copyServer, load, nodeFile, pkg, programTexts, size, step, translations } from '../scripts/packen.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(DIST, 'windows');
const WORK = path.join(DIST, 'windows-bau');
const SOURCES = fs.readdirSync(path.join(HERE, 'Sources')).map((f) => path.join(HERE, 'Sources', f));
const run = (cmd, args) => execFileSync(cmd, args, { stdio: 'inherit' });

/** Alle deutschen Texte des Windows-Programms */
export const windowsTexts = () => programTexts(SOURCES);

/** Hat Microsoft diese Datei unterschrieben? */
function signedByMicrosoft(file) {
  const ask = `$s = Get-AuthenticodeSignature -LiteralPath '${file.replace(/'/g, "''")}'; "$($s.Status) $($s.SignerCertificate.Subject)"`;
  // Aus der neuen PowerShell heraus gestartet, faende die alte sonst ihre eigenen Module nicht
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toLowerCase() !== 'psmodulepath'));
  const answer = execFileSync('powershell', ['-NoProfile', '-Command', ask], { encoding: 'utf8', env }).trim();
  if (!/^Valid .*O=Microsoft Corporation/.test(answer)) throw new Error(`Unterschrift falsch: ${file}: ${answer}`);
}

async function program() {
  step('Programm uebersetzen');
  fs.rmSync(OUT, { recursive: true, force: true });
  run('dotnet', ['build', path.join(HERE, 'Agentur-Cockpit.csproj'), '-c', 'Release', '-o', OUT, '--nologo', '-v', 'q', `-p:Version=${pkg.version}`, '-p:RestoreLockedMode=true']);
  for (const extra of ['runtimes/win-x86', 'runtimes/win-arm64', 'Microsoft.Web.WebView2.Wpf.dll']) fs.rmSync(path.join(OUT, extra), { recursive: true, force: true });
  fs.writeFileSync(path.join(OUT, 'texte.json'), JSON.stringify(translations(windowsTexts())));

  step('Server beilegen');
  const server = path.join(OUT, 'server');
  copyServer(server);
  fs.copyFileSync(await nodeFile('win-x64/node.exe'), path.join(server, 'node.exe'));
  fs.mkdirSync(path.join(OUT, 'Lizenzen'));
  fs.copyFileSync(await load(`https://raw.githubusercontent.com/nodejs/node/${NODE}/LICENSE`, `${NODE}-LICENSE`), path.join(OUT, 'Lizenzen', 'node.txt'));
  console.log(`  ✔ ${path.relative(ROOT, OUT)}`);
}

async function setup() {
  step('Installationsdatei bauen');
  fs.mkdirSync(WORK, { recursive: true });
  run(path.join(OUT, 'Agentur-Cockpit.exe'), ['--zeichnen', WORK]);
  // Kleiner Lader von Microsoft fuer Rechner, auf denen WebView2 fehlt (aeltere Windows 10)
  const webview = await load('https://go.microsoft.com/fwlink/p/?LinkId=2124703', 'MicrosoftEdgeWebview2Setup.exe');
  signedByMicrosoft(webview);
  const iscc = ['C:/Program Files (x86)/Inno Setup 6/ISCC.exe', 'C:/Program Files/Inno Setup 6/ISCC.exe'].find((f) => fs.existsSync(f)) || 'iscc';
  run(iscc, ['/Qp', `/DVersion=${pkg.version}`, path.join(HERE, 'setup.iss')]);
  const file = path.join(DIST, 'Agentur-Cockpit-Windows-Setup.exe');
  console.log(`  ✔ ${path.relative(ROOT, file)} (${size(file)})`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.platform !== 'win32') throw new Error('Das Windows-Programm laesst sich nur unter Windows bauen.');
  await program();
  if (!process.argv.includes('--ohne-setup')) await setup();
  console.log('\nFertig.');
}
