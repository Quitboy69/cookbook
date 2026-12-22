import { config } from '../config.js';
import { REAL_CLIENTS, all, get, insertRow, isDemoClient, logEvent, run, tx } from '../db.js';
import { randomToken } from '../lib/auth.js';
import { formatDateDE, fromMinutes, isDateString, isTimeString, nowInTz, toMinutes } from '../lib/dates.js';
import { inGerman, labels, lang, t, withLang } from '../lib/i18n.js';
import { publish } from '../lib/live.js';
import { forwardEvent, logExecution } from './automations.js';
import { serviceState } from './billing.js';
import { notifyAdmin, sendMail } from './notify.js';
import { runRules } from './rules.js';
import { availableSlots } from './slots.js';

const ruleData = (b) => ({ name: b.customer_name, email: b.customer_email, phone: b.customer_phone, message: b.note || '', service: b.service_name, date: b.date, start: b.start });

/** Verstaendliche Absage an die Kundschaft. `taken`: die Zeit ist inzwischen vergeben – gleich andere Zeiten zeigen. */
export class BookingError extends Error {
  constructor(message, { taken = false } = {}) {
    super(message);
    this.taken = taken;
  }
}

/** Hier tippt die Kundschaft selbst: dann gilt ihre Sprache auch fuer Bestaetigung und Erinnerung. */
const OWN_LANGUAGE = new Set(['widget', 'seite', 'website', 'heute', 'kombi', 'blitz', 'retter', 'show']);

export function bookingsOnDate(clientId, date) {
  return all("SELECT start, end FROM bookings WHERE client_id = ? AND date = ? AND status = 'bestaetigt'", clientId, date);
}

export function bookingsInRange(clientId, from, to) {
  const rows = all(
    "SELECT date, start, end FROM bookings WHERE client_id = ? AND date BETWEEN ? AND ? AND status = 'bestaetigt'",
    clientId,
    from,
    to,
  );
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.date)) map.set(r.date, []);
    map.get(r.date).push(r);
  }
  return map;
}

function cleanPhone(p) {
  return String(p || '').replace(/[^\d+()/\s-]/g, '').trim().slice(0, 40);
}

/** Andere Dienste (z. B. der Luecken-Retter) reagieren hier auf neue und abgesagte Termine. */
export const bookingHooks = { created: new Set(), cancelled: new Set() };

function callHooks(set, ...args) {
  for (const fn of set) {
    try {
      fn(...args);
    } catch (err) {
      console.error('[termine]', err?.message || err);
    }
  }
}

/** Angaben zur Firma fuer Live-Ereignisse (keine Daten von Endkund:innen). */
export const liveClient = (c) => ({ clientId: c.id, name: c.name, category: c.category || '', city: c.city || '', color: c.brand_color });

/**
 * Termin pruefen und speichern – noch ohne Benachrichtigungen (Kombi-Termine buchen so mehrere auf einmal).
 * Prueft Abo-Status, Oeffnungszeiten und Doppelbuchungen. `force` (nur Betrieb/Cockpit) erlaubt Termine
 * ausserhalb der freien Zeiten, `noticeMin` ersetzt den Mindestvorlauf (gerettete Luecken sind kurzfristig).
 */
export function insertBooking(client, input, { source = 'widget', force = false, noticeMin = null, priceCents, gapId = null, combo = null } = {}) {
  const service = get('SELECT * FROM services WHERE id = ? AND client_id = ?', Number(input.service_id), client.id);
  if (!service || (!service.active && !force)) throw new BookingError('Bitte eine Leistung wählen.');
  const date = String(input.date || '');
  const start = String(input.start || '');
  if (!isDateString(date) || !isTimeString(start)) throw new BookingError('Ungültiges Datum oder Uhrzeit.');
  const name = String(input.customer_name || '').trim().slice(0, 100);
  const phone = cleanPhone(input.customer_phone);
  const email = String(input.customer_email || '').trim().slice(0, 150);
  if (name.length < 2) throw new BookingError('Bitte Ihren Namen angeben.');
  if (!force && phone.replace(/\D/g, '').length < 6) throw new BookingError('Bitte eine gültige Telefonnummer angeben.');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BookingError('Die E-Mail-Adresse ist ungültig.');
  if (!force && !serviceState(client).running) throw new BookingError('Online-Buchung ist derzeit nicht verfügbar.');

  const end = fromMinutes(Math.min(24 * 60 - 1, toMinutes(start) + service.duration_min));
  return tx(() => {
    if (!force) {
      const now = nowInTz(client.timezone);
      const rules = noticeMin === null ? client : { ...client, min_notice_hours: noticeMin / 60 };
      const free = availableSlots(rules, service, date, bookingsOnDate(client.id, date), now);
      if (!free.includes(start)) throw new BookingError('Dieser Termin ist leider nicht mehr frei. Bitte eine andere Zeit wählen.', { taken: true });
    }
    const id = insertRow('bookings', {
      client_id: client.id,
      service_id: service.id,
      service_name: service.name,
      date,
      start,
      end,
      customer_name: name,
      customer_phone: phone,
      customer_email: email || null,
      note: String(input.note || '').trim().slice(0, 500) || null,
      source,
      cancel_token: randomToken(18),
      price_cents: priceCents === undefined ? service.price_cents : priceCents,
      gap_id: gapId,
      combo,
      lang: OWN_LANGUAGE.has(source) && lang() !== 'de' ? lang() : null,
    });
    return get('SELECT * FROM bookings WHERE id = ?', id);
  });
}

/** Alles, was nach dem Speichern passiert: Protokoll, Live-Ereignis, Workflows, E-Mails, Weiterleitung. Fuer den Betrieb immer deutsch. */
export const afterBooking = (client, booking, options) => inGerman(() => announce(client, booking, options));

function announce(client, booking, { ms = 0 } = {}) {
  const { date, start, end, source } = booking;
  logEvent('buchung', `${client.name}: ${booking.service_name}, ${formatDateDE(date)} ${start} (${source})`, { clientId: client.id });
  logExecution('buchung', source, 'ok', ms, null, client.id);
  publish('buchung', { ...liveClient(client), service: booking.service_name, date, start, end, cents: booking.price_cents, source });
  callHooks(bookingHooks.created, client, booking);
  runRules(client, 'buchung', ruleData(booking));
  // Benachrichtigungen laufen im Hintergrund – die Buchung ist bereits gespeichert.
  notifyBooking(client, booking).catch(() => {});
  const forwardUrl = get("SELECT value FROM client_meta WHERE client_id = ? AND key = 'forward_url'", client.id)?.value;
  if (forwardUrl) {
    forwardEvent(
      client,
      'buchung',
      {
        summary: `Neuer Termin: ${booking.service_name} am ${formatDateDE(date)} um ${start} (${booking.customer_name})`,
        id: booking.id,
        service: booking.service_name,
        date,
        start,
        end,
        name: booking.customer_name,
        phone: booking.customer_phone,
        email: booking.customer_email || null,
        source,
      },
      forwardUrl,
    ).catch(() => {});
  }
  return booking;
}

/** Termin anlegen und alle informieren. */
export function createBooking(client, input, options = {}) {
  const t0 = performance.now();
  const booking = insertBooking(client, input, options);
  return afterBooking(client, booking, { ms: performance.now() - t0 });
}

export function cancelUrl(booking, base = config.baseUrl) {
  return `${base}/storno/${booking.cancel_token}`;
}

/** Absender unter jeder Nachricht an die Kundschaft */
export const signature = (client) => [client.name, client.phone ? t`Tel. ${client.phone}` : null];
/** Zeilen zu einem Brief verbinden; null faellt weg, '' ist eine Leerzeile */
export const letter = (...lines) => lines.flat().filter((line) => line !== null).join('\n');
const termin = (b) => t`${formatDateDE(b.date, { weekday: true })} um ${b.start} Uhr`;

/** Bestaetigung an die Kundschaft, in ihrer Sprache */
const confirmation = (client, b) => withLang(b.lang, () => ({
  subject: t`Terminbestätigung: ${client.name} – ${termin(b)}`,
  text: letter(
    t`Hallo ${b.customer_name},`,
    '',
    t`vielen Dank für Ihre Buchung bei ${client.name}.`,
    '',
    t`Leistung: ${b.service_name}`,
    t`Termin: ${termin(b)}`,
    t`Adresse: ${[client.street, [client.postcode, client.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')}`,
    '',
    t`Falls Sie nicht kommen können, stornieren Sie bitte hier:`,
    cancelUrl(b),
    '',
    t`Bis bald!`,
    signature(client),
  ),
}));

/** Erinnerung am Tag davor, in der Sprache der Kundschaft */
const reminder = (client, b) => withLang(b.lang, () => ({
  subject: t`Erinnerung: Ihr Termin bei ${client.name} – ${termin(b)}`,
  text: letter(
    t`Hallo ${b.customer_name},`,
    '',
    t`wir freuen uns auf Sie!`,
    '',
    t(b.service_name),
    termin(b),
    '',
    t`Falls Sie nicht kommen können, sagen Sie bitte hier ab, damit jemand anderes den Termin bekommt:`,
    cancelUrl(b),
    '',
    signature(client),
  ),
}));

async function notifyBooking(client, b) {
  const when = `${formatDateDE(b.date, { weekday: true })} um ${b.start} Uhr`;
  const rescued = b.source === 'retter' || b.source === 'blitz';
  if (client.notify_email) {
    await sendMail({
      to: client.notify_email,
      subject: rescued ? `Lücke gerettet: ${b.service_name} – ${when}` : `Neue Online-Buchung: ${b.service_name} – ${when}`,
      text: `${rescued ? 'Ein frei gewordener Termin ist wieder vergeben – ohne dass Sie etwas tun mussten:' : 'Neue Buchung über den Online-Assistenten:'}\n\nLeistung: ${b.service_name}\nTermin: ${when} (bis ${b.end} Uhr)\nKunde: ${b.customer_name}\nTelefon: ${b.customer_phone || '-'}\nE-Mail: ${b.customer_email || '-'}\nNotiz: ${b.note || '-'}\n\nDer Termin steht automatisch in Ihrem Buchungskalender.`,
      replyTo: b.customer_email || undefined,
    });
  }
  if (b.customer_email) await sendMail({ to: b.customer_email, ...confirmation(client, b), replyTo: client.email || undefined });
  if (isDemoClient(client.id)) return; // Vorfuehrung
  await notifyAdmin(`${rescued ? '💚 Lücke gerettet' : '📅 Neue Buchung'} bei ${client.name}: ${b.service_name}, ${when}`);
}

/**
 * Termin absagen. `refill`: soll der Luecken-Retter Ersatz suchen? Sagt die Kundschaft selbst ab, immer –
 * sagt der Betrieb ab (z. B. weil jemand krank ist), nur auf ausdruecklichen Wunsch.
 */
export const cancelBooking = (bookingId, options) => inGerman(() => cancel(bookingId, options));

function cancel(bookingId, { by = 'admin', refill = by === 'kunde', reason = '' } = {}) {
  const b = get('SELECT * FROM bookings WHERE id = ?', bookingId);
  if (!b || b.status === 'storniert') return false;
  run("UPDATE bookings SET status = 'storniert' WHERE id = ?", bookingId);
  const client = get('SELECT * FROM clients WHERE id = ?', b.client_id);
  logEvent('buchung', `${client?.name}: Termin ${formatDateDE(b.date)} ${b.start} storniert (${by})`, { clientId: b.client_id });
  if (client) {
    publish('storno', { ...liveClient(client), service: b.service_name, date: b.date, start: b.start, end: b.end, cents: b.price_cents });
    callHooks(bookingHooks.cancelled, client, b, { by, refill });
    runRules(client, 'storno', ruleData(b));
  }
  if (by === 'kunde' && client?.notify_email) {
    const searching = get("SELECT 1 AS x FROM gaps WHERE client_id = ? AND date = ? AND start = ? AND status = 'offen'", b.client_id, b.date, b.start);
    sendMail({
      to: client.notify_email,
      subject: `Storniert: ${b.service_name} – ${formatDateDE(b.date, { weekday: true })} ${b.start} Uhr`,
      text: `${b.customer_name} hat den Termin am ${formatDateDE(b.date, { weekday: true })} um ${b.start} Uhr (${b.service_name}) storniert.${reason ? ` ${reason}` : ''} Der Platz ist wieder frei.${searching ? '\n\nDer Lücken-Retter sucht bereits Ersatz – Sie müssen nichts tun. Sobald jemand zusagt, bekommen Sie eine Nachricht.' : ''}`,
    }).catch(() => {});
  }
  return true;
}

/** Erinnerungen ~24 h vorher an Endkund:innen mit E-Mail. */
export async function sendReminders() {
  let sent = 0;
  const clients = all(`SELECT * FROM clients WHERE status IN ('test','aktiv','ueberfaellig') AND id IN ${REAL_CLIENTS}`);
  for (const client of clients) {
    const now = nowInTz(client.timezone);
    const rows = all(
      "SELECT * FROM bookings WHERE client_id = ? AND status = 'bestaetigt' AND reminder_sent = 0 AND customer_email IS NOT NULL AND date BETWEEN ? AND date(?, '+1 day')",
      client.id,
      now.date,
      now.date,
    );
    for (const b of rows) {
      const minutesUntil = (b.date === now.date ? 0 : 1440) + toMinutes(b.start) - now.minutes;
      if (minutesUntil > 26 * 60 || minutesUntil < 2 * 60) continue;
      run('UPDATE bookings SET reminder_sent = 1 WHERE id = ?', b.id);
      await sendMail({ to: b.customer_email, ...reminder(client, b) });
      sent++;
    }
  }
  return sent;
}

/** DSGVO: Kundendaten alter Termine automatisch anonymisieren. */
export function anonymizeOldBookings(retentionDays) {
  const days = Math.max(30, Number(retentionDays) || 180);
  const res = run(
    `UPDATE bookings SET customer_name = 'anonymisiert', customer_phone = NULL, customer_email = NULL, note = NULL, anonymized = 1
     WHERE anonymized = 0 AND date < date('now', ?)`,
    `-${days} days`,
  );
  return Number(res.changes);
}

// Woher kam der Termin? (fuer Anzeigen im Cockpit)
const SOURCE_LABELS = labels({ admin: 'im Cockpit eingetragen', betrieb: 'vom Betrieb (Kunden-App)', widget: 'Online (Chat-Assistent)', seite: 'Online (Buchungsseite)', website: 'Online (Website)', api: 'Online (Schnittstelle)', webhook: 'Webhook', retter: 'Lücken-Retter (Warteliste)', blitz: 'Lücken-Retter (Blitz-Termin)', heute: 'Online (Heute frei)', kombi: 'Online (Kombi-Termin)', show: 'Live-Vorführung' });

/** Quellen, die als Online-Buchung zaehlen (fuer SQL: source IN ...). */
const ONLINE = ['widget', 'seite', 'website', 'retter', 'blitz', 'heute', 'kombi'];
export const ONLINE_SOURCES = `('${ONLINE.join("','")}')`;
export const isOnlineSource = (source) => ONLINE.includes(source);
export function sourceLabel(source) {
  return SOURCE_LABELS[source] || source || '–';
}

