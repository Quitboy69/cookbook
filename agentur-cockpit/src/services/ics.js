import { zonedToUtc } from '../lib/dates.js';

const fmt = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

function esc(s) {
  return String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Zeilen laut RFC 5545 nach max. 75 Bytes umbrechen (Umlaute zaehlen doppelt). */
export function fold(line) {
  const out = [];
  let current = '';
  let bytes = 0;
  for (const ch of line) {
    const len = Buffer.byteLength(ch);
    if (bytes + len > 74) {
      out.push(current);
      current = ' ';
      bytes = 1;
    }
    current += ch;
    bytes += len;
  }
  out.push(current);
  return out.join('\r\n');
}

/**
 * Kalender-Abo (ICS) fuer die Firma: einmal im Handy-Kalender abonnieren,
 * dann erscheinen alle Online-Buchungen automatisch.
 */
export function buildCalendar(client, bookings, host = 'agentur-cockpit') {
  const now = fmt(new Date());
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Agentur-Cockpit//Buchungen//DE',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(`Online-Buchungen ${client.name}`)}`,
    `X-WR-TIMEZONE:${client.timezone}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT15M',
    'X-PUBLISHED-TTL:PT15M',
  ];
  for (const b of bookings) {
    const start = zonedToUtc(b.date, b.start, client.timezone);
    const end = zonedToUtc(b.date, b.end, client.timezone);
    const desc = [
      `Kunde: ${b.customer_name}`,
      b.customer_phone ? `Telefon: ${b.customer_phone}` : '',
      b.customer_email ? `E-Mail: ${b.customer_email}` : '',
      b.note ? `Notiz: ${b.note}` : '',
      `Gebucht über: ${b.source}`,
    ].filter(Boolean).join('\n');
    lines.push(
      'BEGIN:VEVENT',
      `UID:buchung-${b.id}@${host}`,
      `DTSTAMP:${now}`,
      `DTSTART:${fmt(start)}`,
      `DTEND:${fmt(end)}`,
      `SUMMARY:${esc(`${b.service_name} – ${b.customer_name}`)}`,
      `DESCRIPTION:${esc(desc)}`,
      `STATUS:${b.status === 'storniert' ? 'CANCELLED' : 'CONFIRMED'}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
