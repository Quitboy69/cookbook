// Luecken-Retter in Kunden-App und Cockpit ueber HTTP: speichern, anbieten, beenden – und strenge Trennung der Betriebe.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'cockpit-retter-app-'));
process.env.ADMIN_PASSWORD = 'test-passwort-123';
delete process.env.SMTP_HOST;

const http = await import('node:http');
const { createApp } = await import('../src/server.js');
const { all, get, run } = await import('../src/db.js');
const { addDays, nowInTz } = await import('../src/lib/dates.js');
const { createBooking } = await import('../src/services/bookings.js');
const { clientMeta } = await import('../src/services/catalog.js');
const { createLogin } = await import('../src/services/client-auth.js');
const { createClient } = await import('../src/services/clients.js');
const { joinWaitlist, retterConfig } = await import('../src/services/retter.js');

const TZ = 'Europe/Vienna';
const HOURS = Object.fromEntries(['mo', 'di', 'mi', 'do', 'fr', 'sa', 'so'].map((d) => [d, '00:00-24:00']));
const DAY = addDays(nowInTz(TZ).date, 2);
let server, base, a, b;
const who = { admin: '', a: '', b: '' };

async function req(name, method, url, form) {
  const res = await fetch(base + url, { method, redirect: 'manual', headers: { cookie: who[name], ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) }, body: form ? new URLSearchParams(form) : undefined });
  const cookie = res.headers.get('set-cookie');
  if (cookie && /=[^;]{20,}/.test(cookie)) who[name] = cookie.split(';')[0];
  return { status: res.status, location: decodeURIComponent(res.headers.get('location') || ''), text: await res.text() };
}
const csrfOf = async (name, url) => (await req(name, 'GET', url)).text.match(/name="_csrf" value="([^"]+)"/)[1];

function shop(name) {
  const id = createClient({ name, category: 'friseur', city: 'Wels', timezone: TZ, opening_hours: HOURS, monthly_price_cents: 4900 }, { withTemplates: false });
  run("INSERT INTO services (client_id, name, duration_min, price_cents) VALUES (?, 'Haarschnitt', 60, 4900)", id);
  const client = get('SELECT * FROM clients WHERE id = ?', id);
  return { client, service: get('SELECT * FROM services WHERE client_id = ?', id), login: createLogin(client) };
}
const book = (s, start, date = DAY) => createBooking(s.client, { service_id: s.service.id, date, start, customer_name: `Gast ${s.client.name}`, customer_phone: '0664 1234567' }, { force: true });

before(async () => {
  server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  a = shop('Salon Anna');
  b = shop('Salon Bernd');
  await req('admin', 'POST', '/login', { password: 'test-passwort-123' });
  for (const [k, s] of [['a', a], ['b', b]]) await req(k, 'POST', '/app/login', { benutzer: s.login.username, passwort: s.login.password });
});
after(() => server.close());

test('App: absagen mit und ohne Ersatzsuche, Suche sehen und beenden', async () => {
  const csrf = await csrfOf('a', '/app/luecken');
  joinWaitlist(a.client, { service_id: a.service.id, customer_name: 'Wartende Person', customer_phone: '0664 7654321', date_from: DAY, date_to: DAY });
  const one = book(a, '10:00');
  const two = book(a, '14:00');
  const kept = await req('a', 'POST', `/app/termine/${one.id}/stornieren`, { _csrf: csrf });
  assert.equal(kept.status, 303);
  assert.equal(all('SELECT * FROM gaps').length, 0, 'nur absagen: keine Suche');
  const search = await req('a', 'POST', `/app/termine/${two.id}/stornieren`, { _csrf: csrf, retten: '1' });
  assert.match(search.location, /^\/app\/luecken/);
  const gap = get('SELECT * FROM gaps');
  assert.equal(gap.status, 'offen');
  const page = (await req('a', 'GET', '/app/luecken')).text;
  assert.match(page, /Suche läuft/);
  assert.match(page, /Wartende Person/);
  assert.match(page, /wa\.me\/43664/);
});

test('Trennung: ein anderer Betrieb sieht und ändert nichts davon', async () => {
  const page = (await req('b', 'GET', '/app/luecken')).text;
  assert.doesNotMatch(page, /Wartende Person|Gast Salon Anna/);
  const csrf = await csrfOf('b', '/app/luecken');
  const gap = get('SELECT * FROM gaps');
  const entry = get('SELECT * FROM waitlist');
  await req('b', 'POST', '/app/luecken/stopp', { _csrf: csrf, gap: gap.id });
  await req('b', 'POST', '/app/luecken/austragen', { _csrf: csrf, id: entry.id });
  assert.equal(get('SELECT * FROM gaps').status, 'offen');
  assert.equal(get('SELECT * FROM waitlist').status, 'wartet');
  assert.equal((await req('b', 'POST', '/app/luecken/stopp', { gap: gap.id })).status, 403, 'ohne CSRF-Schutz geht nichts');
  await req('a', 'POST', '/app/luecken/stopp', { _csrf: await csrfOf('a', '/app/luecken'), gap: gap.id });
  assert.notEqual(get('SELECT * FROM gaps').status, 'offen');
});

test('App: Einstellungen und Zustimmung zum Netzwerk trifft der Betrieb selbst', async () => {
  const csrf = await csrfOf('b', '/app/luecken');
  await req('b', 'POST', '/app/luecken', { _csrf: csrf, retter: '1', netz: '1', blitz_prozent: '15', blitz_extra: 'Kaffee gratis', blitz_vorlauf: '45' });
  assert.deepEqual(retterConfig(b.client), { on: true, percent: 15, extra: 'Kaffee gratis', lead: 45, auto: false });
  assert.equal(clientMeta(b.client.id).netz, '1');
  assert.ok(!clientMeta(a.client.id).netz);
  await req('b', 'POST', '/app/luecken', { _csrf: csrf, blitz_prozent: '0', blitz_vorlauf: '30' });
  assert.equal(retterConfig(b.client).on, false);
  assert.ok(!clientMeta(b.client.id).netz, 'Zustimmung jederzeit widerrufbar');
});

test('Cockpit: Einstellungen je Kunde, absagen mit Ersatzsuche', async () => {
  const url = `/admin/kunden/${b.client.id}`;
  const csrf = await csrfOf('admin', url);
  await req('admin', 'POST', `${url}/retter`, { _csrf: csrf, retter: '1', blitz_prozent: '10', blitz_vorlauf: '30', netz: '1' });
  assert.equal(retterConfig(b.client).percent, 10);
  assert.equal(clientMeta(b.client.id).netz, '1');
  const x = book(b, '09:00');
  await req('admin', 'POST', `/admin/buchungen/${x.id}/stornieren`, { _csrf: csrf, retten: '1', back: url });
  const gap = get('SELECT * FROM gaps WHERE client_id = ?', b.client.id);
  assert.equal(gap.status, 'offen');
  assert.match((await req('admin', 'GET', url)).text, /Laufende Suchen/);
  await req('admin', 'POST', `${url}/retter/stopp`, { _csrf: csrf, gap: gap.id });
  assert.notEqual(get('SELECT * FROM gaps WHERE id = ?', gap.id).status, 'offen');
  assert.equal((await fetch(`${base}${url}/retter`, { method: 'POST', redirect: 'manual' })).status, 303, 'ohne Anmeldung zurück zum Login');
  assert.equal(retterConfig(b.client).percent, 10);
});
