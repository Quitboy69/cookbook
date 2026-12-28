import {
  WEEKDAY_ORDER,
  addDays,
  diffDays,
  fromMinutes,
  isDateString,
  toMinutes,
  weekdayKey,
} from '../lib/dates.js';

/** "09:00-12:00, 13:00-18:00" -> [[540, 720], [780, 1080]] */
export function parseIntervals(text) {
  if (!text) return [];
  const out = [];
  for (const part of String(text).split(/[,;]/)) {
    const m = part.trim().match(/^(\d{1,2})(?:[:.](\d{2}))?\s*(?:uhr)?\s*[-–]\s*(\d{1,2})(?:[:.](\d{2}))?\s*(?:uhr)?$/i);
    if (!m) continue;
    const start = Number(m[1]) * 60 + Number(m[2] || 0);
    let end = Number(m[3]) * 60 + Number(m[4] || 0);
    if (end === 0) end = 24 * 60;
    if (end > start && end <= 24 * 60) out.push([start, end]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

export function formatIntervals(intervals) {
  return intervals.map(([a, b]) => `${fromMinutes(a)}-${fromMinutes(b === 1440 ? 0 : b)}`).join(', ');
}

/** Oeffnungszeiten-Text pruefen und normalisieren; null = ungueltig */
export function normalizeHoursText(text) {
  const t = String(text || '').trim();
  if (!t || /^(zu|geschlossen|-)$/i.test(t)) return '';
  const intervals = parseIntervals(t);
  if (!intervals.length) return null;
  return formatIntervals(intervals);
}

export function parseHoursJson(json) {
  try {
    const obj = typeof json === 'string' ? JSON.parse(json || '{}') : json || {};
    const out = {};
    for (const k of WEEKDAY_ORDER) out[k] = typeof obj[k] === 'string' ? obj[k] : '';
    return out;
  } catch {
    return Object.fromEntries(WEEKDAY_ORDER.map((k) => [k, '']));
  }
}

/** Maximale Anzahl gleichzeitiger Termine innerhalb [start, end). */
function maxConcurrent(bookings, start, end) {
  const points = [];
  for (const b of bookings) {
    const s = Math.max(b.start, start);
    const e = Math.min(b.end, end);
    if (s < e) {
      points.push([s, 1]);
      points.push([e, -1]);
    }
  }
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let cur = 0;
  let max = 0;
  for (const [, d] of points) {
    cur += d;
    if (cur > max) max = cur;
  }
  return max;
}

/**
 * Reine Slot-Berechnung fuer einen Tag.
 * @param {object} o
 * @param {Array<[number,number]>} o.intervals Oeffnungszeiten in Minuten
 * @param {number} o.duration Dauer der Leistung (Minuten)
 * @param {number} o.step Raster (Minuten)
 * @param {number} o.capacity Parallele Termine (z.B. Anzahl Stuehle)
 * @param {Array<{start:number,end:number}>} o.bookings bestehende Termine (Minuten)
 * @param {number} o.earliest fruehester Start (Minuten seit Mitternacht)
 */
export function computeDaySlots({ intervals, duration, step = 15, capacity = 1, bookings = [], earliest = 0 }) {
  const slots = [];
  if (!duration || duration <= 0) return slots;
  const stepMin = Math.max(5, step);
  for (const [open, close] of intervals) {
    for (let s = open; s + duration <= close; s += stepMin) {
      if (s < earliest) continue;
      if (maxConcurrent(bookings, s, s + duration) < Math.max(1, capacity)) slots.push(fromMinutes(s));
    }
  }
  return slots;
}

export function closedDateSet(client) {
  return new Set(
    String(client.closed_dates || '')
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(isDateString),
  );
}

/**
 * Freie Startzeiten fuer eine Leistung an einem Datum.
 * `now` = { date, minutes } in der Zeitzone der Firma.
 */
export function availableSlots(client, service, date, bookings, now) {
  if (!isDateString(date)) return [];
  const ahead = diffDays(date, now.date);
  if (ahead < 0 || ahead > (client.max_days_ahead ?? 30)) return [];
  if (closedDateSet(client).has(date)) return [];
  const hours = parseHoursJson(client.opening_hours_json);
  const intervals = parseIntervals(hours[weekdayKey(date)]);
  if (!intervals.length) return [];

  // Mindestvorlauf: z.B. 2 Stunden ab jetzt
  const noticeMin = (client.min_notice_hours ?? 2) * 60;
  const earliestAbs = now.minutes + noticeMin; // Minuten ab "heute 00:00"
  const earliest = earliestAbs - ahead * 1440;
  if (earliest >= 1440) return [];

  return computeDaySlots({
    intervals,
    duration: service.duration_min,
    step: client.slot_interval || 15,
    capacity: client.capacity || 1,
    bookings: bookings.map((b) => ({ start: toMinutes(b.start), end: toMinutes(b.end) })),
    earliest: Math.max(0, earliest),
  });
}

/** Liste der naechsten Tage (bis max_days_ahead) mit Anzahl freier Slots. */
export function upcomingDays(client, service, bookingsByDate, now, limit = 60) {
  const days = [];
  const max = Math.min(client.max_days_ahead ?? 30, limit);
  for (let i = 0; i <= max; i++) {
    const date = addDays(now.date, i);
    const slots = availableSlots(client, service, date, bookingsByDate.get(date) || [], now);
    if (slots.length) days.push({ date, free: slots.length });
  }
  return days;
}

// ---------------------------------------------------------------------------
// OpenStreetMap-Oeffnungszeiten ("Mo-Fr 09:00-18:00; Sa 09:00-13:00") umwandeln
// ---------------------------------------------------------------------------
const OSM_DAYS = { mo: 'mo', tu: 'di', we: 'mi', th: 'do', fr: 'fr', sa: 'sa', su: 'so' };
const OSM_ORDER = ['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su'];

function expandDays(spec) {
  const days = new Set();
  for (const part of spec.toLowerCase().split(',')) {
    const range = part.trim().match(/^(mo|tu|we|th|fr|sa|su)(?:\s*-\s*(mo|tu|we|th|fr|sa|su))?$/);
    if (!range) return null;
    const a = OSM_ORDER.indexOf(range[1]);
    const b = range[2] ? OSM_ORDER.indexOf(range[2]) : a;
    for (let i = a; ; i = (i + 1) % 7) {
      days.add(OSM_DAYS[OSM_ORDER[i]]);
      if (i === b) break;
    }
  }
  return days;
}

/** Gibt {mo: '09:00-18:00', ...} zurueck oder null, wenn das Format zu komplex ist. */
export function osmOpeningHoursToJson(text) {
  if (!text || typeof text !== 'string') return null;
  if (text.trim() === '24/7') return Object.fromEntries(WEEKDAY_ORDER.map((k) => [k, '00:00-24:00']));
  const result = Object.fromEntries(WEEKDAY_ORDER.map((k) => [k, '']));
  let matched = false;
  for (const rule of text.split(';')) {
    const r = rule.trim();
    if (!r) continue;
    if (/^PH\b/i.test(r)) continue; // Feiertage ignorieren
    const m = r.match(/^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:\s*-\s*(?:Mo|Tu|We|Th|Fr|Sa|Su))?\s*,?\s*)+)\s+(.+)$/i);
    if (!m) return null;
    const days = expandDays(m[1].replace(/\s+/g, '').replace(/,$/, ''));
    if (!days) return null;
    const times = m[2].trim();
    const value = /^(off|closed)$/i.test(times) ? '' : normalizeHoursText(times);
    if (value === null) return null;
    for (const d of days) result[d] = value;
    matched = true;
  }
  return matched ? result : null;
}
