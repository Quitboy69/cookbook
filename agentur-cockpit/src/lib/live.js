// Live-Ereignisse: Was gerade in der Stadt passiert (Buchung, Absage, gerettete Luecke ...).
// Das Cockpit hoert per Server-Sent Events zu; Mac- und Windows-Programm bekommen dieselben Ereignisse.
// Enthaelt nie Namen oder Kontaktdaten von Endkund:innen.
import { EventEmitter } from 'node:events';

const bus = new EventEmitter();
bus.setMaxListeners(200);
const recent = [];
let nextId = 1;

/** Ereignis an alle verbundenen Fenster senden. Wirft nie. */
export function publish(type, data = {}) {
  const event = { id: nextId++, type, at: Date.now(), ...data };
  recent.push(event);
  if (recent.length > 60) recent.shift();
  try {
    bus.emit('event', event);
  } catch (err) {
    console.error('[live]', err?.message || err);
  }
  return event;
}

export const recentEvents = () => recent.slice();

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
  const write = (event) => {
    const out = filter(event);
    if (out) res.write(`id: ${out.id}\nevent: ${out.type}\ndata: ${JSON.stringify(out)}\n\n`);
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
