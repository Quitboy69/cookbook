import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { beforeEach } from 'node:test';

process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), 'cockpit-retter-'));
delete process.env.SMTP_HOST;

const { openDb, useDb, all, get, run } = await import('../src/db.js');
const { addDays, nowInTz } = await import('../src/lib/dates.js');
const { onLive } = await import('../src/lib/live.js');
const { BookingError, cancelBooking, createBooking } = await import('../src/services/bookings.js');
const { setClientMeta } = await import('../src/services/catalog.js');
const { createClient } = await import('../src/services/clients.js');
const { clearSettingsCache } = await import('../src/settings.js');
const R = await import('../src/services/retter.js');

const TZ = 'Europe/Vienna';
const ALL_DAY = Object.fromEntries(['mo', 'di', 'mi', 'do', 'fr', 'sa', 'so'].map((d) => [d, '08:00-20:00']));
const today = () => nowInTz(TZ).date;
const TOMORROW = addDays(today(), 1);
const NEXT_WEEK = addDays(today(), 7);

let client;
let cut; // Haarschnitt, 60 Min, 45 €
let beard; // Bart, 20 Min, 12 €

function freshClient(extra = {}) {
  const id = createClient({ name: 'Salon Mitte', category: 'friseur', city: 'Wels', timezone: TZ, opening_hours: ALL_DAY, notify_email: 'salon@example.org', monthly_price_cents: 4900, ...extra }, { withTemplates: false });
  run("INSERT INTO services (client_id, name, duration_min, price_cents, sort) VALUES (?, 'Haarschnitt', 60, 4500, 0), (?, 'Bart', 20, 1200, 1)", id, id);
  return get('SELECT * FROM clients WHERE id = ?', id);
}

const serviceOf = (c, name) => get('SELECT * FROM services WHERE client_id = ? AND name = ?', c.id, name);
const book = (over = {}, opts = {}) =>
  createBooking(client, { service_id: cut.id, date: TOMORROW, start: '15:00', customer_name: 'Erika Muster', customer_phone: '0664 1111111', customer_email: 'erika@example.org', ...over }, opts);
const wait = (n, over = {}) =>
  R.joinWaitlist(client, { service_id: cut.id, customer_name: `Person ${n}`, customer_phone: `0664 200000${n}`, customer_email: `p${n}@example.org`, date_from: today(), date_to: NEXT_WEEK, daytime: 'egal', ...over });
const gapNow = () => get('SELECT * FROM gaps ORDER BY id DESC LIMIT 1');
const offersOf = (gapId) => all('SELECT o.*, w.name FROM offers o JOIN waitlist w ON w.id = o.waitlist_id WHERE gap_id = ? ORDER BY o.id', gapId);

beforeEach(() => {
  useDb(openDb(':memory:'));
  clearSettingsCache();
  client = freshClient();
  cut = serviceOf(client, 'Haarschnitt');
  beard = serviceOf(client, 'Bart');
});

test('Absage der Kundschaft: zuerst die ersten drei, dann alle, zuletzt öffentlich', async () => {
  const b = book();
  for (const n of [1, 2, 3, 4, 5]) wait(n);
  cancelBooking(b.id, { by: 'kunde' });
  const gap = gapNow();
  assert.equal(gap.status, 'offen');
  assert.equal(gap.wave, 1);
  assert.equal(gap.value_cents, 4500);
  assert.deepEqual(offersOf(gap.id).map((o) => o.name), ['Person 1', 'Person 2', 'Person 3']);
  assert.equal(R.blitzOffers(client).length, 0, 'in den ersten 15 Minuten nur für die Warteliste');
  // zu frueh: es passiert nichts
  await R.retterTick(gap.next_wave_at - 60_000);
  assert.equal(offersOf(gap.id).length, 3);
  await R.retterTick(gap.next_wave_at + 1000);
  assert.equal(offersOf(gap.id).length, 5);
  assert.equal(gapNow().wave, 2);
  await R.retterTick(gapNow().next_wave_at + 1000);
  assert.equal(gapNow().wave, 3);
  assert.equal(R.blitzOffers(client).length, 1);
  assert.equal(offersOf(gap.id).length, 5, 'niemand wird doppelt angeschrieben');
});

test('Zusage mit einem Klick: Termin gebucht, Lücke gerettet, die anderen sind zu spät', () => {
  const events = [];
  const off = onLive((e) => events.push(e));
  const b = book();
  wait(1);
  wait(2);
  cancelBooking(b.id, { by: 'kunde' });
  const [first, second] = offersOf(gapNow().id);
  assert.equal(R.offerByToken(second.token).state, 'offen');
  const booking = R.claimOffer(second.token);
  assert.equal(booking.source, 'retter');
  assert.equal(booking.customer_name, 'Person 2');
  assert.equal(booking.price_cents, 4500);
  assert.equal(gapNow().status, 'gerettet');
  assert.equal(gapNow().booking_id, booking.id);
  assert.equal(get('SELECT status FROM waitlist WHERE name = ?', 'Person 2').status, 'gebucht');
  assert.equal(R.offerByToken(first.token).state, 'vergeben');
  assert.throws(() => R.claimOffer(first.token), /gerade vergeben/);
  assert.equal(get('SELECT status FROM waitlist WHERE name = ?', 'Person 1').status, 'wartet', 'wer zu spät kommt, bleibt auf der Liste');
  assert.equal(R.claimOffer(second.token).id, booking.id, 'zweiter Klick bucht nicht noch einmal');
  assert.equal(R.offerByToken(second.token).state, 'gebucht');
  const stats = R.retterStats(client.id);
  assert.deepEqual([stats.count, stats.cents], [1, 4500]);
  off();
  assert.deepEqual(events.filter((e) => ['luecke', 'gerettet'].includes(e.type)).map((e) => e.type), ['luecke', 'gerettet']);
  assert.ok(!JSON.stringify(events).includes('Person'), 'Live-Ereignisse enthalten nie Namen der Kundschaft');
});

test('Sagt der Betrieb ab, wird nur auf Wunsch Ersatz gesucht', () => {
  const a = book();
  wait(1);
  cancelBooking(a.id, { by: 'betrieb' });
  assert.equal(gapNow(), undefined);
  const b = book();
  cancelBooking(b.id, { by: 'betrieb', refill: true });
  assert.equal(offersOf(gapNow().id).length, 1);
});

test('Domino: späteren Termin freigeben startet die nächste Suche', async () => {
  const early = book();
  const later = book({ date: NEXT_WEEK, start: '10:00', customer_name: 'Person 1', customer_phone: '+43 664 2000001', customer_email: 'P1@example.org' });
  wait(1);
  wait(2, { date_to: addDays(NEXT_WEEK, 1) });
  cancelBooking(early.id, { by: 'kunde' });
  const offer = offersOf(gapNow().id)[0];
  assert.equal(R.offerByToken(offer.token).later.id, later.id);
  const booking = R.claimOffer(offer.token, { releaseLater: true });
  assert.equal(booking.date, TOMORROW);
  assert.equal(get('SELECT status FROM bookings WHERE id = ?', later.id).status, 'storniert');
  const next = gapNow();
  assert.equal(next.date, NEXT_WEEK);
  assert.equal(next.start, '10:00');
  assert.deepEqual(offersOf(next.id).map((o) => o.name), ['Person 2']);
  await new Promise((r) => setTimeout(r, 30)); // E-Mails laufen im Hintergrund
  assert.match(get("SELECT body FROM outbox WHERE subject LIKE 'Storniert:%' ORDER BY id DESC").body, /vorverlegt.*Lücken-Retter sucht bereits Ersatz/s);
});

test('Fremde Termine lassen sich über die Warteliste nicht ausspähen', () => {
  const early = book();
  // Jemand traegt sich mit fremder Telefonnummer, aber eigener E-Mail ein
  book({ date: NEXT_WEEK, start: '10:00', customer_name: 'Opfer', customer_phone: '0664 9999999', customer_email: 'opfer@example.org' });
  wait(1, { customer_phone: '0664 9999999', customer_email: 'neugierig@example.org' });
  cancelBooking(early.id, { by: 'kunde' });
  const offer = offersOf(gapNow().id)[0];
  run('UPDATE offers SET mailed = 1 WHERE id = ?', offer.id); // Link ging per E-Mail an "neugierig@"
  assert.equal(R.offerByToken(offer.token).later, null);
});

test('Niemand wartet: sofort Blitz-Termin mit Vorteil, kurzfristig buchbar', () => {
  R.saveRetterConfig(client, { retter: '1', blitz_prozent: '20', blitz_extra: 'Kopfmassage dazu', blitz_vorlauf: '60' });
  run('UPDATE clients SET min_notice_hours = 72 WHERE id = ?', client.id); // normal erst in 3 Tagen buchbar
  const b = book({}, { source: 'admin', force: true });
  client = get('SELECT * FROM clients WHERE id = ?', client.id);
  assert.throws(() => book({ start: '16:00' }), BookingError);
  cancelBooking(b.id, { by: 'kunde' });
  const [blitz] = R.blitzOffers(client);
  assert.equal(blitz.date, TOMORROW);
  assert.equal(blitz.services[0].name, 'Haarschnitt', 'die abgesagte Leistung steht vorne');
  assert.equal(blitz.services[0].best, '15:00');
  assert.equal(blitz.services[0].blitzPrice, 3600);
  const who = { customer_name: 'Neu Hier', customer_phone: '0664 3333333', customer_email: '' };
  assert.throws(() => R.bookBlitz(client, { ...who, gap_id: blitz.gapId, service_id: cut.id, start: '09:00' }), /schon vergeben/);
  const booking = R.bookBlitz(client, { ...who, gap_id: blitz.gapId, service_id: cut.id, start: '15:00', note: 'bitte kurz' });
  assert.equal(booking.price_cents, 3600);
  assert.equal(booking.source, 'blitz');
  assert.match(booking.note, /36,00 € statt 45,00 €.*Kopfmassage dazu[\s\S]*bitte kurz/);
  assert.equal(R.blitzOffers(client).length, 0);
  assert.throws(() => R.bookBlitz(client, { ...who, gap_id: blitz.gapId, service_id: cut.id, start: '15:00' }), /schon vergeben/);
  assert.deepEqual(R.retterStats(client.id, TOMORROW.slice(0, 7)).cents, 3600);
});

test('Kürzere Leistung füllt nur einen Teil: der Rest bleibt angeboten', () => {
  const day = { mo: '15:00-16:00', di: '15:00-16:00', mi: '15:00-16:00', do: '15:00-16:00', fr: '15:00-16:00', sa: '15:00-16:00', so: '15:00-16:00' };
  run('UPDATE clients SET opening_hours_json = ?, slot_interval = 10 WHERE id = ?', JSON.stringify(day), client.id);
  client = get('SELECT * FROM clients WHERE id = ?', client.id);
  const b = book();
  cancelBooking(b.id, { by: 'kunde' });
  const who = { customer_name: 'Kurz Haar', customer_phone: '0664 3333333' };
  const gapId = R.blitzOffers(client)[0].gapId;
  R.bookBlitz(client, { ...who, gap_id: gapId, service_id: beard.id, start: '15:00' });
  const [rest] = R.blitzOffers(client);
  assert.deepEqual(rest.services.map((s) => s.name), ['Bart']);
  R.bookBlitz(client, { ...who, gap_id: gapId, service_id: beard.id, start: '15:20' });
  R.bookBlitz(client, { ...who, gap_id: gapId, service_id: beard.id, start: '15:40' });
  assert.equal(gapNow().status, 'gerettet');
  assert.deepEqual([R.retterStats(client.id).count, R.retterStats(client.id).cents], [3, 3600]);
});

test('Normale Buchung schließt die Lücke, zählt aber nicht als gerettet', () => {
  const b = book();
  cancelBooking(b.id, { by: 'kunde' });
  // alles rundherum ist voll
  run('UPDATE clients SET opening_hours_json = ? WHERE id = ?', JSON.stringify({ ...ALL_DAY, ...Object.fromEntries(Object.keys(ALL_DAY).map((k) => [k, '15:00-16:00'])) }), client.id);
  client = get('SELECT * FROM clients WHERE id = ?', client.id);
  book({ customer_name: 'Zufall' });
  assert.equal(gapNow().status, 'gefuellt');
  assert.equal(R.retterStats(client.id).count, 0);
});

test('Zwei Plätze gleichzeitig abgesagt: beide werden gerettet', () => {
  run('UPDATE clients SET capacity = 2 WHERE id = ?', client.id);
  client = get('SELECT * FROM clients WHERE id = ?', client.id);
  const a = book();
  const b = book({ customer_name: 'Zweite Person' });
  wait(1);
  wait(2);
  cancelBooking(a.id, { by: 'kunde' });
  cancelBooking(b.id, { by: 'kunde' });
  const [g1, g2] = all('SELECT * FROM gaps ORDER BY id');
  R.claimOffer(offersOf(g1.id)[0].token);
  assert.deepEqual(all('SELECT status FROM gaps ORDER BY id').map((g) => g.status), ['gerettet', 'offen']);
  R.claimOffer(offersOf(g2.id).find((o) => o.name === 'Person 2').token);
  assert.deepEqual(all('SELECT status FROM gaps ORDER BY id').map((g) => g.status), ['gerettet', 'gerettet']);
});

test('Ohne Zahlung (Kill-Switch) oder ausgeschaltet passiert nichts', () => {
  const b = book();
  wait(1);
  run("UPDATE clients SET status = 'pausiert' WHERE id = ?", client.id);
  cancelBooking(b.id, { by: 'kunde' });
  assert.equal(gapNow(), undefined);
  run("UPDATE clients SET status = 'aktiv', paid_until = ? WHERE id = ?", NEXT_WEEK, client.id);
  const c = book();
  cancelBooking(c.id, { by: 'kunde' });
  const offer = offersOf(gapNow().id)[0];
  run("UPDATE clients SET status = 'pausiert' WHERE id = ?", client.id);
  assert.throws(() => R.claimOffer(offer.token), /vergeben/);
  run("UPDATE clients SET status = 'aktiv' WHERE id = ?", client.id);
  R.saveRetterConfig(client, { blitz_prozent: 0 }); // Haken entfernt
  assert.equal(gapNow().status, 'verfallen');
  assert.throws(() => wait(2), /keine Warteliste/);
});

test('Warteliste: Zeitraum, Tageszeit, Obergrenze und Austragen', () => {
  const b = book({ start: '15:00' });
  wait(1, { daytime: 'vormittag' });
  wait(2, { date_from: addDays(today(), 3), date_to: NEXT_WEEK });
  wait(3, { daytime: 'nachmittag' });
  const out = wait(4);
  R.leaveWaitlist(out);
  cancelBooking(b.id, { by: 'kunde' });
  assert.deepEqual(offersOf(gapNow().id).map((o) => o.name), ['Person 3']);
  // gleiche Leistung noch einmal: aktualisiert statt doppelt
  const again = wait(1, { daytime: 'abend' });
  assert.equal(again.daytime, 'abend');
  assert.equal(all("SELECT id FROM waitlist WHERE name = 'Person 1'").length, 1);
  run("INSERT INTO services (client_id, name, duration_min, price_cents) VALUES (?, 'A', 30, 1), (?, 'B', 30, 1)", client.id, client.id);
  wait(1, { service_id: beard.id });
  wait(1, { service_id: serviceOf(client, 'A').id });
  assert.throws(() => wait(1, { service_id: serviceOf(client, 'B').id }), /bereits für mehrere/);
  assert.throws(() => wait(9, { date_from: '2020-01-01', date_to: '2020-01-02' }), /Zukunft/);
  assert.throws(() => wait(9, { customer_phone: '1' }), /Telefonnummer/);
});

test('Wer sich einträgt, während etwas frei ist, bekommt es sofort angeboten', () => {
  const b = book();
  cancelBooking(b.id, { by: 'kunde' });
  wait(7);
  assert.deepEqual(offersOf(gapNow().id).map((o) => o.name), ['Person 7']);
});

test('Freie Fenster erkennen und als Leerlauf anbieten', async () => {
  const hours = Object.fromEntries(Object.keys(ALL_DAY).map((k) => [k, '09:00-12:00, 13:00-17:00']));
  run('UPDATE clients SET opening_hours_json = ? WHERE id = ?', JSON.stringify(hours), client.id);
  client = get('SELECT * FROM clients WHERE id = ?', client.id);
  book({ start: '10:00' }); // 10–11
  assert.deepEqual(R.freeWindows(client, TOMORROW).map((w) => `${w.start}-${w.end}`), ['09:00-10:00', '11:00-12:00', '13:00-17:00']);
  assert.throws(() => R.offerIdle(client, { date: TOMORROW, start: '10:00', end: '11:00' }), /nicht mehr frei/);
  wait(1, { daytime: 'nachmittag' });
  const gap = R.offerIdle(client, { date: TOMORROW, start: '13:00', end: '17:00' });
  assert.equal(gap.kind, 'leerlauf');
  assert.equal(gap.wave, 3, 'sofort öffentlich');
  assert.deepEqual(offersOf(gap.id).map((o) => [o.name, o.start]), [['Person 1', '13:00']]);
  assert.equal(R.offerIdle(client, { date: TOMORROW, start: '13:00', end: '17:00' }).id, gap.id, 'nicht doppelt');
  R.claimOffer(offersOf(gap.id)[0].token);
  assert.equal(gapNow().status, 'offen', 'nach einer Buchung ist noch Platz im Fenster');
  assert.equal(R.stopGap(client, gap.id), true);
  assert.equal(R.blitzOffers(client).length, 0);
});

test('Automatik am Morgen bietet freie Fenster genau einmal an', async () => {
  setClientMeta(client.id, { blitz_auto: '1', blitz_vorlauf: '30' });
  const morning = new Date(`${today()}T07:30:00+01:00`);
  // 07:30 in Wien (Winter +1, Sommer +2): gegebenenfalls um eine Stunde verschieben
  const shift = 7 * 60 + 30 - nowInTz(TZ, morning).minutes;
  const at = morning.getTime() + shift * 60_000;
  await R.retterTick(at - 60 * 60_000);
  assert.equal(all('SELECT * FROM gaps').length, 0, 'vor 7 Uhr noch nicht');
  await R.retterTick(at);
  assert.deepEqual(all('SELECT kind, start, end, wave FROM gaps').map((g) => ({ ...g })), [{ kind: 'leerlauf', start: '08:00', end: '20:00', wave: 3 }]);
  await R.retterTick(at + 60_000);
  assert.equal(all('SELECT * FROM gaps').length, 1, 'kein zweites Mal am selben Tag');
  assert.equal(get("SELECT value FROM client_meta WHERE client_id = ? AND key = 'blitz_auto_tag'", client.id).value, today());
});

test('Abgelaufene Lücken und Einträge räumen sich selbst auf', async () => {
  const b = book();
  wait(1);
  cancelBooking(b.id, { by: 'kunde' });
  await R.retterTick(Date.now() + 3 * 86_400_000);
  assert.equal(gapNow().status, 'verfallen');
  assert.equal(offersOf(gapNow().id)[0].status, 'verfallen');
  run("UPDATE waitlist SET date_from = '2020-01-01', date_to = '2020-01-05'");
  assert.equal(R.anonymizeWaitlist(30), 1);
  const w = get('SELECT * FROM waitlist');
  assert.deepEqual([w.name, w.phone, w.email, w.anonymized], ['anonymisiert', null, null, 1]);
});

test('Statistik: Nichterschienene und preislose Leistungen verfälschen den Betrag nicht', () => {
  run('UPDATE services SET price_cents = NULL WHERE id = ?', cut.id);
  const b = book();
  cancelBooking(b.id, { by: 'kunde' });
  const who = { customer_name: 'Ohne Preis', customer_phone: '0664 3333333' };
  const gapId = R.blitzOffers(client)[0].gapId;
  const done = R.bookBlitz(client, { ...who, gap_id: gapId, service_id: cut.id, start: '15:00' });
  assert.deepEqual(R.retterStats(client.id), { count: 1, cents: 0, unpriced: 1 });
  run("UPDATE bookings SET attendance = 'nicht_erschienen' WHERE id = ?", done.id);
  assert.equal(R.retterStats(client.id).count, 0);
});

test('Telefonnummern für WhatsApp und Rundung der Preise', () => {
  assert.equal(R.waNumber('0664 123 45 67', TZ), '436641234567');
  assert.equal(R.waNumber('+43 (0)664 1234567', TZ), '436641234567');
  assert.equal(R.waNumber('0043 664 1234567', TZ), '436641234567');
  assert.equal(R.waNumber('0151 2345678', 'Europe/Berlin'), '491512345678');
  assert.equal(R.waNumber('12', TZ), null);
  assert.equal(R.blitzPrice(4500, 15), 3830);
  assert.equal(R.blitzPrice(4500, 0), 4500);
  assert.equal(R.blitzPrice(null, 20), null);
});

test('Leere Zeiten rund um eine laufende Suche bleiben anbietbar', () => {
  const b = book({ start: '12:00' });
  cancelBooking(b.id, { by: 'kunde' });
  const windows = R.freeWindows(client, TOMORROW);
  assert.deepEqual(windows.map((w) => [w.start, w.end]), [['08:00', '12:00'], ['13:00', '20:00']]);
  const [, late] = windows;
  const gap = R.offerIdle(client, { date: TOMORROW, start: late.start, end: late.end });
  assert.equal(R.offerIdle(client, { date: TOMORROW, start: late.start, end: late.end }).id, gap.id, 'doppelt getippt = eine Suche');
  assert.throws(() => R.offerIdle(client, { date: TOMORROW, start: '12:00', end: '13:00' }), BookingError);
});
