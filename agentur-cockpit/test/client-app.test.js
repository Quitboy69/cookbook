// End-to-End fuer die Kunden-App (/app): Zugangsdaten aus dem Cockpit, Anmeldung, freie Zeiten,
// Leistungen, Termine, strikte Trennung der Firmen und automatische Sperre ohne Zahlung.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'cockpit-app-'));
process.env.ADMIN_PASSWORD = 'test-passwort-123';

const http = await import('node:http');
const { createApp } = await import('../src/server.js');
const { all, get, run } = await import('../src/db.js');
const { addDays, today, weekdayKey } = await import('../src/lib/dates.js');

let server;
let base;
let a;
let b;
const admin = { cookie: '', csrf: '' };
const appA = { cookie: '', csrf: '' };
const appB = { cookie: '', csrf: '' };
let passA = '';
let passB = '';

before(async () => {
  server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

async function req(who, method, url, form) {
  const headers = who ? { cookie: who.cookie } : {};
  let body;
  if (form) {
    headers['content-type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(form).toString();
  }
  const res = await fetch(base + url, { method, headers, body, redirect: 'manual' });
  const set = res.headers.get('set-cookie');
  if (set && who) who.cookie = set.split(';')[0];
  return res;
}
const csrfOf = async (who, url) => (await (await req(who, 'GET', url)).text()).match(/name="_csrf" value="([^"]+)"/)[1];
const passwordOf = (page) => page.match(/Passwort<\/th><td><strong[^>]*>([a-z0-9-]+)</)[1];

test('Cockpit erzeugt Zugangsdaten je Firma – Passwort nur einmal sichtbar, gespeichert als Hash', async () => {
  assert.equal((await req(admin, 'POST', '/login', { password: 'test-passwort-123' })).status, 303);
  admin.csrf = await csrfOf(admin, '/admin');
  for (const name of ['Friseur Haarscharf', 'Studio Zwei']) {
    await req(admin, 'POST', '/admin/kunden/neu', { _csrf: admin.csrf, name, category: 'friseur', city: 'Graz', phone: '0316 1', email: 'salon@example.org' });
  }
  [a, b] = all('SELECT * FROM clients ORDER BY id');
  let res = await req(admin, 'POST', `/admin/kunden/${a.id}/app-zugang`, { _csrf: admin.csrf });
  assert.equal(res.status, 200);
  const sheet = await res.text();
  passA = passwordOf(sheet);
  assert.match(passA, /^[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/);
  assert.ok(sheet.includes(a.slug));
  passB = passwordOf(await (await req(admin, 'POST', `/admin/kunden/${b.id}/app-zugang`, { _csrf: admin.csrf })).text());
  assert.notEqual(passA, passB);
  const stored = get('SELECT * FROM client_logins WHERE client_id = ?', a.id);
  assert.equal(stored.username, a.slug);
  assert.ok(stored.password_hash.startsWith('scrypt$') && !stored.password_hash.includes(passA));
  // Kundenseite zeigt nur den Benutzernamen, nie das Passwort
  const detail = await (await req(admin, 'GET', `/admin/kunden/${a.id}`)).text();
  assert.ok(detail.includes('Neues Passwort erzeugen') && !detail.includes(passA));
});

test('Anmeldung: falsches Passwort scheitert, richtige Daten fuehren in die eigene Firma', async () => {
  assert.equal((await req(null, 'GET', '/app/termine')).status, 303); // ohne Anmeldung -> Login
  assert.match(await (await req(null, 'GET', '/app')).text(), /Anmelden/);
  assert.equal((await req(appA, 'POST', '/app/login', { benutzer: a.slug, passwort: 'falsch-falsch' })).status, 401);
  assert.equal((await req(appA, 'POST', '/app/login', { benutzer: a.slug, passwort: passB })).status, 401); // Passwort der anderen Firma
  assert.equal((await req(appA, 'POST', '/app/login', { benutzer: a.slug, passwort: passA })).status, 303);
  const home = await (await req(appA, 'GET', '/app')).text();
  assert.ok(home.includes('Friseur Haarscharf') && !home.includes('Studio Zwei'));
  appA.csrf = home.match(/name="_csrf" value="([^"]+)"/)[1];
  assert.equal((await req(appB, 'POST', '/app/login', { benutzer: b.slug, passwort: passB })).status, 303);
  appB.csrf = await csrfOf(appB, '/app');
  // Die App-Anmeldung oeffnet niemals das Cockpit
  assert.equal((await req(appA, 'GET', '/admin')).status, 303);
  assert.match((await req(appA, 'GET', '/admin')).headers.get('location'), /^\/login/);
});

test('Freie Zeiten: Betrieb stellt sie selbst ein, die Online-Buchung zeigt genau diese', async () => {
  const form = { _csrf: appA.csrf, min_notice_hours: '0', max_days_ahead: '30', slot_interval: '30', capacity: '1' };
  for (const k of ['mo', 'di', 'mi', 'do', 'fr', 'sa', 'so']) Object.assign(form, { [`open_${k}`]: '1', [`a1_${k}`]: '10:00', [`e1_${k}`]: '12:00', [`a2_${k}`]: '14:00', [`e2_${k}`]: '15:00' });
  // ohne Sicherheits-Token geht nichts
  assert.equal((await req(appA, 'POST', '/app/zeiten', { ...form, _csrf: 'falsch' })).status, 403);
  let res = await req(appA, 'POST', '/app/zeiten', form);
  assert.match(res.headers.get('location'), /ok=/);
  const saved = get('SELECT * FROM clients WHERE id = ?', a.id);
  assert.equal(JSON.parse(saved.opening_hours_json).mo, '10:00-12:00, 14:00-15:00');
  assert.equal(saved.slot_interval, 30);
  // Ende vor Anfang wird abgelehnt
  res = await req(appA, 'POST', '/app/zeiten', { ...form, a1_mo: '18:00', e1_mo: '09:00', a2_mo: '', e2_mo: '' });
  assert.match(res.headers.get('location'), /err=/);

  // eine Leistung mit 60 Minuten anlegen, alle anderen abschalten
  run('UPDATE services SET active = 0 WHERE client_id = ?', a.id);
  res = await req(appA, 'POST', '/app/leistungen', { _csrf: appA.csrf, name: 'Haarschnitt lang', duration_min: '60', price: '45,00' });
  assert.match(res.headers.get('location'), /ok=/);
  const svc = get("SELECT * FROM services WHERE client_id = ? AND name = 'Haarschnitt lang'", a.id);
  assert.equal(svc.price_cents, 4500);
  const day = addDays(today(a.timezone), 3);
  const slots = await (await req(null, 'GET', `/api/w/${a.bot_key}/slots?service=${svc.id}&date=${day}`)).json();
  assert.deepEqual(slots.slots, ['10:00', '10:30', '11:00', '14:00']);

  // Urlaub eintragen -> an dem Tag ist nichts buchbar; wieder entfernen -> buchbar
  await req(appA, 'POST', '/app/zeiten/frei', { _csrf: appA.csrf, von: day, bis: addDays(day, 1) });
  assert.deepEqual((await (await req(null, 'GET', `/api/w/${a.bot_key}/slots?service=${svc.id}&date=${day}`)).json()).slots, []);
  await req(appA, 'POST', '/app/zeiten/frei/entfernen', { _csrf: appA.csrf, tag: day });
  assert.equal((await (await req(null, 'GET', `/api/w/${a.bot_key}/slots?service=${svc.id}&date=${day}`)).json()).slots.length, 4);
  assert.ok(weekdayKey(day));
});

test('Termine: Online-Buchung erscheint in der App, Betrieb traegt selbst ein und sagt ab', async () => {
  const svc = get("SELECT * FROM services WHERE client_id = ? AND name = 'Haarschnitt lang'", a.id);
  const day = addDays(today(a.timezone), 3);
  let res = await fetch(`${base}/api/w/${a.bot_key}/buchen`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ service_id: svc.id, date: day, start: '10:00', customer_name: 'Erika Endkundin', customer_phone: '0664 1234567', consent: true }),
  });
  assert.equal(res.status, 200, await res.clone().text());
  let page = await (await req(appA, 'GET', '/app/termine')).text();
  assert.ok(page.includes('Erika Endkundin'));
  // derselbe Platz ist jetzt belegt: der Betrieb kann ihn nicht doppelt vergeben
  res = await req(appA, 'POST', '/app/termine', { _csrf: appA.csrf, service_id: svc.id, date: day, start: '10:00', customer_name: 'Doppelt', customer_phone: '0664 7654321' });
  assert.match(res.headers.get('location'), /err=/);
  res = await req(appA, 'POST', '/app/termine', { _csrf: appA.csrf, service_id: svc.id, date: day, start: '14:00', customer_name: 'Telefon Kunde', customer_phone: '0664 7654321' });
  assert.match(res.headers.get('location'), /ok=/);
  const mine = get("SELECT * FROM bookings WHERE client_id = ? AND customer_name = 'Telefon Kunde'", a.id);
  assert.equal(mine.source, 'betrieb');
  res = await req(appA, 'POST', `/app/termine/${mine.id}/stornieren`, { _csrf: appA.csrf });
  assert.match(res.headers.get('location'), /ok=/);
  assert.equal(get('SELECT status FROM bookings WHERE id = ?', mine.id).status, 'storniert');
});

test('Firmen sind strikt getrennt: B sieht und aendert nichts von A', async () => {
  const booking = get("SELECT * FROM bookings WHERE client_id = ? AND customer_name = 'Erika Endkundin'", a.id);
  const svc = get("SELECT * FROM services WHERE client_id = ? AND name = 'Haarschnitt lang'", a.id);
  assert.ok(!(await (await req(appB, 'GET', '/app/termine')).text()).includes('Erika Endkundin'));
  let res = await req(appB, 'POST', `/app/termine/${booking.id}/stornieren`, { _csrf: appB.csrf });
  assert.match(res.headers.get('location'), /err=/);
  assert.equal(get('SELECT status FROM bookings WHERE id = ?', booking.id).status, 'bestaetigt');
  res = await req(appB, 'POST', `/app/leistungen/${svc.id}`, { _csrf: appB.csrf, name: 'Gekapert', duration_min: '5', loeschen: '1' });
  assert.match(res.headers.get('location'), /err=/);
  assert.equal(get('SELECT name FROM services WHERE id = ?', svc.id).name, 'Haarschnitt lang');
  // Token der Firma A gilt nicht in der Sitzung von B
  assert.equal((await req(appB, 'POST', '/app/zeiten/frei', { _csrf: appA.csrf, von: addDays(today(), 5) })).status, 403);
});

test('Keine Zahlung bestaetigt -> App und Online-Buchung schalten sich ab; nach Zahlung laeuft alles weiter', async () => {
  const svc = get("SELECT * FROM services WHERE client_id = ? AND name = 'Haarschnitt lang'", a.id);
  const day = addDays(today(a.timezone), 4);
  // Probezeit abgelaufen, keine Zahlung erfasst -> der Kill-Switch greift ohne weiteres Zutun
  run("UPDATE clients SET status = 'test', paid_until = ? WHERE id = ?", addDays(today(a.timezone), -1), a.id);
  let res = await req(appA, 'GET', '/app');
  assert.equal(res.status, 403);
  assert.match(await res.text(), /Zugang pausiert/);
  assert.equal((await req(appA, 'GET', '/app/zeiten')).status, 403);
  res = await req(appA, 'POST', '/app/leistungen', { _csrf: appA.csrf, name: 'Trotzdem', duration_min: '30' });
  assert.equal(res.status, 403);
  assert.equal(get("SELECT COUNT(*) AS n FROM services WHERE name = 'Trotzdem'").n, 0);
  res = await fetch(`${base}/api/w/${a.bot_key}/buchen`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ service_id: svc.id, date: day, start: '10:00', customer_name: 'Zu Spaet', customer_phone: '0664 1234567', consent: true }),
  });
  assert.notEqual(res.status, 200);
  // Firma B zahlt und laeuft weiter
  assert.equal((await req(appB, 'GET', '/app')).status, 200);
  // Zahlung im Cockpit erfassen -> sofort wieder offen, alles noch da
  res = await req(admin, 'POST', `/admin/kunden/${a.id}/zahlung`, { _csrf: admin.csrf, monate: '1', methode: 'ueberweisung', betrag: '49' });
  assert.equal(res.status, 303);
  res = await req(appA, 'GET', '/app/leistungen');
  assert.equal(res.status, 200);
  assert.match(await res.text(), /Haarschnitt lang/);
});

test('Passwort: Betrieb aendert es selbst; neues Cockpit-Passwort wirft alle Anmeldungen raus', async () => {
  let res = await req(appA, 'POST', '/app/konto/passwort', { _csrf: appA.csrf, alt: 'falsch', neu: 'mein-neues-passwort', neu2: 'mein-neues-passwort' });
  assert.match(res.headers.get('location'), /err=/);
  res = await req(appA, 'POST', '/app/konto/passwort', { _csrf: appA.csrf, alt: passA, neu: 'mein-neues-passwort', neu2: 'mein-neues-passwort' });
  assert.match(res.headers.get('location'), /ok=/);
  const second = { cookie: '' };
  assert.equal((await req(second, 'POST', '/app/login', { benutzer: a.slug, passwort: passA })).status, 401);
  assert.equal((await req(second, 'POST', '/app/login', { benutzer: a.slug, passwort: 'mein-neues-passwort' })).status, 303);
  // Cockpit erzeugt ein neues Passwort -> alte Sitzungen und altes Passwort sind ungueltig
  const fresh = passwordOf(await (await req(admin, 'POST', `/admin/kunden/${a.id}/app-zugang`, { _csrf: admin.csrf })).text());
  assert.equal((await req(appA, 'GET', '/app/termine')).status, 303);
  assert.equal((await req({ cookie: '' }, 'POST', '/app/login', { benutzer: a.slug, passwort: 'mein-neues-passwort' })).status, 401);
  assert.equal((await req({ cookie: '' }, 'POST', '/app/login', { benutzer: a.slug, passwort: fresh })).status, 303);
  // Zugang loeschen -> keine Anmeldung mehr
  await req(admin, 'POST', `/admin/kunden/${a.id}/app-zugang/loeschen`, { _csrf: admin.csrf });
  assert.equal((await req({ cookie: '' }, 'POST', '/app/login', { benutzer: a.slug, passwort: fresh })).status, 401);
});
