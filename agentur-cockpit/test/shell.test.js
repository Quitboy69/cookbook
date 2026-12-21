// Leitung zum Mac- und Windows-Programm: Start, Anmelden ohne Passwort, Fotos lesen, Ereignisse, Ende.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { after, before, test } from 'node:test';

const dir = mkdtempSync(path.join(os.tmpdir(), 'cockpit-programm-'));
const PASSWORD = 'test-passwort-123';
let child;
let port;
const inbox = [];
const waiters = [];
const answers = { lesen: null, ki: null };

/** Auf die naechste Nachricht dieser Art warten, die noch niemand gelesen hat */
function next(typ, check = () => true) {
  const i = inbox.findIndex((m) => m.typ === typ && check(m));
  if (i >= 0) return Promise.resolve(inbox.splice(i, 1)[0]);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Keine Nachricht „${typ}“`)), 5_000);
    waiters.push({ typ, check, resolve: (m) => { clearTimeout(timer); resolve(m); } });
  });
}
function got(msg) {
  if (answers[msg.typ]) return tell({ typ: 'antwort', id: msg.id, ...answers[msg.typ](msg) });
  const i = waiters.findIndex((w) => w.typ === msg.typ && w.check(msg));
  if (i >= 0) waiters.splice(i, 1)[0].resolve(msg);
  else inbox.push(msg);
}
const tell = (msg) => child.stdin.write(`${JSON.stringify(msg)}\n`);
let id = 100;
const ask = (typ, data = {}) => { const nr = ++id; tell({ typ, id: nr, ...data }); return next('antwort', (m) => m.id === nr); };

const jar = {};
async function http(pathname, { method = 'GET', body, headers = {}, cookies = jar } = {}) {
  const res = await fetch(`http://127.0.0.1:${port}${pathname}`, { method, redirect: 'manual', body, headers: { cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; '), ...headers } });
  for (const c of res.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); cookies[k] = v; }
  return res;
}
const form = (data) => ({ method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(data).toString() });
const csrf = async () => (await (await http('/admin/leads/neu')).text()).match(/name="_csrf" value="([^"]+)"/)[1];

before(async () => {
  child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/desktop.js'], {
    cwd: path.resolve(import.meta.dirname, '..'), stdio: ['pipe', 'pipe', 'inherit'],
    env: { ...process.env, COCKPIT_SHELL: 'mac', DATA_DIR: dir, PORT: '34210', ADMIN_PASSWORD: '', JOBS_ENABLED: '0' },
  });
  readline.createInterface({ input: child.stdout }).on('line', (line) => { if (line.startsWith('@cockpit ')) got(JSON.parse(line.slice(9))); });
  port = (await next('bereit')).port;
});
after(() => { child?.kill(); });

test('Start: kein Browser, Hinweis auf die Einrichtung, danach Anmelden mit Einmal-Karte', async () => {
  assert.deepEqual((await ask('anmelden', { ziel: '/admin' })).pfad, '/einrichtung');
  const page = await http('/einrichtung');
  assert.equal(page.status, 200);
  assert.equal((await http('/einrichtung', form({ agency_name: 'vollgebucht', password: PASSWORD, password2: PASSWORD }))).status, 303);

  const fresh = {};
  const { pfad } = await ask('anmelden', { ziel: '/admin/leads' });
  assert.match(pfad, /^\/programm\/[\w-]{32}\?ziel=%2Fadmin%2Fleads$/);
  // Von aussen (Tunnel) und mit fremdem Ziel klappt die Karte nicht
  const first = await http(pfad, { cookies: fresh });
  assert.deepEqual([first.status, first.headers.get('location')], [303, '/admin/leads']);
  assert.ok(fresh.cockpit_session);
  assert.equal((await http('/admin/leads', { cookies: fresh })).status, 200);
  assert.equal((await http(pfad, { cookies: {} })).headers.get('location'), '/login', 'gilt nur einmal');
  const other = await ask('anmelden', { ziel: 'https://example.org/admin' });
  assert.equal((await http(other.pfad, { cookies: {} })).headers.get('location'), '/admin');
  const tunnel = await ask('anmelden', { ziel: '/admin' });
  assert.equal((await http(tunnel.pfad, { cookies: {}, headers: { 'cf-connecting-ip': '203.0.113.9' } })).status, 403);
  assert.equal((await http(tunnel.pfad, { cookies: {} })).headers.get('location'), '/admin');
});

test('Foto einlesen: das Programm erkennt den Text, Leistungen landen beim Kunden, das Foto wird gelöscht', async () => {
  const token = await csrf();
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(400_000, 7)]);
  const upload = (body, extra = {}) => http('/admin/einlesen/bild?branche=friseur', { method: 'POST', body, headers: { 'content-type': 'image/jpeg', 'x-csrf': token, ...extra } });
  assert.equal((await upload(jpeg)).status, 409, 'Das Programm hat noch nicht gemeldet, dass es lesen kann');
  tell({ typ: 'kann', liste: ['lesen', 'diktat'] });
  assert.equal((await ask('anmelden')).typ, 'antwort'); // danach ist die Meldung angekommen
  assert.equal((await upload(jpeg, { 'x-csrf': 'falsch' })).status, 403);
  assert.equal((await upload(Buffer.from('kein Bild, nur Text'))).status, 415);
  let seen = null;
  answers.lesen = (msg) => {
    seen = readFileSync(msg.datei).length;
    writeFileSync(msg.bild, 'gerade');
    return { teile: [{ text: 'Damenhaarschnitt', x: 0.1, y: 0.2, w: 0.3, h: 0.03 }, { text: '45,00', x: 0.7, y: 0.201, w: 0.1, h: 0.03 }, { text: 'Di - Fr 9:00 - 18:00', x: 0.1, y: 0.5, w: 0.3, h: 0.03 }] };
  };
  const res = await upload(jpeg);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(seen, jpeg.length, 'Bild kommt unverändert an');
  assert.deepEqual(data.services, [{ name: 'Damenhaarschnitt', minutes: 45, cents: 4500, from: false, guessed: true, row: 0 }]);
  assert.deepEqual([data.pieces[0].row, data.pieces[1].row, data.hours.fr, data.image], [0, 0, '09:00-18:00', `data:image/jpeg;base64,${Buffer.from('gerade').toString('base64')}`]);
  assert.deepEqual(readdirSync(path.join(dir, 'einlesen')), []);

  const made = await http('/admin/kunden/neu', form({ _csrf: token, name: 'Friseur Huber', category: 'friseur' }));
  const client = made.headers.get('location').match(/kunden\/(\d+)/)[1];
  const save = (body) => http(`/admin/kunden/${client}/einlesen`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ _csrf: token, ...body }) });
  assert.equal((await save({ services: [] })).status, 400);
  assert.equal((await save({ hours: { mo: 'Unsinn' } })).status, 400);
  const saved = await (await save({ services: [...data.services, { name: 'Bart', minutes: 9999, cents: null }, { name: ' ' }], hours: data.hours, replace: true })).json();
  assert.equal(saved.ok, true);
  const page = await (await http(`/admin/kunden/${client}`)).text();
  const names = [...page.matchAll(/class="svc-row">[\s\S]*?name="name" value="([^"]+)"[\s\S]*?name="duration_min"[^>]*value="(\d+)"[\s\S]*?name="price" value="([^"]*)"/g)].map((m) => m.slice(1, 4));
  assert.deepEqual(names, [['Damenhaarschnitt', '45', '45,00'], ['Bart', '600', '']], 'Vorschläge der Branche sind ersetzt');
  assert.match(page, /value="09:00-18:00"/);

  answers.lesen = () => ({ fehler: 'kaputt' });
  assert.equal((await upload(jpeg)).status, 502);
});

test('KI auf dem Computer schreibt mit, solange kein Schlüssel für Gemini da ist', async () => {
  tell({ typ: 'ki', bereit: true, name: 'Apple Intelligence' });
  answers.ki = (msg) => ({ text: `- ${msg.prompt.includes('Huber') ? 'Chefin: Frau Huber' : '?'}\n- ${msg.system.includes('Erfinde nichts') ? 'Termine im Buch' : '?'}` });
  const token = await csrf();
  const lead = (await http('/admin/leads/neu', form({ _csrf: token, name: 'Salon Huber', city: 'Wels' }))).headers.get('location').match(/leads\/(\d+)/)[1];
  const res = await http(`/admin/leads/${lead}/notiz`, form({ _csrf: token, text: 'Frau Huber ist die Chefin, die Termine stehen noch im Buch und das Telefon läutet ständig. In zwei Wochen wieder melden.' }));
  assert.match(decodeURIComponent(res.headers.get('location')), /Notiz gespeichert\. Wiedervorlage am \p{L}{2}, \d{2}\.\d{2}\.\d{4}\./u);
  const page = await (await http(`/admin/leads/${lead}`)).text();
  assert.match(page, /- Chefin: Frau Huber\n- Termine im Buch/);
  assert.match(page, /Apple Intelligence/);
  // Datenschutzseite nennt Gemini nur, wenn Gemini wirklich mitliest
  assert.doesNotMatch(await (await http('/b/friseur-huber/datenschutz')).text(), /Gemini/);
  tell({ typ: 'ki', bereit: false });
});

test('Ereignisse und Stand kommen beim Programm an, Beispieldaten nicht', async () => {
  const token = await csrf();
  tell({ typ: 'stand' });
  const before = await next('stand');
  assert.equal(before.eingerichtet, true);
  const day = new Date(Date.now() + 86_400_000 * 3).toISOString().slice(0, 10);
  const page = await (await http('/admin/kunden')).text();
  const client = page.match(/\/admin\/kunden\/(\d+)/)[1];
  await http(`/admin/kunden/${client}/leistungen`, form({ _csrf: token, name: 'Test', duration_min: '30', price: '25' }));
  await http(`/admin/kunden/${client}/einlesen`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ _csrf: token, hours: Object.fromEntries(['mo', 'di', 'mi', 'do', 'fr', 'sa', 'so'].map((d) => [d, '08:00-18:00'])) }) });
  const key = (await (await http('/b/friseur-huber')).text()).match(/data-key="([^"]+)"/)[1];
  const service = (await (await http(`/api/w/${key}/config`)).json()).services.at(-1);
  const { slots } = await (await http(`/api/w/${key}/slots?service=${service.id}&date=${day}`)).json();
  const booked = await http(`/api/w/${key}/buchen`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ service_id: service.id, date: day, start: slots[0], customer_name: 'Eva Beispiel', customer_phone: '0664 1234567', consent: true }) });
  assert.equal(booked.status, 200, await booked.clone().text());
  const event = await next('ereignis');
  assert.deepEqual([event.art, event.betrieb, event.betrag, event.pfad], ['buchung', 'Friseur Huber', 2500, `/admin/kunden/${client}`]);
  assert.equal(event.was, 'Test');
  assert.match(event.wann, /^\S+, \d{1,2}\.\d{1,2}\. \d\d:\d\d$/, 'Zeitpunkt steht einzeln bereit, für den Bon');
  assert.doesNotMatch(JSON.stringify(event), /Eva/, 'Namen von Kundinnen und Kunden verlassen das Cockpit nicht');
  const stand = await next('stand', (m) => m.gebucht > before.gebucht);
  assert.equal(stand.betriebe, 1);
});

test('Ende: schliesst das Programm die Leitung, beendet sich der Server', async () => {
  const ended = new Promise((r) => { child.once('exit', r); });
  child.stdin.end();
  assert.equal(await ended, 0);
});
