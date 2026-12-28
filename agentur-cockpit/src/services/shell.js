// Was das Mac- und Windows-Programm vom Cockpit erfaehrt: neue Buchungen, der Stand von heute und der Online-Zugang.
// Umgekehrt hilft das Programm dem Cockpit: Es erkennt Text in Fotos und stellt die KI des Computers bereit.
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { REAL_CLIENTS, get } from '../db.js';
import { config } from '../config.js';
import { createLoginTicket, passwordConfigured } from '../lib/auth.js';
import { labels, tr, withLang } from '../lib/i18n.js';
import { askShell, onShell, setShellAbilities, tellShell } from '../lib/shell.js';
import { inLanguage, onLive } from '../lib/live.js';
import { getSettings } from '../settings.js';
import { setLocalAI } from './ai.js';
import { pulseData } from './pulse.js';
import { startTunnel, stopTunnel, tunnelState } from './tunnel.js';

const PLUS = new Set(['buchung', 'gerettet', 'zahlung']);

const near = (n) => Math.min(1.5, Math.max(-0.5, Number(n) || 0));
/** Text in einem Foto erkennen. Das Bild bleibt auf diesem Computer und wird danach geloescht. */
export async function readImage(buffer) {
  const dir = path.join(config.dataDir, 'einlesen');
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, randomUUID());
  const flat = `${file}.jpg`; // vom Programm geradegerichtet
  try {
    writeFileSync(file, buffer, { mode: 0o600 });
    const out = await askShell('lesen', { datei: file, bild: flat }, 45_000);
    const pieces = (Array.isArray(out.teile) ? out.teile : []).slice(0, 600).map((p) => ({ text: String(p.text || '').slice(0, 300), x: near(p.x), y: near(p.y), w: near(p.w), h: near(p.h) }));
    return { pieces, image: existsSync(flat) ? `data:image/jpeg;base64,${readFileSync(flat).toString('base64')}` : null };
  } finally {
    for (const f of [file, flat]) rmSync(f, { force: true });
  }
}

/** Sprache des Programms: die zuletzt am Computer selbst gewaehlte */
const language = () => getSettings().ui_lang || 'de';

/** Zahlen fuer Menueleiste, Dock und Sperrbildschirm */
export function shellState() {
  const { numbers, time, date } = pulseData();
  const next = get(
    `SELECT b.start, b.service_name, c.name FROM bookings b JOIN clients c ON c.id = b.client_id
     WHERE b.status = 'bestaetigt' AND b.date = ? AND b.start >= ? AND c.id IN ${REAL_CLIENTS} ORDER BY b.start LIMIT 1`, date, time);
  const past = get(`SELECT COUNT(*) AS n FROM bookings WHERE status = 'bestaetigt' AND date = ? AND start < ? AND client_id IN ${REAL_CLIENTS}`, date, time).n;
  const open = get(`SELECT COUNT(*) AS n FROM inquiries WHERE status = 'neu' AND client_id IN ${REAL_CLIENTS}`).n;
  const tunnel = tunnelState();
  return {
    heute: numbers.today, erledigt: past, gebucht: numbers.booked, gerettet: numbers.rescued, betriebe: numbers.running, anfragen: open,
    naechster: next ? { zeit: next.start, leistung: tr(next.service_name, language()), betrieb: next.name } : null,
    online: tunnel.phase, adresse: tunnel.url, agentur: getSettings().agency_name, eingerichtet: passwordConfigured(), sprache: language(),
  };
}

export function connectShell() {
  let pending = null;
  const state = () => {
    // Mehrere Ereignisse auf einmal ergeben nur eine Meldung
    pending ||= setTimeout(() => { pending = null; tellShell('stand', shellState()); }, 80);
  };
  onLive((live) => {
    if (live.demo) return;
    if (live.signal) {
      if (live.type === 'online' || live.type === 'sprache') state();
      return;
    }
    const event = withLang(language(), () => inLanguage(live));
    tellShell('ereignis', { art: event.type, titel: event.title, text: event.text, was: event.what, wann: event.when, betrieb: event.name || '', betrag: PLUS.has(event.type) && event.cents > 0 ? event.cents : 0, farbe: event.color || '', pfad: event.url });
    state();
  });
  onShell('stand', state);
  onShell('kann', ({ liste }) => setShellAbilities(liste));
  onShell('anmelden', ({ ziel }) => {
    if (!passwordConfigured()) return { pfad: '/einrichtung' };
    return { pfad: `/programm/${createLoginTicket()}?ziel=${encodeURIComponent(String(ziel || '/admin'))}` };
  });
  onShell('online', ({ an }) => (an ? startTunnel(tunnelState().domain.ready ? 'domain' : 'probe') : stopTunnel()));
  onShell('ki', ({ bereit, name }) => setLocalAI(bereit ? { name: String(name || labels('KI auf diesem Computer')), ask: (request) => askShell('ki', request, request.timeoutMs) } : null));
  const timer = setInterval(state, 60_000);
  timer.unref();
  tellShell('bereit', { port: config.port, ...shellState() });
}
