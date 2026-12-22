/**
 * Datums-Helfer. Termine werden als lokale Zeit der Firma gespeichert
 * ("2026-12-17" + "14:30") – so gibt es keine Zeitzonen-Verwirrung.
 */

import { labels, lang, locale } from './i18n.js';

export const WEEKDAY_KEYS = ['so', 'mo', 'di', 'mi', 'do', 'fr', 'sa'];
export const WEEKDAY_LABELS = labels({ mo: 'Montag', di: 'Dienstag', mi: 'Mittwoch', do: 'Donnerstag', fr: 'Freitag', sa: 'Samstag', so: 'Sonntag' });
export const WEEKDAY_ORDER = ['mo', 'di', 'mi', 'do', 'fr', 'sa', 'so'];
const SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

const inWords = (dateStr, options) => new Intl.DateTimeFormat(locale(), { ...options, timeZone: 'UTC' }).format(new Date(`${dateStr}T12:00:00Z`));
/** „Do“ – in der Sprache der Anfrage */
/** Wochentag kurz: "Mo", "Mon", "Pzt" */
export const shortDay = (dateStr) => (lang() === 'de' ? SHORT[parseDate(dateStr).getUTCDay()] : inWords(dateStr, { weekday: 'short' }).replace(/\.$/, ''));

const pad = (n) => String(n).padStart(2, '0');

export function isDateString(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'));
}

export function isTimeString(s) {
  return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

export function toMinutes(time) {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

export function fromMinutes(min) {
  return `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
}

function parseDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatUtcDate(dt) {
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function addDays(dateStr, days) {
  const dt = parseDate(dateStr);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatUtcDate(dt);
}

/** Monate addieren; der Tag wird am Monatsende gekappt (31.01. + 1 Monat = 28./29.02.). */
export function addMonths(dateStr, months) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return formatUtcDate(target);
}

export function diffDays(a, b) {
  return Math.round((parseDate(a) - parseDate(b)) / 86400000);
}

/** Kurznamen von Montag bis Sonntag in der Sprache der Seite (1.1.2024 war ein Montag) */
export const shortWeek = () => WEEKDAY_ORDER.map((k, i) => shortDay(`2024-01-0${i + 1}`));

export function weekdayKey(dateStr) {
  return WEEKDAY_KEYS[parseDate(dateStr).getUTCDay()];
}

/** Aktuelles Datum/Uhrzeit in einer Zeitzone. */
export function nowInTz(tz, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(now);
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  const date = `${p.year}-${p.month}-${p.day}`;
  const time = `${p.hour}:${p.minute}`;
  return { date, time, minutes: toMinutes(time) };
}

export function today(tz = 'Europe/Berlin') {
  return nowInTz(tz).date;
}

function tzOffsetMinutes(instant, tz) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((asUtc - instant.getTime()) / 60000);
}

/** Lokale Zeit einer Zeitzone -> echter Zeitpunkt (Date). */
export function zonedToUtc(dateStr, timeStr, tz) {
  const [y, mo, d] = dateStr.split('-').map(Number);
  const [h, mi] = timeStr.split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const off1 = tzOffsetMinutes(new Date(guess), tz);
  let ts = guess - off1 * 60000;
  const off2 = tzOffsetMinutes(new Date(ts), tz);
  if (off2 !== off1) ts = guess - off2 * 60000;
  return new Date(ts);
}

/** Kalendertag vor Ort zu einem Zeitstempel der Datenbank (Weltzeit): kurz nach Mitternacht ist dort schon morgen */
export function localDay(stamp, tz = 'Europe/Vienna') {
  const s = String(stamp);
  if (!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:/.test(s)) return s.slice(0, 10);
  const d = new Date(s.replace(' ', 'T') + (s.endsWith('Z') ? '' : 'Z'));
  return Number.isNaN(d.getTime()) ? s.slice(0, 10) : nowInTz(tz, d).date;
}

export function formatDateDE(dateStr, { weekday = false } = {}) {
  if (!dateStr) return '–';
  const s = localDay(dateStr);
  if (!isDateString(s)) return String(dateStr);
  const [y, m, d] = s.split('-');
  const base = `${d}.${m}.${y}`;
  return weekday ? `${shortDay(s)}, ${base}` : base;
}

export function formatDayShort(dateStr) {
  const [, m, d] = dateStr.split('-');
  return `${shortDay(dateStr)} ${d}.${m}.`;
}

/** "2026-12-17 13:05:00" (SQLite UTC) -> "17.12.2026 14:05" in Zeitzone */
export function formatTimestampDE(sqliteUtc, tz = 'Europe/Berlin') {
  if (!sqliteUtc) return '–';
  const d = new Date(String(sqliteUtc).replace(' ', 'T') + (String(sqliteUtc).endsWith('Z') ? '' : 'Z'));
  if (Number.isNaN(d.getTime())) return String(sqliteUtc);
  const { date, time } = nowInTz(tz, d);
  return `${formatDateDE(date)} ${time}`;
}

/** „Montag, 21. Dezember“ */
export const longDay = (dateStr) => inWords(dateStr, { weekday: 'long', day: 'numeric', month: 'long' });
/** „Dezember“ */
export const monthName = (dateStr) => inWords(dateStr, { month: 'long' });
