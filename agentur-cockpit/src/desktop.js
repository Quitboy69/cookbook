// Startpunkt der Desktop-Version (Agentur-Cockpit.exe):
// startet das Cockpit auf diesem PC und oeffnet es im Browser. Kein Terminal, keine .env noetig.
import './desktop-env.js';
import { spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { getAsset, isSea } from 'node:sea';
import { config } from './config.js';
import { passwordConfigured } from './lib/auth.js';
import { lanAddresses } from './lib/lan.js';
import { useEmbeddedAssets } from './lib/http.js';
import { SHELL, listenToShell, tellShell } from './lib/shell.js';
import { startServer } from './server.js';
import { connectShell } from './services/shell.js';
import { getSettings } from './settings.js';

const VERSION = '0.8.2';
const HOST = '127.0.0.1';
// Schalter in den Einstellungen: "Cockpit am Handy öffnen (selbes WLAN)"
let listenHost = HOST;

function logError(err) {
  try {
    appendFileSync(path.join(config.dataDir, 'fehler.log'), `[${new Date().toISOString()}] ${err?.stack || err}\n`);
  } catch {
    // egal – dann eben nur im Fenster
  }
}

/** Fehler anzeigen und das Fenster offen lassen, damit man ihn lesen kann. */
function fatal(message, err) {
  if (err) logError(err);
  if (SHELL) {
    tellShell('fehler', { text: message, datei: path.join(config.dataDir, 'fehler.log') });
    setTimeout(() => process.exit(1), 200);
    return;
  }
  console.error(`\n  FEHLER: ${message}`);
  if (err) console.error(`  ${err.message || err}`);
  console.error(`\n  Details: ${path.join(config.dataDir, 'fehler.log')}`);
  console.error('  Druecke Enter, um das Fenster zu schliessen.');
  process.stdin.resume();
  process.stdin.once('data', () => process.exit(1));
  setTimeout(() => process.exit(1), 10 * 60_000).unref();
}

process.on('uncaughtException', (err) => fatal('Unerwarteter Fehler.', err));
process.on('unhandledRejection', (err) => logError(err));
// Fenster geschlossen: sauber beenden, damit auch der Online-Zugang endet
process.on('SIGHUP', () => process.exit(0));

function openBrowser(url) {
  if (process.env.COCKPIT_NO_BROWSER === '1') return;
  const [cmd, args] =
    process.platform === 'win32'
      ? ['explorer.exe', [url]]
      : process.platform === 'darwin'
        ? ['open', [url]]
        : ['xdg-open', [url]];
  try {
    const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => console.log(`  Bitte im Browser oeffnen: ${url}`));
    child.unref();
  } catch {
    console.log(`  Bitte im Browser oeffnen: ${url}`);
  }
}

/** Laeuft auf diesem Port schon ein Cockpit (z. B. doppelt gestartet)? */
async function cockpitRunningOn(port) {
  try {
    const res = await fetch(`http://${HOST}:${port}/health`, { signal: AbortSignal.timeout(1500) });
    const data = await res.json();
    return data?.app === 'agentur-cockpit';
  } catch {
    return false;
  }
}

function portFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.listen(port, listenHost, () => srv.close(() => resolve(true)));
  });
}

async function choosePort() {
  const first = config.port;
  for (let p = first; p <= first + 10; p++) {
    if (await cockpitRunningOn(p)) return { port: p, alreadyRunning: true };
    if (await portFree(p)) return { port: p, alreadyRunning: false };
  }
  return null;
}

async function main() {
  if (isSea()) {
    const cache = new Map();
    useEmbeddedAssets((name) => {
      if (!cache.has(name)) {
        try {
          cache.set(name, Buffer.from(getAsset(name)));
        } catch {
          cache.set(name, null);
        }
      }
      return cache.get(name);
    });
  }

  if (getSettings().phone_lan === '1') listenHost = '0.0.0.0';

  if (SHELL) listenToShell();
  else console.log(`\n  Agentur-Cockpit ${VERSION}\n  ------------------------------------------------`);

  const choice = await choosePort();
  if (!choice) return fatal(`Kein freier Port zwischen ${config.port} und ${config.port + 10} gefunden.`);
  if (SHELL && choice.alreadyRunning) return fatal('Das Cockpit läuft schon in einem anderen Fenster. Bitte beende es dort zuerst.');

  const url = `http://localhost:${choice.port}/${passwordConfigured() ? 'admin' : 'einrichtung'}`;
  if (choice.alreadyRunning) {
    console.log('  Das Cockpit laeuft schon – ich oeffne es im Browser.');
    openBrowser(url);
    setTimeout(() => process.exit(0), 1500);
    return;
  }

  config.port = choice.port;
  startServer({
    port: choice.port,
    host: listenHost,
    onListening: () => {
      if (listenHost !== HOST) process.env.COCKPIT_LAN = '1';
      if (SHELL) return connectShell();
      console.log(`  Laeuft auf:   ${url}`);
      if (listenHost !== HOST) {
        const ips = lanAddresses().slice(0, 2);
        for (const ip of ips) console.log(`  Am Handy:     http://${ip}:${choice.port}   (selbes WLAN)`);
        if (!ips.length) console.log('  Am Handy:     dieser PC ist gerade in keinem WLAN');
      }
      console.log(`  Deine Daten:  ${config.dataDir}`);
      console.log('');
      console.log('  >> Dieses Fenster offen lassen, solange du arbeitest.');
      console.log('  >> Fenster schliessen = Cockpit beenden.');
      console.log('');
      openBrowser(url);
    },
    onError: (err) => fatal(`Das Cockpit konnte nicht starten (Port ${choice.port}).`, err),
  });
}

main().catch((err) => fatal('Start fehlgeschlagen.', err));
