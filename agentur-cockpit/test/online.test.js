// Online-Schalter: Werkzeug laden und pruefen, Probe-Adresse, eigene Adresse, und was von aussen erreichbar ist.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const DATA = mkdtempSync(path.join(os.tmpdir(), 'cockpit-online-'));
process.env.DATA_DIR = DATA;
process.env.ADMIN_PASSWORD = 'test-passwort-123';
process.env.COCKPIT_TUNNEL_TEMPO = '0.02';
delete process.env.COCKPIT_CLOUDFLARED;
delete process.env.BASE_URL;

const http = await import('node:http');
const { createApp } = await import('../src/server.js');
const { baseIsLive, config } = await import('../src/config.js');
const { linkBase, reachable } = await import('../src/lib/lan.js');
const { createClient } = await import('../src/services/clients.js');
const tunnel = await import('../src/services/tunnel.js');
const { getSettings, saveInternalSettings } = await import('../src/settings.js');

const STUB = fileURLToPath(new URL('./hilfen/cloudflared', import.meta.url));
const DIR = path.join(DATA, 'tunnel');
const PROBE = 'https://probe-adresse-im-test.trycloudflare.com';
const skip = process.platform === 'win32' ? 'das Ersatzprogramm ist ein Unix-Skript' : false;

// Kein Internet im Test: DNS-Abfrage und Aussenpruefung beantworten wir selbst
const realFetch = globalThis.fetch;
globalThis.fetch = (url, options) => {
  const u = String(url);
  if (u.startsWith('http://127.0.0.1')) return realFetch(url, options);
  if (u.startsWith('https://cloudflare-dns.com/')) return Promise.resolve(Response.json({ Answer: [{ data: '203.0.113.7' }] }));
  if (u.endsWith('/health')) return Promise.resolve(Response.json({ ok: true, app: 'agentur-cockpit' }));
  return Promise.reject(new Error('kein Internet im Test'));
};

let server, port, cookie;
/** Wie ein Besucher: von aussen mit den Kopfzeilen, die Cloudflare setzt, sonst direkt am Computer */
function ask(url, { method = 'GET', form, outside = false, ip = '198.51.100.7', host, as = cookie } = {}) {
  return new Promise((resolve, reject) => {
    const body = form ? new URLSearchParams(form).toString() : '';
    const r = http.request({ port, host: '127.0.0.1', path: url, method, headers: {
      cookie: as || '', host: host || (outside ? new URL(PROBE).host : `localhost:${port}`),
      ...(outside ? { 'cf-ray': '8f0-VIE', 'cf-connecting-ip': ip } : {}),
      ...(form ? { 'content-type': 'application/x-www-form-urlencoded', 'content-length': Buffer.byteLength(body) } : {}),
    } }, (res) => {
      let text = '';
      res.setEncoding('utf8').on('data', (d) => { text += d; }).on('end', () => resolve({ status: res.statusCode, text, headers: res.headers, location: decodeURIComponent(res.headers.location || '') }));
    });
    r.on('error', reject);
    r.end(body);
  });
}
async function until(fn, what, ms = 6000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return;
    await new Promise((done) => { setTimeout(done, 15); });
  }
  assert.fail(`Zeit abgelaufen: ${what} (Zustand: ${JSON.stringify(tunnel.tunnelState())})`);
}
const phase = (name) => until(() => tunnel.tunnelState().phase === name, name);
const csrf = async () => (await ask('/admin/online')).text.match(/name="_csrf" value="([^"]+)"/)[1];
const post = async (url, form = {}) => ask(url, { method: 'POST', form: { _csrf: await csrf(), ...form } });
const control = (data) => writeFileSync(path.join(DIR, 'stub.json'), JSON.stringify(data));
const calls = () => (existsSync(path.join(DIR, 'aufrufe.log')) ? readFileSync(path.join(DIR, 'aufrufe.log'), 'utf8').trim().split('\n') : []);

before(async () => {
  server = http.createServer(createApp());
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  port = server.address().port;
  config.port = port;
  const res = await ask('/login', { method: 'POST', form: { password: 'test-passwort-123' } });
  cookie = res.headers['set-cookie'][0].split(';')[0];
  createClient({ name: 'Friseur Huber', category: 'friseur', city: 'Wels' });
});
after(() => { tunnel.stopTunnel(); server.close(); });

const sha = (data) => createHash('sha256').update(data).digest('hex');
/** Kleines tar-Archiv: zuerst ein Ordner und ein Begleittext, dann das Programm */
function tar(files) {
  const blocks = files.map(([name, data]) => {
    const head = Buffer.alloc(512);
    head.write(name, 0);
    head.write(data.length.toString(8).padStart(11, '0'), 124);
    return Buffer.concat([head, data, Buffer.alloc((512 - (data.length % 512)) % 512)]);
  });
  return Buffer.concat([...blocks, Buffer.alloc(1024)]);
}

test('Werkzeug: geladen wird nur, was der Veroeffentlichung entspricht', async () => {
  const program = Buffer.from('#!/bin/sh\necho hallo\n'.repeat(80));
  const packed = gzipSync(tar([['./LIESMICH', Buffer.from('Text')], ['cloudflared', program]]));
  assert.deepEqual(tunnel.fromTar(tar([['anderes', Buffer.from('x')], ['cloudflared', program]]), 'cloudflared'), program);
  assert.equal(tunnel.fromTar(tar([['anderes', Buffer.from('x')]]), 'cloudflared'), null);

  const files = http.createServer((req, res) => {
    if (req.url === '/fehlt') return res.writeHead(404).end();
    return res.end(req.url === '/paket.tgz' ? packed : program);
  });
  await new Promise((done) => { files.listen(0, '127.0.0.1', done); });
  const source = `http://127.0.0.1:${files.address().port}/`;
  const target = path.join(DIR, `cloudflared-${tunnel.TOOL_VERSION}${process.platform === 'win32' ? '.exe' : ''}`);

  await assert.rejects(tunnel.installTool({ source, spec: { file: 'programm', sha256: sha('etwas anderes') } }), /entspricht nicht/);
  await assert.rejects(tunnel.installTool({ source, spec: { file: 'fehlt', sha256: sha(program) } }), /konnte nicht geladen werden/);
  assert.equal(existsSync(target), false);
  assert.equal(tunnel.toolReady(), false);

  const steps = [];
  assert.equal(await tunnel.installTool({ source, spec: { file: 'paket.tgz', sha256: sha(program) }, onProgress: (p) => steps.push(p) }), target);
  assert.deepEqual(readFileSync(target), program);
  if (process.platform !== 'win32') assert.equal(statSync(target).mode & 0o777, 0o755);
  assert.ok(steps.length && steps.every((p) => p > 0 && p < 1));
  files.close();
  rmSync(target);
  // Jede Pruefsumme ist vollstaendig eingetragen
  for (const spec of Object.values(tunnel.TOOL_FILES)) assert.match(spec.sha256, /^[0-9a-f]{64}$/);
});

test('Probe-Adresse: von aussen nur die oeffentlichen Seiten, das Cockpit erst nach Freigabe', { skip }, async () => {
  process.env.COCKPIT_CLOUDFLARED = STUB;
  rmSync(DIR, { recursive: true, force: true }); // das Mac-Programm bringt das Werkzeug mit: Der Ordner entsteht erst beim Einschalten
  assert.equal(reachable(), null);
  let html = (await ask('/admin/online')).text;
  assert.match(html, /Im Moment sieht dich nur dieser Computer/);
  assert.match(html, /Eigene Adresse/);

  const res = await post('/admin/online/start');
  assert.equal(res.location, '/admin/online');
  await phase('online');
  assert.equal(tunnel.tunnelState().url, PROBE); // nicht api.trycloudflare.com
  assert.deepEqual(reachable(), { kind: 'tunnel', url: PROBE });
  assert.equal(config.baseUrl, PROBE);
  assert.equal(linkBase({ headers: { host: '192.168.0.5:3000' } }), PROBE);
  await until(() => tunnel.tunnelState().checked, 'von aussen geprueft');
  html = (await ask('/admin/online')).text;
  assert.match(html, /Handys erreichen dich von überall/);
  assert.match(html, /nav-live/);
  assert.match(html, new RegExp(`${PROBE}/b/friseur-huber`));
  assert.match(calls().at(-1), new RegExp(`^tunnel --no-autoupdate --config \\S+probe.yml --metrics 127.0.0.1:\\d+ --url http://127.0.0.1:${port}$`));

  // Von aussen: Buchungsseite ja, Cockpit nein, auch nicht mit gueltiger Anmeldung
  const page = await ask('/b/friseur-huber', { outside: true });
  assert.equal(page.status, 200);
  assert.equal(page.headers['x-robots-tag'], 'noindex, nofollow');
  for (const url of ['/admin', '/admin/', '/admin/kunden', '/login', '/einrichtung']) {
    const closed = await ask(url, { outside: true });
    assert.equal(closed.status, 403, url);
    assert.doesNotMatch(closed.text, /Friseur Huber|name="password"/);
  }
  assert.equal((await ask('/login', { outside: true, method: 'POST', form: { password: 'test-passwort-123' }, as: '' })).status, 403);
  const start = await ask('/', { outside: true });
  assert.equal(start.status, 200);
  assert.match(start.text, /Hier läuft die Terminbuchung/);
  assert.equal((await ask('/app', { outside: true, as: '' })).status, 200);
  assert.match((await ask('/b/friseur-huber/datenschutz', { outside: true })).text, /Cloudflare, Inc\., USA/);
  assert.doesNotMatch((await ask('/b/friseur-huber/datenschutz')).text, /Cloudflare/);
  // Am Computer selbst aendert sich nichts
  assert.equal((await ask('/admin')).status, 200);

  await post('/admin/online/cockpit', { frei: '1' });
  assert.equal((await ask('/admin', { outside: true })).status, 200);
  assert.equal((await ask('/admin', { outside: true, as: '' })).status, 303);
  const login = await ask('/login', { outside: true, method: 'POST', form: { password: 'test-passwort-123' }, as: '' });
  assert.equal(login.location, '/admin');
  assert.match(login.headers['set-cookie'][0], /Secure/);
  // Durchprobieren von vielen Adressen aus: zusammen hoechstens 100 Versuche je Stunde
  const tries = [];
  for (let i = 0; i < 105; i++) tries.push((await ask('/login', { outside: true, ip: `203.0.113.${i}`, method: 'POST', form: { password: 'falsch' }, as: '' })).status);
  assert.equal(tries[0], 401);
  assert.equal(tries.at(-1), 429);
  assert.equal((await ask('/login', { method: 'POST', form: { password: 'test-passwort-123' }, as: '' })).location, '/admin');
  await post('/admin/online/cockpit', { frei: '0' });
  assert.equal((await ask('/admin', { outside: true })).status, 403);

  const live = await ask('/admin/online/stand');
  assert.equal(JSON.parse(live.text).phase, 'online');
  await post('/admin/online/stopp');
  assert.equal(tunnel.tunnelState().phase, 'aus');
  assert.equal(reachable(), null);
  assert.equal(baseIsLive(), false);
  assert.equal(existsSync(path.join(DIR, 'pid')), false);
});

test('Verbindung weg: der Zustand sagt es ehrlich und baut sich selbst wieder auf', { skip }, async () => {
  tunnel.startTunnel('probe');
  await phase('online');
  writeFileSync(path.join(DIR, 'weg'), '');
  await phase('verbindet');
  assert.match(tunnel.tunnelState().error, /unterbrochen/);
  assert.equal(reachable(), null);
  rmSync(path.join(DIR, 'weg'));
  await phase('online');

  const before = calls().length;
  writeFileSync(path.join(DIR, 'sterben'), '');
  await phase('verbindet');
  rmSync(path.join(DIR, 'sterben'));
  await phase('online');
  assert.ok(calls().length > before, 'neu gestartet');
  tunnel.stopTunnel();

  control({ fehler: 'ERR failed to request quick Tunnel: dial tcp: lookup api.trycloudflare.com: no such host' });
  tunnel.startTunnel('probe');
  await phase('fehler');
  assert.match(tunnel.tunnelState().error, /Internetverbindung prüfen/);
  assert.match((await ask('/admin/online')).text, /Noch einmal versuchen/);
  control({ fehler: 'ERR failed to request quick Tunnel: 429 Too Many Requests' });
  tunnel.startTunnel('probe');
  await phase('verbindet');
  await phase('fehler');
  assert.match(tunnel.tunnelState().error, /ein paar Minuten/);
  control({});
  tunnel.stopTunnel();
});

test('Eigene Adresse: verbinden, waehlen, nichts ungefragt ersetzen, nach dem Neustart wieder da', { skip }, async () => {
  assert.equal(tunnel.cleanHost(' https://Termine.Beispiel.at/x '), 'termine.beispiel.at');
  for (const bad of ['', 'localhost', 'a b.at', '-x.at', 'x..at', "x'; rm.at"]) assert.equal(tunnel.cleanHost(bad), null, bad);
  assert.match((await post('/admin/online/adresse', { adresse: 'termine.beispiel.at' })).location, /zuerst mit Cloudflare verbinden/);

  control({ login: 'abbruch' });
  await post('/admin/online/verbinden');
  assert.equal(tunnel.tunnelState().login.phase, 'wartet');
  await until(() => /dash\.cloudflare\.com\/argotunnel/.test(tunnel.tunnelState().login.url || ''), 'Anmeldeseite');
  await until(() => tunnel.tunnelState().login.phase === 'fehler', 'Anmeldung abgebrochen');
  assert.match((await ask('/admin/online')).text, /nicht abgeschlossen/);

  control({ belegt: true });
  await post('/admin/online/verbinden');
  await until(() => tunnel.tunnelState().domain.account, 'Konto verbunden');
  await until(() => tunnel.tunnelState().login.phase === 'verbunden', 'Anmeldung fertig');
  let res = await post('/admin/online/adresse', { adresse: 'termine.beispiel.at' });
  assert.equal(res.location, '/admin/online?belegt=termine.beispiel.at#eigene');
  assert.match((await ask('/admin/online?belegt=termine.beispiel.at')).text, /schon etwas eingetragen/);
  assert.equal(getSettings().tunnel_host, undefined);
  assert.ok(!calls().some((c) => c.includes('--overwrite-dns')));

  control({ zone: 'andere-domain.at' });
  res = await post('/admin/online/adresse', { adresse: 'termine.beispiel.at' });
  assert.match(res.location, /andere Domain ausgewählt \(andere-domain\.at\)/);

  control({});
  res = await post('/admin/online/adresse', { adresse: 'termine.beispiel.at', ersetzen: '1' });
  assert.match(res.location, /termine\.beispiel\.at ist eingerichtet/);
  await phase('online');
  assert.deepEqual(reachable(), { kind: 'domain', url: 'https://termine.beispiel.at' });
  const yml = readFileSync(path.join(DIR, 'domain.yml'), 'utf8');
  assert.match(yml, /hostname: termine\.beispiel\.at\n {4}service: http:\/\/127\.0\.0\.1:\d+\n {2}- service: http_status:404/);
  assert.equal(statSync(path.join(DIR, 'zugang.json')).mode & 0o077, 0, 'nur fuer dieses Benutzerkonto lesbar');
  assert.equal(calls().filter((c) => c.startsWith('tunnel create')).length, 1);

  // Ausgeschaltet: Links behalten die eigene Adresse, aber niemand behauptet, sie sei erreichbar
  tunnel.stopTunnel();
  assert.equal(config.baseUrl, 'https://termine.beispiel.at');
  assert.equal(reachable(), null);
  tunnel.resumeTunnel();
  assert.equal(tunnel.tunnelState().phase, 'aus', 'bewusst ausgeschaltet bleibt aus');
  saveInternalSettings({ tunnel_auto: '1' });
  tunnel.resumeTunnel();
  await phase('online');

  await post('/admin/online/trennen');
  assert.equal(getSettings().tunnel_host, undefined);
  assert.equal(existsSync(path.join(DIR, 'zugang.json')), false);
  assert.ok(calls().some((c) => c.startsWith('tunnel delete -f 11111111')));
  assert.match(config.baseUrl, /^http:\/\/localhost/);
});

test('Vorfuehrung: der Zugang laesst sich von der Vorbereitung aus einschalten', { skip }, async () => {
  const show = await import('../src/services/show.js');
  const id = show.saveShow({ ...show.showDraft(null), name: 'Studio Muster', lat: 48.15, lon: 14.02 });
  const url = `/admin/show/${id}/bereit`;
  assert.match((await ask(url)).text, /Online-Zugang einschalten/);
  assert.equal((await post('/admin/online/start', { zurueck: url })).location, url);
  assert.equal((await post('/admin/online/start', { zurueck: '//boese.at' })).location, '/admin/online');
  await phase('online');
  assert.match((await ask(url)).text, /Der Online-Zugang läuft/);
  tunnel.stopTunnel();
});
