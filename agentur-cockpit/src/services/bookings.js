import { config } from '../config.js';
import { all, get, insertRow, logEvent, run, tx } from '../db.js';
import { randomToken } from '../lib/auth.js';
import { formatDateDE, fromMinutes, isDateString, isTimeString, nowInTz, toMinutes } from '../lib/dates.js';
import { forwardEvent, logExecution } from './automations.js';
import { runRules } from './rules.js';

const ruleData = (b) => ({ name: b.customer_name, email: b.customer_email, phone: b.customer_phone, message: b.note || '', service: b.service_name, date: b.date, start: b.start });
import { serviceState } from './billing.js';
import { notifyAdmin, sendMail } from './notify.js';
import { availableSlots } from './slots.js';

export class BookingError extends Error {}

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

/**
 * Termin anlegen. Prueft Abo-Status, Oeffnungszeiten und Doppelbuchungen.
 * `force` (nur Admin) erlaubt Termine ausserhalb der freien Slots.
 */
export function createBooking(client, input, { source = 'widget', force = false } = {}) {
  const t0 = performance.now();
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
  const booking = tx(() => {
    if (!force) {
      const now = nowInTz(client.timezone);
      const free = availableSlots(client, service, date, bookingsOnDate(client.id, date), now);
      if (!free.includes(start)) throw new BookingError('Dieser Termin ist leider nicht mehr frei. Bitte eine andere Zeit wählen.');
    }
    const cancelToken = randomToken(18);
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
      cancel_token: cancelToken,
    });
    return get('SELECT * FROM bookings WHERE id = ?', id);
  });

  logEvent('buchung', `${client.name}: ${service.name} am ${formatDateDE(date)} ${start} (${source})`, { clientId: client.id });
  logExecution('buchung', source, 'ok', performance.now() - t0, null, client.id);
  runRules(client, 'buchung', ruleData(booking));
  // Benachrichtigungen laufen im Hintergrund – die Buchung ist bereits gespeichert.
  notifyBooking(client, booking).catch(() => {});
  const forwardUrl = get("SELECT value FROM client_meta WHERE client_id = ? AND key = 'forward_url'", client.id)?.value;
  if (forwardUrl) {
    forwardEvent(
      client,
      'buchung',
      {
        summary: `Neuer Termin: ${service.name} am ${formatDateDE(date)} um ${start} (${name})`,
        id: booking.id,
        service: service.name,
        date,
        start,
        end,
        name,
        phone,
        email: email || null,
        source,
      },
      forwardUrl,
    ).catch(() => {});
  }
  return booking;
}

export function cancelUrl(booking) {
  return `${config.baseUrl}/storno/${booking.cancel_token}`;
}

async function notifyBooking(client, b) {
  const when = `${formatDateDE(b.date, { weekday: true })} um ${b.start} Uhr`;
  if (client.notify_email) {
    await sendMail({
      to: client.notify_email,
      subject: `Neue Online-Buchung: ${b.service_name} – ${when}`,
      text: `Neue Buchung über den Online-Assistenten:\n\nLeistung: ${b.service_name}\nTermin: ${when} (bis ${b.end} Uhr)\nKunde: ${b.customer_name}\nTelefon: ${b.customer_phone || '-'}\nE-Mail: ${b.customer_email || '-'}\nNotiz: ${b.note || '-'}\n\nDer Termin steht automatisch in Ihrem Buchungskalender.`,
      replyTo: b.customer_email || undefined,
    });
  }
  if (b.customer_email) {
    await sendMail({
      to: b.customer_email,
      subject: `Terminbestätigung: ${client.name} – ${when}`,
      text: `Hallo ${b.customer_name},\n\nvielen Dank für Ihre Buchung bei ${client.name}.\n\nLeistung: ${b.service_name}\nTermin: ${when}\nAdresse: ${[client.street, [client.postcode, client.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')}\n\nFalls Sie nicht kommen können, stornieren Sie bitte hier:\n${cancelUrl(b)}\n\nBis bald!\n${client.name}${client.phone ? `\nTel. ${client.phone}` : ''}`,
      replyTo: client.email || undefined,
    });
  }
  await notifyAdmin(`📅 Neue Buchung bei ${client.name}: ${b.service_name}, ${when}`);
}

export function cancelBooking(bookingId, { by = 'admin' } = {}) {
  const b = get('SELECT * FROM bookings WHERE id = ?', bookingId);
  if (!b || b.status === 'storniert') return false;
  run("UPDATE bookings SET status = 'storniert' WHERE id = ?", bookingId);
  const client = get('SELECT * FROM clients WHERE id = ?', b.client_id);
  logEvent('buchung', `${client?.name}: Termin ${formatDateDE(b.date)} ${b.start} storniert (${by})`, { clientId: b.client_id });
  if (client) runRules(client, 'storno', ruleData(b));
  if (by === 'kunde' && client?.notify_email) {
    sendMail({
      to: client.notify_email,
      subject: `Storniert: ${b.service_name} – ${formatDateDE(b.date, { weekday: true })} ${b.start} Uhr`,
      text: `${b.customer_name} hat den Termin am ${formatDateDE(b.date, { weekday: true })} um ${b.start} Uhr (${b.service_name}) storniert. Der Platz ist wieder frei.`,
    }).catch(() => {});
  }
  return true;
}

/** Erinnerungen ~24 h vorher an Endkund:innen mit E-Mail. */
export async function sendReminders() {
  let sent = 0;
  const clients = all("SELECT * FROM clients WHERE status IN ('test','aktiv','ueberfaellig')");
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
      await sendMail({
        to: b.customer_email,
        subject: `Erinnerung: Ihr Termin bei ${client.name} – ${formatDateDE(b.date, { weekday: true })} ${b.start} Uhr`,
        text: `Hallo ${b.customer_name},\n\nwir freuen uns auf Sie!\n\n${b.service_name}\n${formatDateDE(b.date, { weekday: true })} um ${b.start} Uhr\n\nFalls Sie nicht kommen können, sagen Sie bitte hier ab, damit jemand anderes den Termin bekommt:\n${cancelUrl(b)}\n\n${client.name}${client.phone ? `\nTel. ${client.phone}` : ''}`,
      });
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
const SOURCE_LABELS = { admin: 'im Cockpit eingetragen', betrieb: 'vom Betrieb (Kunden-App)', widget: 'Online (Chat-Assistent)', seite: 'Online (Buchungsseite)', website: 'Online (Website)', api: 'Online (Schnittstelle)', webhook: 'Webhook' };
export function sourceLabel(source) {
  return SOURCE_LABELS[source] || source || '–';
}

