// Stadt-Netzwerk "Heute frei": Sichtbarkeit, Buchen, Kombi-Termine (alles oder nichts), Datenschutz, Zusage-Link ueber HTTP.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';

process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'cockpit-netz-'));
process.env.ADMIN_PASSWORD = 'test-passwort-123';
delete process.env.SMTP_HOST;

const http = await import('node:http');
const { createApp } = await import('../src/server.js');
const { openDb, useDb, all, get, run } = await import('../src/db.js');
const { addDays, nowInTz } = await import('../src/lib/dates.js');
const { BookingError, cancelBooking, createBooking } = await import('../src/services/bookings.js');
const { setClientStatus } = await import('../src/services/billing.js');
const { setClientMeta } = await import('../src/services/catalog.js');
const { createClient } = await import('../src/services/clients.js');
const N = await import('../src/services/network.js');
const { joinWaitlist } = await import('../src/services/retter.js');
const { clearSettingsCache, saveSettings } = await import('../src/settings.js');

const TZ = 'Europe/Vienna';
const HOURS = Object.fromEntries(['mo', 'di', 'mi', 'do', 'fr', 'sa', 'so'].map((d) => [d, '08:00-18:00']));
const DAY = addDays(nowInTz(TZ).date, 1);
const PERSON = { customer_name: 'Erika Muster', customer_phone: '0664 1234567', customer_email: 'erika@example.org', consent: true };

let server, base;
let garage, salon, nails, rival;

function shop(name, category, lat, lon, services, { netz = true } = {}) {
  const id = createClient({ name, category, city: 'Wels', street: `${name} 1`, postcode: '4600', timezone: TZ, opening_hours: HOURS, notify_email: `${category}@example.org`, monthly_price_cents: 4900 }, { withTemplates: false });
  run('UPDATE clients SET lat = ?, lon = ?, slot_interval = 15, min_notice_hours = 0 WHERE id = ?', lat, lon, id);
  services.forEach(([n, d, p], i) => run('INSERT INTO services (client_id, name, duration_min, price_cents, sort) VALUES (?, ?, ?, ?, ?)', id, n, d, p, i));
  if (netz) setClientMeta(id, { netz: '1' });
  return get('SELECT * FROM clients WHERE id = ?', id);
}
const svc = (c, i = 0) => all('SELECT * FROM services WHERE client_id = ? ORDER BY sort', c.id)[i];

before(async () => {
  server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

beforeEach(() => {
  useDb(openDb(':memory:'));
  clearSettingsCache();
  saveSettings({ heute_enabled: '1', agency_city: 'Wels', default_timezone: TZ });
  garage = shop('Kfz Huber', 'werkstatt', 48.1575, 14.0245, [['Service', 180, 18900]]);
  salon = shop('Salon Mitte', 'friseur', 48.158, 14.026, [['Haarschnitt', 45, 3900], ['Farbe', 120, 8900]]);
  nails = shop('Nagelstudio Lila', 'nagelstudio', 48.1569, 14.0235, [['Maniküre', 45, 3500]]);
  rival = shop('Haarwerk', 'friseur', 48.1572, 14.0247, [['Haarschnitt', 30, 2900]], { netz: false });
});

const json = async (url, body, headers = {}) => {
  const res = await fetch(base + url, body ? { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) } : { headers });
  return { status: res.status, data: await res.json().catch(() => null) };
};

test('Heute frei ist erst nach dem Einschalten öffentlich – und zeigt nur Betriebe, die zugestimmt haben', async () => {
  const names = (await json(`/api/heute?tag=${DAY}`)).data.shops.map((s) => s.name).sort();
  assert.deepEqual(names, ['Kfz Huber', 'Nagelstudio Lila', 'Salon Mitte'], 'Haarwerk hat nicht zugestimmt');
  saveSettings({ heute_enabled: '0' });
  assert.equal((await fetch(`${base}/heute`)).status, 404);
  assert.equal((await json(`/api/heute?tag=${DAY}`)).status, 404);
  assert.equal((await json('/api/heute/buchen', { ...PERSON, slug: salon.slug, service_id: svc(salon).id, date: DAY, start: '10:00' })).status, 404);
  assert.equal(all('SELECT * FROM bookings').length, 0);
});

test('Seite /heute: kein Konto, keine Daten anderer Personen, Quellenangabe der Karte', async () => {
  createBooking(salon, { ...PERSON, customer_name: 'Geheime Person', service_id: svc(salon).id, date: DAY, start: '10:00' });
  const page = await (await fetch(`${base}/heute?tag=${DAY}`)).text();
  assert.match(page, /noch frei/);
  assert.match(page, /OpenStreetMap/);
  assert.doesNotMatch(page, /Geheime Person|1234567|erika@/);
  const { data } = await json(`/api/heute?tag=${DAY}`);
  assert.doesNotMatch(JSON.stringify(data), /Geheime|1234567|erika@/);
  assert.ok(!data.shops.find((s) => s.slug === salon.slug).services[0].slots.includes('10:00'), 'belegte Zeit fehlt');
});

test('Wer nicht zahlt, verschwindet sofort aus dem Netzwerk', async () => {
  setClientStatus(salon.id, 'pausiert');
  const { data } = await json(`/api/heute?tag=${addDays(DAY, 1)}`);
  assert.ok(!data.shops.some((s) => s.slug === salon.slug));
  const r = await json('/api/heute/buchen', { ...PERSON, slug: salon.slug, service_id: svc(salon).id, date: DAY, start: '10:00' });
  assert.equal(r.status, 409);
});

test('Buchen über Heute frei: Termin steht, doppelt geht nicht, Zustimmung ist Pflicht', async () => {
  const body = { ...PERSON, slug: salon.slug, service_id: svc(salon).id, date: DAY, start: '10:00' };
  assert.equal((await json('/api/heute/buchen', { ...body, consent: false })).status, 400);
  assert.equal((await json('/api/heute/buchen', { ...body, website: 'spam' })).status, 400);
  const ok = await json('/api/heute/buchen', body);
  assert.equal(ok.status, 200);
  assert.equal(ok.data.booking.start, '10:00');
  assert.equal(get('SELECT * FROM bookings').source, 'heute');
  assert.equal((await fetch(base + ok.data.calendar)).headers.get('content-type'), 'text/calendar; charset=utf-8');
  assert.equal((await json('/api/heute/buchen', body)).status, 409);
  assert.equal(N.networkStats(salon.id).count, 1);
  assert.equal(N.networkStats(salon.id).cents, 3900);
});

test('Nach der Werkstatt-Buchung: Vorschläge für währenddessen – zu Fuß erreichbar und rechtzeitig zurück', () => {
  const b = createBooking(garage, { ...PERSON, service_id: svc(garage).id, date: DAY, start: '09:00' });
  const list = N.comboSuggestions(garage, b);
  assert.deepEqual(list.map((x) => x.shop).sort(), ['Nagelstudio Lila', 'Salon Mitte']);
  for (const x of list) {
    assert.equal(x.kind, 'waehrend');
    assert.ok(x.walk <= 20);
    assert.ok(x.start >= '09:05', 'erst Auto abgeben, dann hingehen');
    assert.ok(x.start < '12:00');
  }
});

test('Nach dem Friseur nie die Konkurrenz vorschlagen, und nur wenn beide mitmachen', () => {
  setClientMeta(rival.id, { netz: '1' });
  const b = createBooking(salon, { ...PERSON, service_id: svc(salon).id, date: DAY, start: '10:00' });
  const list = N.comboSuggestions(salon, b);
  assert.deepEqual(list.map((x) => x.shop), ['Nagelstudio Lila']);
  assert.equal(list[0].kind, 'danach');
  assert.ok(list[0].start >= '10:45');
  setClientMeta(salon.id, { netz: null });
  assert.equal(N.comboSuggestions(get('SELECT * FROM clients WHERE id = ?', salon.id), b).length, 0);
});

test('Kombi-Planer: Friseur während das Auto in der Werkstatt ist spart Zeit', async () => {
  const { status, data } = await json('/api/heute/plan', { date: DAY, picks: [{ slug: garage.slug, service_id: svc(garage).id }, { slug: salon.slug, service_id: svc(salon).id }] });
  assert.equal(status, 200);
  assert.ok(data.plans.length >= 1);
  const p = data.plans[0];
  assert.equal(p.total, 18900 + 3900);
  assert.ok(p.saved > 0, 'die Termine überlappen, also wird Zeit gespart');
  assert.equal(p.steps[0].shop, 'Kfz Huber', 'zuerst abgeben');
  assert.ok(p.steps[1].start > p.steps[0].start);
  assert.equal((await json('/api/heute/plan', { date: DAY, picks: [{ slug: garage.slug, service_id: svc(garage).id }] })).status, 409);
});

test('Kombi buchen ist alles oder nichts – und kein Betrieb erfährt vom anderen', async () => {
  const items = [{ slug: garage.slug, service_id: svc(garage).id, start: '09:00' }, { slug: salon.slug, service_id: svc(salon).id, start: '09:30' }];
  // Die zweite Zeit ist inzwischen weg: es darf gar nichts gebucht werden
  const taken = createBooking(salon, { ...PERSON, service_id: svc(salon).id, date: DAY, start: '09:30' });
  const fail = await json('/api/heute/kombi', { ...PERSON, date: DAY, items });
  assert.equal(fail.status, 409);
  assert.match(fail.data.error, /Salon Mitte.*nichts gebucht/s);
  assert.equal(all('SELECT * FROM bookings WHERE client_id = ?', garage.id).length, 0);
  cancelBooking(taken.id, { by: 'admin', refill: false });

  const ok = await json('/api/heute/kombi', { ...PERSON, date: DAY, items });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(ok.data.bookings.length, 2);
  await new Promise((r) => setTimeout(r, 60));
  const toGarage = all("SELECT * FROM outbox WHERE recipient = 'werkstatt@example.org'").map((m) => m.subject + m.body).join('\n');
  assert.match(toGarage, /Service/);
  assert.doesNotMatch(toGarage, /Salon Mitte|Haarschnitt|Kombi/i);
  const rows = all("SELECT * FROM bookings WHERE status = 'bestaetigt'");
  assert.equal(new Set(rows.map((r) => r.combo)).size, 1);
  assert.throws(() => N.bookCombo({ date: DAY, items: [items[0]], ...PERSON }), BookingError);
});

test('Assistent auf der Kundenseite nennt passende Termine nur bei Betrieben im Netzwerk', async () => {
  const form = { ...PERSON, service_id: svc(salon).id, date: DAY, start: '11:00' };
  const a = await json(`/api/w/${salon.bot_key}/buchen`, form);
  assert.equal(a.data.combo.length, 1);
  assert.match(a.data.combo[0].url, /\/heute\?tag=.*shop=nagelstudio-lila/);
  const b = await json(`/api/w/${rival.bot_key}/buchen`, { ...form, service_id: svc(rival).id });
  assert.deepEqual(b.data.combo, []);
});

test('Vorführ-Betriebe sind nie öffentlich zu sehen', async () => {
  const demo = shop('Demo Salon', 'friseur', 48.157, 14.025, [['Haarschnitt', 30, 3000]]);
  setClientMeta(demo.id, { demo: '1' });
  assert.ok(!(await json(`/api/heute?tag=${DAY}&demo=1`)).data.shops.some((s) => s.name === 'Demo Salon'));
  const login = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=test-passwort-123' });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const seen = (await json(`/api/heute?tag=${DAY}&demo=1`, null, { cookie })).data.shops.map((s) => s.name);
  assert.ok(seen.includes('Demo Salon'), 'eingeloggt mit demo=1 schon');
});

test('Zusage-Link: Seite öffnen, zusagen, zweite Person ist zu spät, Kalenderdatei', async () => {
  const first = createBooking(salon, { ...PERSON, service_id: svc(salon).id, date: DAY, start: '14:00' });
  for (const n of [1, 2]) joinWaitlist(salon, { service_id: svc(salon).id, customer_name: `Person ${n}`, customer_phone: `0664 200000${n}`, customer_email: `p${n}@example.org`, date_from: DAY, date_to: DAY });
  cancelBooking(first.id, { by: 'kunde' });
  const [one, two] = all('SELECT * FROM offers ORDER BY id');
  const page = await (await fetch(`${base}/retten/${one.token}`)).text();
  assert.match(page, /Ja, ich nehme ihn/);
  assert.doesNotMatch(page, /Person 2/);
  const claim = await fetch(`${base}/retten/${one.token}`, { method: 'POST', redirect: 'manual' });
  assert.equal(claim.status, 303);
  const done = await (await fetch(base + claim.headers.get('location'))).text();
  assert.match(done, /Der Termin gehört Ihnen/);
  assert.equal((await fetch(base + done.match(/\/termin\/[^"]+\.ics/)[0])).status, 200);
  assert.match(await (await fetch(`${base}/retten/${two.token}`)).text(), /Jemand war schneller/);
  assert.equal((await json(`/api/retten/${two.token}`)).data.state, 'vergeben');
  assert.equal((await fetch(`${base}/retten/gibt-es-nicht`)).status, 404);
});

test('Vollgebucht ist nicht geschlossen: Warteliste statt Sackgasse', async () => {
  const { bookingsOnDate } = await import('../src/services/bookings.js');
  for (let h = 8; h < 18; h++) for (const m of ['00', '45']) {
    const start = `${String(h).padStart(2, '0')}:${m}`;
    try { createBooking(nails, { ...PERSON, service_id: svc(nails).id, date: DAY, start }); } catch { /* ueberlappt */ }
  }
  for (const start of ['08:00', '08:45', '09:30', '10:15', '11:00', '11:45', '12:30', '13:15', '14:00', '14:45', '15:30', '16:15', '17:00']) try { createBooking(nails, { ...PERSON, service_id: svc(nails).id, date: DAY, start }); } catch { /* belegt */ }
  let { data } = await json(`/api/heute?tag=${DAY}`);
  const left = data.shops.find((s) => s.slug === nails.slug)?.services[0].slots.length || 0;
  if (left) { // Restluecken schliessen
    run('UPDATE clients SET slot_interval = 45 WHERE id = ?', nails.id);
    for (const slot of data.shops.find((s) => s.slug === nails.slug).services[0].slots) try { createBooking(nails, { ...PERSON, service_id: svc(nails).id, date: DAY, start: slot }, { force: true }); } catch { /* belegt */ }
    data = (await json(`/api/heute?tag=${DAY}`)).data;
  }
  assert.ok(bookingsOnDate(nails.id, DAY).length > 5);
  assert.ok(!data.shops.some((s) => s.slug === nails.slug));
  const full = data.full.find((s) => s.slug === nails.slug);
  assert.equal(full.waitlist, true);
  const join = await json('/api/heute/warteliste', { ...PERSON, slug: nails.slug, service_id: svc(nails).id, date: DAY, days: 0, daytime: 'egal' });
  assert.equal(join.status, 200, JSON.stringify(join.data));
  assert.equal(get('SELECT * FROM waitlist').date_to, DAY);
  // Geschlossen: gar nicht anzeigen
  run('UPDATE clients SET closed_dates = ? WHERE id = ?', DAY, nails.id);
  await new Promise((r) => setTimeout(r, 5));
  createBooking(salon, { ...PERSON, service_id: svc(salon).id, date: DAY, start: '08:00' }); // leert den Zwischenspeicher
  assert.ok(!(await json(`/api/heute?tag=${DAY}`)).data.full.some((s) => s.slug === nails.slug));
});

test('Nach Ladenschluss zeigt die Seite gleich den nächsten freien Tag', async () => {
  const shut = JSON.stringify({ ...HOURS, [['so', 'mo', 'di', 'mi', 'do', 'fr', 'sa'][new Date(`${nowInTz(TZ).date}T12:00:00Z`).getUTCDay()]]: '' });
  run('UPDATE clients SET opening_hours_json = ?', shut);
  const page = await (await fetch(`${base}/heute`)).text();
  const data = JSON.parse(page.match(/id="daten">(.*?)<\/script>/s)[1]);
  assert.equal(data.date, DAY);
  assert.equal(data.late, true);
  assert.match(page, /id="tagwort">Morgen</);
});
