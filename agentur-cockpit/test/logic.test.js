import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'cockpit-logic-'));

const { addMonths, zonedToUtc, weekdayKey } = await import('../src/lib/dates.js');
const { html, raw, parseMoney, money } = await import('../src/lib/html.js');
const { parseIntervals, computeDaySlots, availableSlots, osmOpeningHoursToJson, normalizeHoursText } = await import('../src/services/slots.js');
const { evaluateStatus, paymentPeriod } = await import('../src/services/billing.js');
const { fold, buildCalendar } = await import('../src/services/ics.js');
const { verifyStripeSignature } = await import('../src/services/stripe.js');
const { keywordAnswer } = await import('../src/services/ai.js');
const { isPrivateIp } = await import('../src/lib/safe-fetch.js');
const { clientIp } = await import('../src/lib/http.js');
const { sideBySide } = await import('../src/routes/admin-calendar.js');

test('html`` escaped Werte, raw() nicht', () => {
  const evil = '<script>alert("x")</script>';
  assert.equal(String(html`<p>${evil}</p>`), '<p>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;</p>');
  assert.equal(String(html`<p>${raw('<b>ok</b>')}</p>`), '<p><b>ok</b></p>');
  assert.equal(String(html`${[1, '<', null, false]}`), '1&lt;');
});

test('Geldbetraege parsen und formatieren', () => {
  assert.equal(parseMoney('49,90'), 4990);
  assert.equal(parseMoney('1.200,00 €'), 120000);
  assert.equal(parseMoney('49.5'), 4950);
  assert.equal(parseMoney(''), null);
  assert.equal(parseMoney('abc'), null);
  assert.equal(money(4990), '49,90 €');
});

test('Monate addieren kappt am Monatsende', () => {
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29');
  assert.equal(addMonths('2026-12-16', 1), '2027-01-16');
  assert.equal(addMonths('2026-11-30', 3), '2027-02-28');
});

test('Lokale Zeit -> UTC inkl. Sommerzeit', () => {
  assert.equal(zonedToUtc('2026-12-17', '10:00', 'Europe/Berlin').toISOString(), '2026-12-17T09:00:00.000Z');
  assert.equal(zonedToUtc('2026-07-01', '10:00', 'Europe/Vienna').toISOString(), '2026-07-01T08:00:00.000Z');
  assert.equal(weekdayKey('2026-12-16'), 'mi');
});

test('Oeffnungszeiten-Text', () => {
  assert.deepEqual(parseIntervals('09:00-12:00, 13:00-18:00'), [[540, 720], [780, 1080]]);
  assert.deepEqual(parseIntervals('9-18'), [[540, 1080]]);
  assert.deepEqual(parseIntervals('8.30 - 12 Uhr'), [[510, 720]]);
  assert.equal(normalizeHoursText('9-18'), '09:00-18:00');
  assert.equal(normalizeHoursText('geschlossen'), '');
  assert.equal(normalizeHoursText('morgens'), null);
});

test('OSM-Oeffnungszeiten werden uebernommen', () => {
  const r = osmOpeningHoursToJson('Tu-We 09:00-18:00; Th 09:00-20:00; Fr 08:00-18:00; Sa 08:00-13:00');
  assert.equal(r.mo, '');
  assert.equal(r.di, '09:00-18:00');
  assert.equal(r.do, '09:00-20:00');
  assert.equal(r.sa, '08:00-13:00');
  assert.equal(r.so, '');
  assert.equal(osmOpeningHoursToJson('Mo-Fr 08:00-12:00,14:00-18:00; PH off').mo, '08:00-12:00, 14:00-18:00');
  assert.equal(osmOpeningHoursToJson('sunrise-sunset'), null);
});

test('Slots: Doppelbuchungen und Kapazitaet', () => {
  const base = { intervals: [[540, 660]], duration: 30, step: 30 }; // 09:00-11:00
  assert.deepEqual(computeDaySlots(base), ['09:00', '09:30', '10:00', '10:30']);
  const booked = [{ start: 570, end: 600 }]; // 09:30-10:00
  assert.deepEqual(computeDaySlots({ ...base, bookings: booked }), ['09:00', '10:00', '10:30']);
  assert.deepEqual(computeDaySlots({ ...base, bookings: booked, capacity: 2 }), ['09:00', '09:30', '10:00', '10:30']);
  // Kapazitaet 2: zwei nicht ueberlappende Termine blockieren einen langen Slot NICHT
  const twoShort = [{ start: 540, end: 570 }, { start: 600, end: 630 }];
  assert.ok(computeDaySlots({ intervals: [[540, 660]], duration: 90, step: 30, capacity: 2, bookings: twoShort }).includes('09:00'));
  assert.ok(!computeDaySlots({ intervals: [[540, 660]], duration: 90, step: 30, capacity: 1, bookings: twoShort }).includes('09:00'));
});

test('Slots: Vorlauf, geschlossene Tage, Zeitraum', () => {
  const client = {
    opening_hours_json: JSON.stringify({ mo: '09:00-12:00', di: '09:00-12:00', mi: '09:00-12:00', do: '', fr: '', sa: '', so: '' }),
    closed_dates: '2026-12-22',
    capacity: 1, slot_interval: 60, min_notice_hours: 1, max_days_ahead: 14,
  };
  const svc = { duration_min: 60 };
  const now = { date: '2026-12-16', minutes: 9 * 60 + 30 }; // Mittwoch 09:30
  assert.deepEqual(availableSlots(client, svc, '2026-12-16', [], now), ['11:00']); // 1 h Vorlauf ab 09:30 -> erst ab 10:30
  assert.deepEqual(availableSlots(client, svc, '2026-12-21', [], now), ['09:00', '10:00', '11:00']);
  assert.deepEqual(availableSlots(client, svc, '2026-12-22', [], now), []); // Urlaub
  assert.deepEqual(availableSlots(client, svc, '2026-12-17', [], now), []); // Donnerstag zu
  assert.deepEqual(availableSlots(client, svc, '2027-01-04', [], now), []); // zu weit voraus
  assert.deepEqual(availableSlots(client, svc, '2026-12-15', [], now), []); // Vergangenheit
});

test('Abo-Status (Kill-Switch)', () => {
  const t = '2026-12-16';
  assert.equal(evaluateStatus({ status: 'aktiv', paid_until: '2026-12-31' }, t, 7), 'aktiv');
  assert.equal(evaluateStatus({ status: 'aktiv', paid_until: '2026-12-10' }, t, 7), 'ueberfaellig');
  assert.equal(evaluateStatus({ status: 'aktiv', paid_until: '2026-12-01' }, t, 7), 'pausiert');
  assert.equal(evaluateStatus({ status: 'ueberfaellig', paid_until: '2027-01-15' }, t, 7), 'aktiv');
  assert.equal(evaluateStatus({ status: 'test', paid_until: '2026-12-20' }, t, 7), 'test');
  assert.equal(evaluateStatus({ status: 'test', paid_until: '2026-12-15' }, t, 7), 'pausiert'); // Test abgelaufen, keine Kulanz
  assert.equal(evaluateStatus({ status: 'pausiert', paid_until: '2027-12-01' }, t, 7), 'pausiert'); // manuell pausiert bleibt
  assert.equal(evaluateStatus({ status: 'gekuendigt', paid_until: '2027-12-01' }, t, 7), 'gekuendigt');
});

test('Zahlungszeitraum schliesst nahtlos an', () => {
  assert.deepEqual(paymentPeriod({ status: 'aktiv', paid_until: '2027-01-15' }, '2026-12-16', 1, 7), { from: '2027-01-16', to: '2027-02-15' });
  assert.deepEqual(paymentPeriod({ status: 'ueberfaellig', paid_until: '2026-12-10' }, '2026-12-16', 1, 7), { from: '2026-12-11', to: '2027-01-10' });
  // lange pausiert -> neuer Zeitraum ab heute
  assert.deepEqual(paymentPeriod({ status: 'pausiert', paid_until: '2026-10-01' }, '2026-12-16', 3, 7), { from: '2026-12-16', to: '2027-03-15' });
});

test('ICS: Zeilen max. 75 Bytes, Umlaute korrekt', () => {
  const line = 'SUMMARY:' + 'Föhnen '.repeat(30);
  for (const l of fold(line).split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75);
  assert.equal(fold(line).replace(/\r\n /g, ''), line);
  const ics = buildCalendar({ name: 'Salon; Test', timezone: 'Europe/Berlin' }, [
    { id: 1, date: '2026-12-17', start: '10:00', end: '10:30', service_name: 'Schnitt', customer_name: 'A, B', status: 'bestaetigt', source: 'widget' },
  ]);
  assert.match(ics, /DTSTART:20261217T090000Z/);
  assert.match(ics, /SUMMARY:Schnitt – A\\, B/);
  assert.match(ics, /X-WR-CALNAME:Online-Buchungen Salon\\; Test/);
});

test('Stripe-Signatur', () => {
  const secret = 'whsec_test';
  const payload = '{"id":"evt_1"}';
  const t = 1_800_000_000;
  const sig = createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex');
  assert.equal(verifyStripeSignature(payload, `t=${t},v1=${sig}`, secret, 300, t + 10), true);
  assert.equal(verifyStripeSignature(payload + ' ', `t=${t},v1=${sig}`, secret, 300, t + 10), false);
  assert.equal(verifyStripeSignature(payload, `t=${t},v1=${sig}`, secret, 300, t + 1000), false); // zu alt
  assert.equal(verifyStripeSignature(payload, `t=${t},v1=${sig}`, 'falsch', 300, t), false);
});

test('Chat ohne KI: FAQ zuerst, dann Standardthemen', () => {
  const client = { name: 'Salon', street: 'Hauptstr. 1', postcode: '1010', city: 'Wien', phone: '01 234', faq: 'Parken: Gratis im Hof.\n\nZahlung: Bar und Karte.' };
  const services = [{ name: 'Herrenhaarschnitt', price_cents: 2500 }, { name: 'Färben / Tönen', price_cents: 6500 }];
  const hours = 'Montag: geschlossen';
  assert.equal(keywordAnswer('Kann man bei euch parken?', client, services, hours), 'Parken: Gratis im Hof.');
  assert.equal(keywordAnswer('Kann ich mit Karte zahlen?', client, services, hours), 'Zahlung: Bar und Karte.');
  assert.match(keywordAnswer('Wann habt ihr offen?', client, services, hours), /Montag/);
  assert.equal(keywordAnswer('Was kostet Färben?', client, services, hours), 'Färben / Tönen – 65,00 €');
  assert.equal(keywordAnswer('Habt ihr einen Hund?', client, services, hours), null);
});

test('Interne Adressen werden blockiert', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.0.10', '172.20.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1', '100.64.0.1']) {
    assert.equal(isPrivateIp(ip), true, ip);
  }
  for (const ip of ['8.8.8.8', '104.20.23.154', '2a00:1450:4001::200e']) assert.equal(isPrivateIp(ip), false, ip);
});

test('clientIp: Cloudflare-Tunnel vom selben PC liefert den echten Besucher', () => {
  const req = (remoteAddress, headers = {}) => ({ socket: { remoteAddress }, headers });
  assert.equal(clientIp(req('127.0.0.1', { 'cf-connecting-ip': '203.0.113.9' })), '203.0.113.9');
  assert.equal(clientIp(req('::1', { 'cf-connecting-ip': '2001:db8::7' })), '2001:db8::7');
  // Geraete im WLAN duerfen sich nicht als jemand anderes ausgeben
  assert.equal(clientIp(req('192.168.1.50', { 'cf-connecting-ip': '203.0.113.9' })), '192.168.1.50');
  assert.equal(clientIp(req('127.0.0.1')), '127.0.0.1');
});

test('Kalender: gleichzeitige Termine stehen nebeneinander, die uebrigen haben die volle Breite', () => {
  const place = (list) => sideBySide(list.map(([start, end]) => ({ start, end }))).map(([b, lane, lanes]) => `${b.start} ${lane + 1}/${lanes}`);
  assert.deepEqual(place([]), []);
  assert.deepEqual(place([['10:00', '11:00'], ['09:00', '10:00']]), ['09:00 1/1', '10:00 1/1']);
  // Zwei kurze Termine hintereinander passen neben einen langen in dieselbe Spalte
  assert.deepEqual(place([['09:00', '11:00'], ['09:30', '10:00'], ['10:00', '10:30'], ['11:00', '12:00']]), ['09:00 1/2', '09:30 2/2', '10:00 2/2', '11:00 1/1']);
  assert.deepEqual(place([['09:00', '09:30'], ['09:00', '10:00'], ['09:00', '09:45']]), ['09:00 1/3', '09:00 2/3', '09:00 3/3']);
});
