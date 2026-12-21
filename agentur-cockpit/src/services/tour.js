// Klinken-Tour: Welche offenen Leads besucht man zu Fuss am besten hintereinander?
// Gesucht wird die Gegend mit den besten Chancen je Gehminute, dann die kuerzeste Reihenfolge.
import { all, get } from '../db.js';
import { addDays, fromMinutes, isDateString, isTimeString, nowInTz, toMinutes, weekdayKey } from '../lib/dates.js';
import { getSettings } from '../settings.js';
import { walkMinutes } from './network.js';
import { osmOpeningHoursToJson, parseIntervals } from './slots.js';

export const VISIT_MIN = 10; // so lange dauert ein Besuch im Schnitt
const REACH_MIN = 25; // weiter liegt kein Halt vom Mittelpunkt entfernt

const OPEN = "status IN ('neu','analysiert') AND (has_booking IS NULL OR has_booking = 0) AND lat IS NOT NULL AND lon IS NOT NULL";

/** Bekannte Oeffnungszeiten an einem Tag in Minuten; null = unbekannt, [] = geschlossen. */
export function hoursOn(lead, date) {
  const hours = osmOpeningHoursToJson(lead.opening_hours);
  return hours ? parseIntervals(hours[weekdayKey(date)]) : null;
}

/** Naechster sinnvoller Start: jetzt, sonst am naechsten Werktag um 9:30. */
export function defaultStart(now = nowInTz(getSettings().default_timezone)) {
  const free = (date) => weekdayKey(date) !== 'so';
  if (free(now.date) && now.minutes >= 480 && now.minutes <= 1005) return { date: now.date, time: fromMinutes(Math.ceil(now.minutes / 5) * 5) };
  let date = now.minutes < 480 ? now.date : addDays(now.date, 1);
  while (!free(date)) date = addDays(date, 1);
  return { date, time: '09:30' };
}

const total = (order, from) => order.reduce((sum, l, i) => sum + (i ? walkMinutes(order[i - 1], l) : from ? walkMinutes(from, l) : 0), 0);

/** Kuerzeste Reihenfolge: naechster Nachbar von jedem Start aus, danach Kreuzungen aufloesen (2-opt). */
export function bestOrder(stops, from = null) {
  let best = null;
  for (const first of from ? [null] : stops) {
    const left = stops.filter((s) => s !== first);
    const order = first ? [first] : [];
    while (left.length) {
      const here = order.at(-1) || from;
      left.sort((a, b) => walkMinutes(here, a) - walkMinutes(here, b));
      order.push(left.shift());
    }
    if (!best || total(order, from) < total(best, from)) best = order;
  }
  let better = true;
  while (better) {
    better = false;
    for (let i = 0; i < best.length - 1; i++) {
      for (let k = i + 1; k < best.length; k++) {
        const next = [...best.slice(0, i), ...best.slice(i, k + 1).reverse(), ...best.slice(k + 1)];
        if (total(next, from) < total(best, from)) {
          best = next;
          better = true;
        }
      }
    }
  }
  return best;
}

/** Beste Tour finden. Rueckgabe: geordnete Lead-Nummern oder [] wenn es zu wenig Leads mit Lage gibt. */
export function planTour({ lat = null, lon = null, count = 8, category = '', date, time } = {}) {
  const start = Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
  const leads = all(`SELECT * FROM leads WHERE ${OPEN} ${category ? 'AND category = ?' : ''} ORDER BY lead_score DESC, id DESC LIMIT 600`, ...(category ? [category] : []))
    // Wer an dem Tag nachweislich zu hat, faellt weg
    .filter((l) => {
      const hours = date ? hoursOn(l, date) : null;
      return !hours || hours.some(([, close]) => close > toMinutes(time || '09:00') + 30);
    });
  if (leads.length < 2) return leads.map((l) => l.id);
  let best = null;
  for (const seed of start ? [start] : leads.slice(0, 40)) {
    // Ein deutlich besserer Lead ist ein paar Minuten Umweg wert
    const near = leads
      .map((l) => ({ l, walk: walkMinutes(seed, l) }))
      .filter((x) => x.walk <= (start ? 60 : REACH_MIN))
      .sort((a, b) => a.walk - (a.l.lead_score || 0) / 8 - (b.walk - (b.l.lead_score || 0) / 8))
      .slice(0, count)
      .map((x) => x.l);
    if (!near.length) continue;
    const order = bestOrder(near, start);
    const worth = order.reduce((sum, l) => sum + (l.lead_score || 30), 0) / (total(order, start) + order.length * VISIT_MIN);
    const value = worth * Math.min(1, order.length / Math.min(count, 5)); // zwei Haeuser nebeneinander sind noch keine Tour
    if (!best || value > best.value) best = { order, value };
  }
  return best ? best.order.map((l) => l.id) : [];
}

/** Tour mit Gehzeiten und Ankunft aus einer festen Reihenfolge – bleibt gleich, auch wenn sich der Status der Leads aendert. */
export function tourStops(ids, { date, time, lat = null, lon = null } = {}) {
  const from = Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
  let clock = toMinutes(isTimeString(time) ? time : '09:30');
  let last = from;
  let walking = 0;
  const stops = [];
  for (const id of ids) {
    const lead = get('SELECT * FROM leads WHERE id = ?', id);
    if (!lead || !Number.isFinite(lead.lat) || !Number.isFinite(lead.lon)) continue;
    const walk = last ? walkMinutes(last, lead) : 0;
    clock += walk;
    walking += walk;
    const hours = isDateString(date) ? hoursOn(lead, date) : null;
    const now = hours?.find(([open, close]) => clock >= open && clock < close);
    stops.push({ lead, walk, arrive: fromMinutes(clock % 1440), open: hours === null ? null : Boolean(now), until: now ? fromMinutes(now[1] % 1440) : '' });
    clock += VISIT_MIN;
    last = lead;
  }
  return { stops, walking, minutes: walking + stops.length * VISIT_MIN };
}

/** Link mit der ganzen Strecke zu Fuss (Google Maps, hoechstens 9 Zwischenhalte). */
export function routeLink(stops, from = null) {
  const at = (p) => `${p.lat},${p.lon}`;
  const list = stops.map((s) => at(s.lead));
  const u = new URL('https://www.google.com/maps/dir/');
  u.searchParams.set('api', '1');
  u.searchParams.set('travelmode', 'walking');
  if (from) u.searchParams.set('origin', at(from));
  u.searchParams.set('destination', list.at(-1));
  if (list.length > 1) u.searchParams.set('waypoints', list.slice(0, -1).slice(0, 9).join('|'));
  return u.toString();
}
