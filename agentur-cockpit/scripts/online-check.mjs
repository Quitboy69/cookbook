// Echte Probe des Online-Zugangs: Programm starten, Passwort festlegen, online gehen und die Adresse von aussen aufrufen.
//   node scripts/online-check.mjs [programm] [argumente ...]     ohne Angabe: node src/desktop.js
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { Resolver } from 'node:dns/promises';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';

const PORT = 3711;
const BASE = `http://127.0.0.1:${PORT}`;
const home = mkdtempSync(path.join(os.tmpdir(), 'cockpit-online-'));
const [program, ...rest] = process.argv.slice(2);
const app = spawn(program || process.execPath, program ? rest : ['--disable-warning=ExperimentalWarning', 'src/desktop.js'], {
  env: { ...process.env, PORT: String(PORT), DATA_DIR: home, COCKPIT_NO_BROWSER: '1' }, stdio: 'inherit',
});
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
const fail = (why) => { console.error(`FEHLER: ${why}`); app.kill(); process.exit(1); };
setTimeout(() => fail('Zeit abgelaufen'), 170_000);
app.on('exit', (code) => { if (!stopping) fail(`Programm beendet (${code})`); });
let stopping = false;

let cookie = '';
async function ask(url, form) {
  const res = await fetch(BASE + url, { method: form ? 'POST' : 'GET', redirect: 'manual', headers: { cookie, origin: BASE }, body: form ? new URLSearchParams(form) : undefined });
  const set = res.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  return { status: res.status, text: await res.text(), location: res.headers.get('location') };
}
async function until(fn, what, tries = 120) {
  for (let i = 0; i < tries; i++) {
    const hit = await fn().catch(() => null);
    if (hit) return hit;
    await wait(1000);
  }
  return fail(what);
}

/** Aufruf wie von einem fremden Handy: Namen ueber den oeffentlichen DNS-Server von Cloudflare aufloesen */
async function outside(url, options = {}) {
  const { hostname, pathname } = new URL(url);
  const dns = new Resolver();
  dns.setServers(['1.1.1.1']);
  const [ip] = await dns.resolve4(hostname);
  return new Promise((resolve, reject) => {
    const r = https.request({ host: ip, servername: hostname, path: pathname, headers: { host: hostname }, timeout: 15_000, ...options }, (res) => {
      let text = '';
      res.setEncoding('utf8').on('data', (d) => { text += d; }).on('end', () => resolve({ status: res.statusCode, text, headers: res.headers }));
    });
    r.on('error', reject).on('timeout', () => r.destroy(new Error('Zeit abgelaufen')));
    r.end();
  });
}

await until(async () => (await ask('/health')).status === 200, 'Programm antwortet nicht', 40);
await ask('/einrichtung', { password: 'probe-passwort-123', password2: 'probe-passwort-123', agency_name: 'Probe' });
const token = (await ask('/admin/online')).text.match(/name="_csrf" value="([^"]+)"/)?.[1] || fail('Seite Online-Zugang fehlt');
const begin = Date.now();
await ask('/admin/online/start', { _csrf: token });
const url = await until(async () => {
  const state = JSON.parse((await ask('/admin/online/stand')).text);
  if (state.phase === 'fehler') fail(state.teile.status.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
  return state.phase === 'online' && state.teile.status.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)?.[0];
}, 'Keine Adresse bekommen');
console.log(`Online nach ${Math.round((Date.now() - begin) / 1000)} s: ${url}`);

const health = await until(async () => { const r = await outside(`${url}/health`); return r.status === 200 && r; }, 'Von aussen nicht erreichbar', 45);
if (!health.text.includes('agentur-cockpit')) fail('Falsche Antwort von aussen');
const start = await outside(`${url}/`);
const admin = await outside(`${url}/admin`);
const login = await outside(`${url}/login`);
const css = await outside(`${url}/assets/public.css`);
console.log(`Von aussen: / ${start.status}, /admin ${admin.status}, /login ${login.status}, Stylesheet ${css.status}, x-robots-tag ${start.headers['x-robots-tag']}`);
if (start.status !== 200 || !/Terminbuchung/.test(start.text)) fail('Startseite fehlt');
if (admin.status !== 403 || login.status !== 403) fail('Das Cockpit ist von aussen erreichbar');
if (css.status !== 200) fail('Stylesheet fehlt');
const checked = await until(async () => /Von außen geprüft/.test(JSON.parse((await ask('/admin/online/stand')).text).teile.status), 'Die eigene Aussenpruefung wurde nicht fertig', 40);
console.log(`Eigene Aussenpruefung: ${checked ? 'bestanden' : 'offen'}`);

await ask('/admin/online/stopp', { _csrf: token });
await wait(3000);
const gone = await outside(`${url}/health`).catch((err) => ({ status: err.code || err.message }));
console.log(`Nach dem Ausschalten: ${gone.status}`);
if (gone.status === 200) fail('Nach dem Ausschalten noch erreichbar');
stopping = true;
app.kill();
console.log('Online-Zugang: alles in Ordnung');
process.exit(0);
