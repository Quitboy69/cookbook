// Online-Schalter: macht dieses Cockpit ueber einen Cloudflare-Tunnel im Internet erreichbar,
// ohne offenen Port am Router und ohne Server.
//
//   probe   voruebergehende Adresse (*.trycloudflare.com), kein Konto noetig, fuer Vorfuehrungen
//   domain  eigene Adresse, z. B. termine.deine-agentur.at, braucht einmal ein kostenloses Cloudflare-Konto
//
// Das Werkzeug cloudflared (Apache-2.0) kommt aus der offiziellen Veroeffentlichung von Cloudflare.
// Die Pruefsummen stehen hier fest; berechnet und verglichen in .github/workflows/agentur-cockpit-pruefsummen.yml.
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { DESKTOP, config, setRuntimeBase } from '../config.js';
import { signal } from '../lib/live.js';
import { getSettings, saveInternalSettings } from '../settings.js';

export const TOOL_VERSION = '2026.12.2';
const RELEASE = `https://github.com/cloudflare/cloudflared/releases/download/${TOOL_VERSION}/`;
/** Pruefsumme jeweils vom Programm selbst (bei .tgz also vom Inhalt), wie in den Versionshinweisen von Cloudflare. */
export const TOOL_FILES = {
  'darwin-arm64': { file: 'cloudflared-darwin-arm64.tgz', size: 20_120_113, sha256: 'fc141a98e7ea45a691b9c5b72fde614b1e5f17bf4ae3e499084a8da6d6595082' },
  'darwin-x64': { file: 'cloudflared-darwin-amd64.tgz', size: 22_082_726, sha256: '9baf2bba0c2d8e7cf4e78e7a452cd69a045d4c02d4b46e2267d2bb8e5230bbe7' },
  'win32-x64': { file: 'cloudflared-windows-amd64.exe', size: 56_006_800, sha256: '6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264' },
  'linux-x64': { file: 'cloudflared-linux-amd64', size: 40_733_367, sha256: '758796d8fdea3c095a6899865e50a7a80b99d12d63a6e0e881ac14dcb1da51c2' },
  'linux-arm64': { file: 'cloudflared-linux-arm64', size: 38_129_246, sha256: '4dcab96c353485a9b7f3919c2762f2875560553469460c821a696b6f16e2d947' },
};

export class TunnelError extends Error {
  constructor(message, code = '', options) {
    super(message, options);
    this.code = code;
  }
}

const folder = () => path.join(config.dataDir, 'tunnel');
const inFolder = (...parts) => path.join(folder(), ...parts);
const makeFolder = () => mkdirSync(folder(), { recursive: true, mode: 0o700 });
const certFile = () => inFolder('.cloudflared', 'cert.pem');
const credentialsFile = () => inFolder('zugang.json');

// ---------------------------------------------------------------- Zustand
const OFF = { phase: 'aus', mode: null, url: null, since: null, error: null, progress: null, checked: false };
let state = { ...OFF };
let login = { phase: 'aus', url: null, error: null };
let child = null;
let loginChild = null;
let run = 0; // zaehlt Starts; alte Ablaeufe erkennen daran, dass sie nicht mehr gelten

function set(patch) {
  state = { ...state, ...patch };
  const own = domainUrl();
  if (state.phase === 'online') setRuntimeBase(state.url, true);
  else setRuntimeBase(own || '', false);
  signal('online', { phase: state.phase, url: state.url, mode: state.mode });
}

const domainUrl = () => (getSettings().tunnel_host ? `https://${getSettings().tunnel_host}` : null);

/** Alles, was die Oberflaeche und die Desktop-Programme wissen muessen. */
export function tunnelState() {
  const s = getSettings();
  return {
    ...state,
    supported: Boolean(toolOverride() || TOOL_FILES[platform()]),
    tool: toolReady(),
    login: { ...login },
    domain: { host: s.tunnel_host || null, ready: Boolean(s.tunnel_host && existsSync(credentialsFile())), account: existsSync(certFile()), auto: s.tunnel_auto === '1' },
    cockpit: s.online_cockpit === '1',
  };
}

/** Beim Start: Die eigene Adresse steht schon fest, auch wenn die Verbindung noch fehlt. */
export function prepareTunnel() {
  if (domainUrl() && state.phase === 'aus') setRuntimeBase(domainUrl(), false);
}

/** Kommt diese Anfrage ueber einen Tunnel aus dem Internet? Cloudflare setzt diese Kopfzeilen immer selbst. */
export function fromInternet(req) {
  if (!DESKTOP && (state.phase === 'aus' || state.phase === 'fehler')) return false; // Server: Tunnel davor gehoert dazu
  return Boolean(req.headers['cf-ray'] || req.headers['cf-connecting-ip']);
}

// ---------------------------------------------------------------- Werkzeug
const platform = () => `${process.platform}-${process.arch}`;
/** Mitgeliefertes Werkzeug (Mac-Programm) oder Ersatz im Test. */
const toolOverride = () => (process.env.COCKPIT_CLOUDFLARED && existsSync(process.env.COCKPIT_CLOUDFLARED) ? process.env.COCKPIT_CLOUDFLARED : '');
const toolPath = () => toolOverride() || inFolder(`cloudflared-${TOOL_VERSION}${process.platform === 'win32' ? '.exe' : ''}`);
export const toolReady = () => existsSync(toolPath());
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

/** Eine Datei aus einem tar-Archiv holen (Kopf 512 Byte, Name ab 0, Groesse oktal ab 124). */
export function fromTar(tar, name) {
  for (let at = 0; at + 512 <= tar.length; ) {
    const entry = tar.toString('utf8', at, at + 100).replace(/\0.*$/s, '');
    if (!entry) break;
    const size = parseInt(tar.toString('ascii', at + 124, at + 136).replace(/\0.*$/s, '').trim() || '0', 8);
    if (entry.replace(/^\.\//, '') === name) return tar.subarray(at + 512, at + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return null;
}

/** Datei laden, pruefen, ablegen. Eine falsche Pruefsumme wird nie ausgefuehrt. */
export async function installTool({ spec = TOOL_FILES[platform()], source = RELEASE, onProgress = () => {} } = {}) {
  if (toolReady()) return toolPath();
  if (!spec) throw new TunnelError('Für diesen Computer bietet Cloudflare das nötige Werkzeug nicht an.');
  makeFolder();
  const stop = new AbortController();
  let idle = setTimeout(() => stop.abort(), 30_000);
  const chunks = [];
  let got = 0;
  try {
    const res = await fetch(source + spec.file, { signal: stop.signal });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const total = Number(res.headers.get('content-length')) || spec.size || 1;
    for await (const chunk of res.body) {
      clearTimeout(idle);
      idle = setTimeout(() => stop.abort(), 30_000);
      chunks.push(chunk);
      got += chunk.length;
      if (got > 250_000_000) throw new Error('zu gross');
      onProgress(Math.min(0.99, got / total));
    }
  } catch (err) {
    throw new TunnelError('Das Werkzeug von Cloudflare konnte nicht geladen werden. Bitte die Internetverbindung prüfen und noch einmal versuchen.', 'laden', { cause: err });
  } finally {
    clearTimeout(idle);
  }
  let data = Buffer.concat(chunks);
  if (spec.file.endsWith('.tgz')) {
    try {
      data = fromTar(gunzipSync(data), 'cloudflared') || Buffer.alloc(0);
    } catch {
      data = Buffer.alloc(0);
    }
  }
  if (sha256(data) !== spec.sha256) throw new TunnelError('Die geladene Datei entspricht nicht der Veröffentlichung von Cloudflare. Sie wurde verworfen.', 'pruefsumme');
  const target = toolPath();
  writeFileSync(`${target}.neu`, data, { mode: 0o755 });
  renameSync(`${target}.neu`, target);
  for (const old of readdirSync(folder())) if (/^cloudflared-/.test(old) && path.join(folder(), old) !== target) rmSync(inFolder(old), { force: true });
  return target;
}

/** Nur das Noetigste weitergeben: keine Zugangsdaten aus der Umgebung des Cockpits. */
function toolEnv() {
  const keep = /^(path|pathext|systemroot|windir|comspec|temp|tmp|tmpdir|lang|lc_all|user|username|logname|display|wayland_display|xdg_runtime_dir|dbus_session_bus_address|https?_proxy|no_proxy|ssl_cert_file|ssl_cert_dir)$/i;
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => keep.test(k)));
  // Eigener Ordner statt ~/.cloudflared: beruehrt nichts, was dort schon eingerichtet ist
  return { ...env, HOME: folder() };
}

/** Werkzeug starten; onLine bekommt jede Zeile seiner Ausgabe. */
function start(args, onLine) {
  makeFolder();
  const proc = spawn(toolPath(), args, { cwd: folder(), env: toolEnv(), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  for (const stream of [proc.stdout, proc.stderr]) {
    let rest = '';
    stream.setEncoding('utf8');
    stream.on('data', (text) => {
      const lines = (rest + text).split(/\r?\n/);
      rest = lines.pop();
      for (const line of lines) onLine(line);
    });
    stream.on('end', () => rest && onLine(rest));
  }
  return proc;
}

/** Einmaliger Aufruf: Rueckgabe { ok, out }. */
function call(args, ms = 60_000) {
  return new Promise((resolve) => {
    let out = '';
    let proc;
    try {
      proc = start(args, (line) => { out += `${line}\n`; });
    } catch (err) {
      return resolve({ ok: false, out: String(err?.message || err) });
    }
    const timer = setTimeout(() => proc.kill(), ms);
    proc.on('error', (err) => { clearTimeout(timer); resolve({ ok: false, out: String(err.message) }); });
    proc.on('close', (code) => { clearTimeout(timer); resolve({ ok: code === 0, out }); });
  });
}

const kill = (proc) => {
  if (proc && proc.exitCode === null && !proc.killed) proc.kill();
};
process.on('exit', () => { kill(child); kill(loginChild); });

const pidFile = () => inFolder('pid');
/** Wurde das Programm hart beendet, laeuft der Tunnel sonst weiter, obwohl der Schalter aus ist. */
function killLeftover() {
  let pid = 0;
  try {
    pid = Number(readFileSync(pidFile(), 'utf8'));
  } catch {
    return;
  }
  rmSync(pidFile(), { force: true });
  if (!(pid > 1)) return;
  const ask = process.platform === 'win32' ? ['tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH']] : ['ps', ['-p', String(pid), '-o', 'command=']];
  const seen = spawnSync(ask[0], ask[1], { encoding: 'utf8', windowsHide: true, timeout: 5000 }).stdout || '';
  if (/cloudflared/i.test(seen)) try { process.kill(pid); } catch { /* schon weg */ }
}

// ---------------------------------------------------------------- Verbindung
const wait = (ms) => new Promise((done) => { setTimeout(done, ms).unref?.(); });
const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});
const yamlText = (s) => `'${String(s).replace(/'/g, "''")}'`;

function writeConfig(mode) {
  const lines = ['no-autoupdate: true'];
  if (mode === 'domain') {
    const s = getSettings();
    lines.push(`tunnel: ${s.tunnel_id}`, `credentials-file: ${yamlText(credentialsFile())}`, 'ingress:', `  - hostname: ${s.tunnel_host}`, `    service: http://127.0.0.1:${config.port}`, '  - service: http_status:404');
  }
  makeFolder();
  const file = inFolder(`${mode}.yml`);
  writeFileSync(file, `${lines.join('\n')}\n`, { mode: 0o600 });
  return file;
}

const UNKNOWN = 'Cloudflare kennt diese Adresse nicht mehr. Bitte die eigene Adresse trennen und neu einrichten.';

/** Aus der Ausgabe ablesen, woran es liegt – in Worten, mit denen man etwas anfangen kann. */
export function explain(log) {
  const text = log.join('\n');
  if (/429|too many requests/i.test(text)) return 'Cloudflare vergibt gerade keine neuen Probe-Adressen. Bitte in ein paar Minuten noch einmal versuchen.';
  if (/component="(UDP|TCP) Connectivity"[^\n]*status=fail/i.test(text) || /failed to dial|quic: |timeout: no recent network activity/i.test(text)) return 'Dieses Netz lässt die Verbindung nicht zu. Über den Hotspot deines Handys klappt es meistens.';
  if (/no such host|network is unreachable|no route to host|failed to request quick tunnel|dns query failed|connection refused/i.test(text)) return 'Keine Verbindung zu Cloudflare. Bitte die Internetverbindung prüfen.';
  if (/unauthorized|invalid tunnel secret|tunnel not found|credentials file/i.test(text)) return UNKNOWN;
  return 'Die Verbindung kam nicht zustande. Bitte noch einmal versuchen.';
}

const RETRY = [2, 5, 10, 30, 60];
/** Nur fuer Tests: Wartezeiten verkuerzen. */
const SPEED = Number(process.env.COCKPIT_TUNNEL_TEMPO || 1);

/** Einschalten. Kehrt sofort zurueck; der Fortschritt steht in tunnelState(). */
export function startTunnel(mode = 'probe') {
  if (mode === 'domain' && !tunnelState().domain.ready) throw new TunnelError('Die eigene Adresse ist noch nicht eingerichtet.');
  const mine = ++run;
  kill(child);
  child = null;
  set({ ...OFF, phase: toolReady() ? 'verbindet' : 'laedt', mode, url: mode === 'domain' ? domainUrl() : null });
  if (mode === 'domain') saveInternalSettings({ tunnel_auto: '1' });
  (async () => {
    let shown = 0;
    await installTool({ onProgress: (p) => { if (mine === run && p - shown >= 0.02) { shown = p; set({ progress: p }); } } });
    if (mine !== run) return;
    set({ phase: 'verbindet', progress: null });
    await connect(mine, mode, 0);
  })().catch((err) => fail(mine, err instanceof TunnelError ? err.message : 'Die Verbindung kam nicht zustande. Bitte noch einmal versuchen.', err));
}

function fail(mine, message, err) {
  if (mine !== run) return;
  if (err && !(err instanceof TunnelError)) console.error('[online]', err?.message || err);
  run++;
  kill(child);
  child = null;
  set({ ...OFF, phase: 'fehler', mode: state.mode, error: message });
}

async function connect(mine, mode, attempt) {
  const port = await freePort();
  if (mine !== run) return;
  const log = [];
  let url = mode === 'domain' ? domainUrl() : null;
  let wasOnline = false;
  let ended = false;
  const args = ['tunnel', '--no-autoupdate', '--config', writeConfig(mode), '--metrics', `127.0.0.1:${port}`, ...(mode === 'domain' ? ['run'] : ['--url', `http://127.0.0.1:${config.port}`])];
  const proc = start(args, (line) => {
    log.push(line);
    if (log.length > 120) log.shift();
    const hit = mode === 'probe' && line.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/);
    if (hit) url = hit[0];
  });
  child = proc;
  if (proc.pid) writeFileSync(pidFile(), String(proc.pid));
  const over = () => {
    if (ended) return;
    ended = true;
    if (mine !== run) return;
    const why = explain(log);
    // Die eigene Adresse versucht es weiter, bis das Internet wieder da ist. Eine Probe-Adresse sagt gleich, woran es liegt.
    if (mode === 'domain' ? why === UNKNOWN : !wasOnline && (attempt === 0 || attempt >= RETRY.length)) return fail(mine, why);
    set({ phase: 'verbindet', checked: false, url: mode === 'domain' ? url : null, error: why });
    wait(RETRY[Math.min(attempt, RETRY.length - 1)] * 1000 * SPEED).then(() => mine === run && connect(mine, mode, wasOnline ? 1 : attempt + 1)).catch((err) => fail(mine, 'Die Verbindung kam nicht zustande. Bitte noch einmal versuchen.', err));
  };
  proc.on('error', (err) => { log.push(err.message); over(); });
  proc.on('close', over);

  const begin = Date.now();
  while (mine === run && !ended) {
    const ready = await isReady(port);
    if (mine !== run || ended) return;
    if (ready && url && state.phase !== 'online') {
      const first = !wasOnline;
      wasOnline = true;
      set({ phase: 'online', url, error: null, since: state.since || new Date().toISOString() });
      if (first) check(mine, url);
    } else if (!ready && state.phase === 'online') {
      // Kurz weg (z. B. WLAN gewechselt): Das Werkzeug verbindet sich von selbst neu
      set({ phase: 'verbindet', error: 'Die Verbindung ist unterbrochen und wird wieder aufgebaut.' });
    } else if (!ready && !wasOnline && Date.now() - begin > 60_000 * SPEED) {
      kill(proc);
    }
    await wait((state.phase === 'online' ? 5000 : 700) * SPEED);
  }
}

async function isReady(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/ready`, { signal: AbortSignal.timeout(2000) });
    return res.ok && (await res.json()).readyConnections > 0;
  } catch {
    return false;
  }
}

/**
 * Einmal ganz aussen herum pruefen. Zuerst ueber DNS-over-HTTPS: Fragt man den Router zu frueh, merkt er sich
 * „gibt es nicht“ minutenlang – auch fuer die Handys im selben WLAN.
 */
async function check(mine, url) {
  const host = new URL(url).hostname;
  for (let i = 0; i < 20 && mine === run; i++) {
    await wait(1500 * SPEED);
    try {
      const res = await fetch(`https://cloudflare-dns.com/dns-query?name=${host}&type=A`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(5000) });
      if (!((await res.json()).Answer?.length > 0)) continue;
      const page = await fetch(`${url}/health`, { signal: AbortSignal.timeout(8000) });
      if (page.ok && (await page.json()).app === 'agentur-cockpit') {
        if (mine === run && state.phase === 'online') set({ checked: true });
        return;
      }
    } catch {
      // gleich noch einmal
    }
  }
  // Von hier aus nicht zu pruefen (z. B. Router kennt die neue Adresse noch nicht)
  if (mine === run && state.phase === 'online') set({ checked: null });
}

export function stopTunnel() {
  run++;
  kill(child);
  child = null;
  rmSync(pidFile(), { force: true });
  if (getSettings().tunnel_auto === '1') saveInternalSettings({ tunnel_auto: null });
  set({ ...OFF });
}

/** Nach dem Start des Programms: Eine eigene Adresse, die an war, geht von selbst wieder online. */
export function resumeTunnel() {
  killLeftover();
  prepareTunnel();
  const { domain } = tunnelState();
  if (domain.ready && domain.auto && state.phase === 'aus') startTunnel('domain');
}

// ---------------------------------------------------------------- Eigene Adresse
/** Schritt 1: Anmeldung bei Cloudflare im Browser. Danach liegt ein Zertifikat im Datenordner. */
export async function connectAccount() {
  kill(loginChild);
  login = { phase: 'laedt', url: null, error: null };
  try {
    await installTool();
  } catch (err) {
    login = { phase: 'fehler', url: null, error: err.message };
    throw err;
  }
  rmSync(certFile(), { force: true });
  login = { phase: 'wartet', url: null, error: null };
  const proc = start(['tunnel', 'login'], (line) => {
    const hit = line.match(/https:\/\/dash\.cloudflare\.com\/\S+/);
    if (hit && loginChild === proc) login = { ...login, url: hit[0] };
  });
  loginChild = proc;
  const timer = setTimeout(() => kill(proc), 10 * 60_000);
  timer.unref?.();
  const done = () => {
    clearTimeout(timer);
    if (loginChild !== proc) return;
    loginChild = null;
    const ok = existsSync(certFile());
    if (ok) try { chmodSync(certFile(), 0o600); } catch { /* Windows */ }
    login = ok ? { phase: 'verbunden', url: null, error: null } : { phase: 'fehler', url: null, error: 'Die Anmeldung wurde nicht abgeschlossen. Bitte noch einmal verbinden.' };
    signal('online', { login: login.phase });
  };
  proc.on('error', done);
  proc.on('close', done);
}

export function cancelLogin() {
  const proc = loginChild;
  loginChild = null;
  kill(proc);
  login = { phase: 'aus', url: null, error: null };
}

/** „https://Termine.Beispiel.at/“ -> „termine.beispiel.at“, sonst null */
export function cleanHost(value) {
  const host = String(value || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[/?#].*$/, '').replace(/\.$/, '');
  return host.length <= 253 && /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(host) ? host : null;
}

/** Schritt 2: Adresse waehlen. Legt den Tunnel an, zeigt mit der Adresse darauf und schaltet ein. */
export async function claimAddress(value, { overwrite = false } = {}) {
  const host = cleanHost(value);
  if (!host) throw new TunnelError('Bitte eine Adresse wie termine.deine-domain.at eintragen.');
  if (!existsSync(certFile())) throw new TunnelError('Bitte zuerst mit Cloudflare verbinden.');
  await installTool();
  let id = getSettings().tunnel_id;
  if (!id || !existsSync(credentialsFile())) {
    rmSync(credentialsFile(), { force: true });
    const made = await call(['tunnel', 'create', '--credentials-file', credentialsFile(), `cockpit-${randomBytes(4).toString('hex')}`]);
    try {
      id = JSON.parse(readFileSync(credentialsFile(), 'utf8')).TunnelID;
    } catch {
      id = null;
    }
    if (!made.ok || !/^[0-9a-f-]{36}$/i.test(id || '')) throw new TunnelError(explain([made.out]));
    try { chmodSync(credentialsFile(), 0o600); } catch { /* Windows */ }
    saveInternalSettings({ tunnel_id: id });
  }
  const route = await call(['tunnel', 'route', 'dns', ...(overwrite ? ['--overwrite-dns'] : []), id, host]);
  if (!route.ok) {
    if (/conflicting record|already exists/i.test(route.out)) throw new TunnelError(`Unter ${host} ist bei Cloudflare schon etwas eingetragen.`, 'belegt');
    throw new TunnelError(explain([route.out]));
  }
  // Gehoert die Adresse nicht zur gewaehlten Domain, haengt Cloudflare diese hinten an
  const added = route.out.match(/Added CNAME (\S+) which/)?.[1] || route.out.match(/(\S+) is already configured to route/)?.[1];
  if (added && added.replace(/\.$/, '') !== host) throw new TunnelError(`Bei Cloudflare ist eine andere Domain ausgewählt (${added.slice(host.length + 1) || added}). Bitte neu verbinden und die Domain von ${host} wählen.`, 'domain');
  saveInternalSettings({ tunnel_host: host, base_url: null });
  startTunnel('domain');
  return host;
}

/** Eigene Adresse vergessen. Der Eintrag im Cloudflare-Konto bleibt, zeigt aber ins Leere. */
export async function releaseAddress() {
  const id = getSettings().tunnel_id;
  if (state.mode === 'domain') stopTunnel();
  if (id && existsSync(certFile()) && toolReady()) await call(['tunnel', 'delete', '-f', id], 20_000);
  for (const f of [certFile(), credentialsFile(), inFolder('domain.yml')]) rmSync(f, { force: true });
  saveInternalSettings({ tunnel_host: null, tunnel_id: null, tunnel_auto: null });
  login = { phase: 'aus', url: null, error: null };
  setRuntimeBase(state.phase === 'online' ? state.url : '');
}
