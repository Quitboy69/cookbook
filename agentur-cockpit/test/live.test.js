// Lebendiges Cockpit: Live-Strom, Stadtpuls, Schnellsuche, Klinken-Tour, naechster Zug – und Vorfuehrungen, die nie in echten Zahlen auftauchen.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'cockpit-live-'));
process.env.ADMIN_PASSWORD = 'test-passwort-123';
delete process.env.SMTP_HOST;

const http = await import('node:http');
const { createApp } = await import('../src/server.js');
const { get, run } = await import('../src/db.js');
const { addDays, nowInTz, today } = await import('../src/lib/dates.js');
const { publish, recentEvents } = await import('../src/lib/live.js');
const { createBooking } = await import('../src/services/bookings.js');
const { createOneTimeInvoice, createQuote, setClientMeta } = await import('../src/services/catalog.js');
const { createClient } = await import('../src/services/clients.js');
const { nextMoves } = await import('../src/services/next-move.js');
const { pulseData, pulseHistory } = await import('../src/services/pulse.js');
const { bestOrder, planTour, tourStops } = await import('../src/services/tour.js');
const { getSettings } = await import('../src/settings.js');

const HOURS = Object.fromEntries(['mo', 'di', 'mi', 'do', 'fr', 'sa', 'so'].map((d) => [d, '00:00-24:00']));
const TZ = getSettings().default_timezone;
let server, base, cookie, shop;

async function req(url, { method = 'GET', form, as = cookie } = {}) {
  const res = await fetch(base + url, { method, redirect: 'manual', headers: { cookie: as || '', ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) }, body: form ? new URLSearchParams(form) : undefined });
  const text = await res.text();
  return { status: res.status, location: decodeURIComponent(res.headers.get('location') || ''), text, json: () => JSON.parse(text), set: res.headers.get('set-cookie') };
}
function client(name, meta = {}) {
  const id = createClient({ name, category: 'friseur', city: 'Wels', timezone: TZ, opening_hours: HOURS, monthly_price_cents: 4900 }, { withTemplates: false });
  run("INSERT INTO services (client_id, name, duration_min, price_cents) VALUES (?, 'Haarschnitt', 60, 4900)", id);
  run('UPDATE clients SET lat = 48.157, lon = 14.024 WHERE id = ?', id);
  setClientMeta(id, meta);
  return get('SELECT * FROM clients WHERE id = ?', id);
}
const book = (c, start, date = addDays(nowInTz(TZ).date, 1)) => createBooking(c, { service_id: get('SELECT id FROM services WHERE client_id = ?', c.id).id, date, start, customer_name: 'Geheime Person', customer_phone: '0664 1234567' }, { force: true });
let n = 0;
const lead = (name, lat, lon, more = {}) => {
  run('INSERT INTO leads (name, category, city, street, lat, lon, lead_score, has_booking, status, opening_hours, phone) VALUES (?,?,?,?,?,?,?,?,?,?,?)', name, more.category || 'friseur', more.city || 'Wels', `Gasse ${++n}`, lat, lon, more.score ?? 80, more.has_booking ?? null, more.status || 'neu', more.hours || null, '07242 1000');
  return get('SELECT * FROM leads ORDER BY id DESC LIMIT 1');
};

before(async () => {
  server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  cookie = (await req('/login', { method: 'POST', form: { password: 'test-passwort-123' }, as: '' })).set.split(';')[0];
  shop = client('Salon Anna');
});
after(() => server.close());

test('Live-Strom: Buchung kommt sofort an, ohne Namen der Endkundin, Vorführungen bleiben unsichtbar', async () => {
  assert.equal((await fetch(`${base}/admin/live/strom`, { redirect: 'manual' })).status, 303, 'nur angemeldet');
  const stop = new AbortController();
  const res = await fetch(`${base}/admin/live/strom`, { headers: { cookie }, signal: stop.signal });
  assert.match(res.headers.get('content-type'), /event-stream/);
  const reader = res.body.getReader();
  let text = new TextDecoder().decode((await reader.read()).value);
  book(client('Nur Vorführung', { demo: '1' }), '08:00');
  book(shop, '10:00');
  while (!text.includes('data:')) text += new TextDecoder().decode((await reader.read()).value);
  stop.abort();
  const event = JSON.parse(text.match(/data: (.*)/)[1]);
  assert.deepEqual([event.type, event.title, event.text, event.name, event.cents], ['buchung', 'Neue Buchung', 'Haarschnitt, morgen 10:00', 'Salon Anna', 4900]);
  assert.doesNotMatch(text, /Geheime|0664|Nur Vorführung/);
});

test('Nachfragen statt Dauerstrom: nur Neues, nach Neustart alles', async () => {
  const last = recentEvents().at(-1).id;
  book(shop, '12:00');
  const fresh = (await req(`/admin/live/daten?seit=${last}`)).json();
  assert.equal(fresh.events.length, 1);
  assert.equal(fresh.last, last + 1);
  assert.equal(fresh.numbers.booked, 2);
  assert.deepEqual((await req(`/admin/live/daten?seit=${fresh.last}`)).json().events, []);
  const all = (await req('/admin/live/daten?seit=99999')).json().events;
  assert.ok(all.length >= 2 && all.every((e) => !e.demo), 'kleinere Nummern nach einem Neustart werden erkannt');
});

test('Vorführungs-Kunden tauchen in keiner echten Zahl auf', async () => {
  const demo = client('Vorführ-Salon', { demo: '1' });
  book(demo, '09:00');
  const data = pulseData();
  assert.deepEqual(data.shops.map((s) => s.name), ['Salon Anna']);
  assert.equal(data.numbers.booked, 2);
  assert.ok(pulseHistory().every((e) => e.clientId === shop.id));
  for (const url of ['/admin', '/admin/buchungen?zeit=alle', '/admin/kalender', '/admin/finanzen', '/admin/export/kunden.csv', '/admin/export/buchungen.csv', '/admin/suche?q=salon', '/admin/live']) {
    const page = await req(url);
    assert.equal(page.status, 200, url);
    assert.ok(!page.text.includes('Vorführ-Salon'), url);
  }
});

test('Schnellsuche: jedes Wort zählt, Sonderzeichen sind harmlos', async () => {
  const l = lead('Haar 100% Schön_er', 48.2, 14.1);
  const find = async (q) => (await req(`/admin/suche?q=${encodeURIComponent(q)}`)).json().hits.map((h) => h.title);
  assert.deepEqual(await find('anna'), ['Salon Anna']);
  assert.deepEqual(await find('wels ann'), ['Salon Anna']);
  assert.deepEqual(await find('100%'), [l.name]);
  assert.deepEqual(await find('%'), [l.name]);
  assert.deepEqual(await find('_'), [l.name]);
  assert.deepEqual(await find("' OR 1=1 --"), []);
  assert.deepEqual(await find('   '), []);
  createQuote({ leadId: l.id, title: 'Test', items: [] });
  assert.ok((await find('schön')).includes(l.name));
  assert.equal((await find('AN-')).length, 1);
  run('DELETE FROM quotes');
  run('DELETE FROM leads');
});

test('Tour: beste Gegend, kurzer Weg, geschlossene Betriebe fallen weg', () => {
  const line = [0, 3, 1, 4, 2].map((i) => ({ lat: 48.15 + i * 0.002, lon: 14.02, i }));
  assert.ok(['01234', '43210'].includes(bestOrder(line).map((s) => s.i).join('')));
  assert.equal(bestOrder(line, { lat: 48.2, lon: 14.02 })[0].i, 4, 'beginnt beim naechsten Halt vom Standort aus');

  const near = [0, 1, 2, 3].map((i) => lead(`Nah ${i}`, 48.157 + i * 0.001, 14.024));
  const far = lead('Weit weg', 48.4, 14.5, { score: 99 });
  const closed = lead('Sonntags zu', 48.1575, 14.0245, { score: 99, hours: 'Mo-Fr 09:00-12:00' });
  const taken = lead('Hat schon Buchung', 48.1572, 14.0241, { has_booking: 1, score: 99 });
  const ids = planTour({ count: 8, date: '2027-01-04', time: '14:00' });
  assert.deepEqual(new Set(ids), new Set(near.map((l) => l.id)));
  for (const l of [far, closed, taken]) assert.ok(!ids.includes(l.id), l.name);
  const { stops, minutes, walking } = tourStops(ids, { date: '2027-01-04', time: '14:00' });
  assert.equal(stops[0].arrive, '14:00');
  assert.equal(minutes, walking + 40);
  assert.ok(stops.every((s, i) => !i || s.arrive > stops[i - 1].arrive));
  run('DELETE FROM leads');
  assert.deepEqual(planTour({}), []);
});

test('Tour im Cockpit: feste Adresse, Besuch eintragen, Halte bleiben stehen', async () => {
  for (let i = 0; i < 4; i++) lead(`Halt ${i}`, 48.157 + i * 0.001, 14.024);
  const plan = await req('/admin/tour?tag=2027-01-04&zeit=10:00');
  assert.equal(plan.status, 303);
  assert.match(plan.location, /ids=\d+,\d+,\d+,\d+&tag=2027-01-04&zeit=10:00/);
  const page = await req(plan.location);
  assert.match(page.text, /4 Besuche/);
  assert.match(page.text, /google\.com\/maps\/dir/);
  const id = Number(plan.location.match(/ids=(\d+)/)[1]);
  const csrf = page.text.match(/name="_csrf" value="([^"]+)"/)[1];
  assert.equal((await req(`/admin/tour/${id}/besuch`, { method: 'POST', form: { ergebnis: 'weg' } })).status, 403);
  const saved = await req(`/admin/tour/${id}/besuch`, { method: 'POST', form: { _csrf: csrf, ergebnis: 'weg', back: plan.location } });
  assert.match(saved.location, /^\/admin\/tour\?ids=.*&ok=/);
  const l = get('SELECT * FROM leads WHERE id = ?', id);
  assert.deepEqual([l.status, l.next_action_at], ['kontaktiert', addDays(today(TZ), 3)]);
  assert.match((await req(plan.location)).text, new RegExp(`class="fertig" id="halt-${id}"`));
  assert.equal((await req(`/admin/tour/${id}/besuch`, { method: 'POST', form: { _csrf: csrf, ergebnis: 'weg', back: 'https://boese.example/' } })).location.split('?')[0], '/admin/tour');
  assert.equal((await req(`/admin/tour/${id}/besuch`, { method: 'POST', form: { _csrf: csrf, ergebnis: 'quatsch' } })).status, 404);
  run('DELETE FROM leads');
});

test('Nächster Schritt: erst Geld, dann Wartende, dann neue Kunden', () => {
  run("UPDATE clients SET status = 'aktiv', paid_until = ? WHERE id = ?", addDays(today(TZ), 20), shop.id);
  assert.match(nextMoves()[0].go.url, /leads\/suche/);
  const l = lead('Friseur Eins', null, null, { has_booking: 0 });
  assert.deepEqual([nextMoves()[0].title, nextMoves()[0].extra.url], ['Friseur Eins besuchen', 'tel:072421000']);
  for (let i = 0; i < 3; i++) lead(`Nachbar ${i}`, 48.157 + i * 0.001, 14.024);
  assert.match(nextMoves()[0].title, /^3 Betriebe besuchen/);
  const q = createQuote({ leadId: l.id, title: 'Bot', items: [{ name: 'Bot', billing: 'monatlich', price_cents: 6900, qty: 1 }] });
  run("UPDATE quotes SET status = 'gesendet', created_at = datetime('now', '-5 days') WHERE id = ?", q);
  assert.match(nextMoves()[0].title, /Angebot bei Friseur Eins nachfassen/);
  assert.match(nextMoves()[0].why, /69,00 € im Monat/);
  run('UPDATE leads SET next_action_at = ? WHERE id = ?', today(TZ), l.id);
  assert.match(nextMoves()[0].title, /Bei Friseur Eins melden/);
  createOneTimeInvoice(shop.id, [{ name: 'Website', price_cents: 50000 }], { date: addDays(today(TZ), -20) });
  assert.match(nextMoves()[0].title, /Bei Salon Anna nachfragen/);
  run("UPDATE clients SET paid_until = ?, status = 'ueberfaellig' WHERE id = ?", addDays(today(TZ), -2), shop.id);
  assert.match(nextMoves()[0].title, /Salon Anna an die Zahlung erinnern/);
  assert.equal(nextMoves(3).length, 3);
});

test('Schreibtischhintergrund zeigt nur die Stadt: keine Knöpfe, kein Feed, aber die Quelle der Karte', async () => {
  const { status, text } = await req('/admin/live?schreibtisch=1');
  assert.equal(status, 200);
  assert.match(text, /data-modus="tisch"/);
  assert.match(text, /openstreetmap/);
  assert.doesNotMatch(text, /data-tu=|id="feed"|pl-zahlen/);
});

test('Seiten laden, Adressen für die Schnellsuche existieren', async () => {
  for (const url of ['/admin', '/admin/live', '/admin/mehr', '/assets/live.js', '/assets/puls.js', '/assets/puls.css', '/assets/tour.js']) assert.equal((await req(url)).status, 200, url);
  const page = (await req('/admin')).text;
  const { pages } = JSON.parse(page.match(/<script type="application\/json" id="cockpit">(.*?)<\/script>/)[1]);
  for (const p of pages) assert.ok([200, 303].includes((await req(p.url)).status), p.url);
});
