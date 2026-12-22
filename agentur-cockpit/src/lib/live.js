// Live-Ereignisse: Was gerade in der Stadt passiert (Buchung, Absage, gerettete Luecke ...).
// Das Cockpit hoert per Server-Sent Events zu; Mac- und Windows-Programm bekommen dieselben Ereignisse.
// Enthaelt nie Namen oder Kontaktdaten von Endkund:innen.
import { EventEmitter } from 'node:events';
import { isDemoClient } from '../db.js';
import { getSettings } from '../settings.js';
import { addDays, formatDateDE, today } from './dates.js';
import { inGerman, labels, lang, tr, withLang } from './i18n.js';

const bus = new EventEmitter();
bus.setMaxListeners(200);
const recent = [];
/** Ab hier merkt sich das Programm Ereignisse; Aelteres steht in der Datenbank. */
export const LIVE_SINCE = Date.now();
let nextId = 1;

/** „heute 14:30“, „morgen 9:00“ oder „Do, 24.12. 9:00“ */
function when({ date, start }) {
  if (!date) return '';
  const now = today(getSettings().default_timezone);
  return `${date === now ? 'heute' : date === addDays(now, 1) ? 'morgen' : formatDateDE(date, { weekday: true }).slice(0, -4)} ${start}`;
}
const TEXT = labels({
  buchung: (e) => ['Neue Buchung', [e.service, when(e)]],
  gerettet: (e) => ['Lücke gerettet', [e.service, when(e)]],
  luecke: (e) => ['Ersatz wird gesucht', [e.service, when(e)]],
  blitz: (e) => ['Jetzt für alle buchbar', [e.service, when(e)]],
  storno: (e) => ['Termin abgesagt', [e.service, when(e)]],
  warteliste: (e) => ['Neu auf der Warteliste', [e.service]],
  anfrage: (e) => [e.urgent ? 'Dringende Anfrage' : 'Neue Anfrage', [e.topic]],
  zahlung: () => ['Zahlung ist da', []],
  interessent: (e) => ['Neuer Interessent', [e.topic]],
  neukunde: () => ['Neuer Kunde', []],
});

const RETTER = new Set(['luecke', 'blitz', 'gerettet', 'warteliste']);
/** Seite im Cockpit, die zu diesem Ereignis gehoert */
const pathOf = (e) => (e.leadId ? `/admin/leads/${e.leadId}` : e.clientId ? `/admin/kunden/${e.clientId}${RETTER.has(e.type) ? '#retter' : ''}` : '/admin/buchungen');

/** Ueberschrift, Zeile und Ziel fuer Fenster, Mitteilungen und Feed – ueberall dasselbe. */
export function describe(event) {
  const [title, parts] = TEXT[event.type]?.(event) || [event.type, []];
  return { title, text: parts.filter(Boolean).join(', '), what: parts[0] || '', when: parts[1] || '', url: pathOf(event) };
}

/** Ereignis an alle verbundenen Fenster senden. Wirft nie. */
export function publish(type, data = {}) {
  const event = { id: nextId++, type, at: Date.now(), ...data };
  // Betriebe aus Vorfuehrungen: nur die Vorfuehrung selbst zeigt diese Ereignisse
  if (event.clientId && isDemoClient(event.clientId)) event.demo = true;
  Object.assign(event, inGerman(() => describe(event)));
  recent.push(event);
  if (recent.length > 60) recent.shift();
  try {
    bus.emit('event', event);
  } catch (err) {
    console.error('[live]', err?.message || err);
  }
  return event;
}

/** Nur ein Anstoss fuer offene Fenster (z. B. naechste Szene der Vorfuehrung) – kein Eintrag im Verlauf. */
export const signal = (type, data = {}) => bus.emit('event', { id: 0, type, at: Date.now(), signal: true, ...data });

/** Ereignis in der Sprache dieses Fensters; gespeichert ist es deutsch. */
export function inLanguage(event) {
  if (lang() === 'de' || event.signal) return event;
  const [title, ...rest] = [event.title, event.what, event.when].map((x) => tr(x));
  return { ...event, title, what: rest[0], when: rest[1], text: rest.filter(Boolean).join(', ') };
}

export const recentEvents = () => recent.map(inLanguage);

/** Zuhoeren (Desktop-Programme, Tests). Rueckgabe: Funktion zum Abmelden. */
export function onLive(fn) {
  bus.on('event', fn);
  return () => bus.off('event', fn);
}

const PING_MS = 25_000;

/** SSE-Verbindung bedienen, bis das Fenster zugeht. filter(event) -> Ereignis oder null. */
export function serveLive(req, res, filter = (e) => e) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store, no-transform',
    'X-Accel-Buffering': 'no',
    Connection: 'keep-alive',
  });
  res.write('retry: 3000\n\n');
  const code = lang();
  const write = (event) => {
    const out = filter(event);
    if (out) res.write(`${out.id ? `id: ${out.id}\n` : ''}data: ${JSON.stringify(withLang(code, () => inLanguage(out)))}\n\n`);
  };
  // Nach kurzer Unterbrechung verpasste Ereignisse nachliefern
  const last = Number(req.headers['last-event-id'] || 0);
  if (last) for (const e of recent) if (e.id > last) write(e);
  const off = onLive(write);
  const ping = setInterval(() => res.write(': ping\n\n'), PING_MS);
  ping.unref?.();
  const close = () => {
    clearInterval(ping);
    off();
  };
  req.on('close', close);
  res.on('error', close);
}
