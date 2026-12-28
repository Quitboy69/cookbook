// Stadtpuls: Zahlen von heute, Betriebe auf der Karte, letzte Ereignisse und offene Leads fuer die Live-Ansichten.
// Namen und Kontaktdaten von Endkund:innen kommen hier nie vor.
import { REAL_CLIENTS, all, get } from '../db.js';
import { nowInTz, zonedToUtc } from '../lib/dates.js';
import { tr } from '../lib/i18n.js';
import { describe } from '../lib/live.js';
import { getSettings } from '../settings.js';
import { financeSummary, serviceState } from './billing.js';
import { CATEGORIES } from './leadfinder.js';
import { CATEGORY_ICONS, networkStats } from './network.js';
import { RESCUE_SOURCES, retterStats } from './retter.js';

const icon = (category) => CATEGORY_ICONS[category] || '📍';
const color = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : '#8b5cf6');
export const shortLabel = (category) => tr(CATEGORIES[category]?.label || '').split(/ [/(]/)[0];

export function pulseData() {
  const tz = getSettings().default_timezone;
  const now = nowInTz(tz);
  const month = now.date.slice(0, 7);
  const midnight = zonedToUtc(now.date, '00:00', tz).toISOString().slice(0, 19).replace('T', ' ');
  const today = all(`SELECT client_id, start, end, service_name FROM bookings WHERE status = 'bestaetigt' AND date = ? AND client_id IN ${REAL_CLIENTS} ORDER BY start`, now.date);
  const waiting = Object.fromEntries(all(`SELECT client_id, COUNT(*) AS n FROM waitlist WHERE status = 'wartet' AND anonymized = 0 AND date_to >= ? AND client_id IN ${REAL_CLIENTS} GROUP BY client_id`, now.date).map((r) => [r.client_id, r.n]));
  const gaps = Object.fromEntries(all(`SELECT client_id, COUNT(*) AS n FROM gaps WHERE status = 'offen' AND client_id IN ${REAL_CLIENTS} GROUP BY client_id`).map((r) => [r.client_id, r.n]));
  const shops = all(`SELECT * FROM clients WHERE id IN ${REAL_CLIENTS} AND status <> 'gekuendigt' ORDER BY name COLLATE NOCASE`).map((c) => {
    const mine = today.filter((b) => b.client_id === c.id);
    return {
      id: c.id,
      name: c.name,
      category: shortLabel(c.category),
      icon: icon(c.category),
      color: color(c.brand_color),
      lat: c.lat,
      lon: c.lon,
      running: serviceState(c).running,
      today: mine.map((b) => [b.start, b.end]),
      next: mine.find((b) => b.start >= now.time)?.start || '',
      waiting: waiting[c.id] || 0,
      gaps: gaps[c.id] || 0,
    };
  });
  const rescued = retterStats(null, month);
  const net = networkStats(null, month);
  const fin = financeSummary();
  return {
    date: now.date,
    time: now.time,
    shops,
    numbers: {
      today: today.length,
      booked: get(`SELECT COUNT(*) AS n FROM bookings WHERE status = 'bestaetigt' AND created_at >= ? AND client_id IN ${REAL_CLIENTS}`, midnight).n,
      rescued: rescued.cents,
      rescuedCount: rescued.count,
      net: net.count,
      running: shops.filter((s) => s.running).length,
      waiting: Object.values(waiting).reduce((a, b) => a + b, 0),
      mrr: fin.mrr,
    },
  };
}

/** Was zuletzt passiert ist – aus der Datenbank, damit der Feed auch nach einem Neustart gefuellt ist. */
export function pulseHistory(limit = 9) {
  const rows = all(
    `SELECT b.id, b.source, b.service_name, b.date, b.start, b.end, b.price_cents, b.created_at, c.id AS client_id, c.name, c.category, c.city, c.brand_color
     FROM bookings b JOIN clients c ON c.id = b.client_id WHERE b.status = 'bestaetigt' AND c.id IN ${REAL_CLIENTS} ORDER BY b.id DESC LIMIT ?`,
    limit,
  );
  return rows.map((b) => {
    const event = {
      id: 0,
      type: RESCUE_SOURCES.includes(b.source) ? 'gerettet' : 'buchung',
      at: Date.parse(`${b.created_at.replace(' ', 'T')}Z`),
      clientId: b.client_id,
      name: b.name,
      category: b.category || '',
      city: b.city || '',
      color: b.brand_color,
      service: b.service_name,
      date: b.date,
      start: b.start,
      end: b.end,
      cents: b.price_cents,
    };
    return Object.assign(event, describe(event));
  });
}

/** Offene Leads als Lichtpunkte: je besser die Chance, desto heller. */
export function leadPoints(limit = 400) {
  return all(
    `SELECT id, name, category, street, city, lat, lon, lead_score, has_booking, website, status FROM leads
     WHERE lat IS NOT NULL AND lon IS NOT NULL AND status IN ('neu','analysiert','kontaktiert','interessiert') AND (has_booking IS NULL OR has_booking = 0)
     ORDER BY lead_score DESC, id DESC LIMIT ?`,
    limit,
  ).map((l) => ({ id: l.id, name: l.name, category: shortLabel(l.category), icon: icon(l.category), street: l.street || '', city: l.city || '', lat: l.lat, lon: l.lon, score: l.lead_score ?? 0, site: Boolean(l.website), checked: l.has_booking === 0, status: l.status }));
}
