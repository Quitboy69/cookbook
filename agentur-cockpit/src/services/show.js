// Vorfuehrung: Ein Betrieb erlebt in sieben Szenen, was die Software fuer ihn tut – mit eigenem Namen, eigenen Leistungen
// und den echten Ablaeufen (Buchungsseite, Absage, Warteliste, Zusage). Nichts davon ist nachgebaut.
// Dahinter steht ein Kunde mit dem Merkmal "demo": Er zaehlt nirgends mit, loescht sich nach 30 Tagen von selbst
// und wird mit der Unterschrift zum echten Kunden.
import { all, get, insertRow, isDemoClient as isDemo, logEvent, run, tx } from '../db.js';
import { randomToken } from '../lib/auth.js';
import { addDays, fromMinutes, localDay, longDay, nowInTz, today, weekdayKey } from '../lib/dates.js';
import { money } from '../lib/html.js';
import { german, labels, t, tr } from '../lib/i18n.js';
import { reachable } from '../lib/lan.js';
import { onLive, publish, signal } from '../lib/live.js';
import { getSettings } from '../settings.js';
import { BookingError, cancelBooking, insertBooking } from './bookings.js';
import { clientMeta, createQuote, products, quoteTotals, quoteToken, setClientMeta, signQuote } from './catalog.js';
import { createAppStart, createLogin } from './client-auth.js';
import { DEFAULT_HOURS, SERVICE_TEMPLATES, clientServices, createClient, welcome } from './clients.js';
import { CATEGORIES, geocode } from './leadfinder.js';
import { CATEGORY_ICONS, comboPartners, heuteEnabled, isDropOff, netClients, walkMinutes } from './network.js';
import { claimOffer } from './retter.js';
import { availableSlots, closedDateSet, osmOpeningHoursToJson, parseHoursJson, parseIntervals } from './slots.js';

export const SCENES = labels([
  { key: 'stadt', title: 'Ihre Stadt bei Nacht', steps: 2 },
  { key: 'luecken', title: 'Was leere Plätze kosten', steps: 2 },
  { key: 'buchen', title: 'Selbst buchen', steps: 3 },
  { key: 'retter', title: 'Der Lücken-Retter', steps: 3 },
  { key: 'netz', title: 'Gemeinsam voll', steps: 2 },
  { key: 'angebot', title: 'Das Angebot', steps: 2 },
  { key: 'start', title: 'Es geht los', steps: 1 },
]);
const scene = (key) => SCENES.findIndex((s) => s.key === key);
const KEEP_DAYS = 30;
const REMOTE_HOURS = 12;
const NAMES = german(['Anna B.', 'Lukas H.', 'Sofia M.', 'Elif K.', 'Marko P.', 'Lena W.', 'David R.', 'Mia S.', 'Emir T.', 'Nina F.', 'Paul G.', 'Sara L.', 'Felix E.', 'Julia N.', 'Amir D.', 'Clara Z.', 'Tobias V.', 'Ivana J.', 'Max O.', 'Leyla A.']);
const WAITING = german(['Hannah S.', 'Daniel F.', 'Merve Y.']);
const NO_PHONE = '000 0000 0'; // gibt es nicht – so kann nie jemand versehentlich angerufen werden

// ---------------------------------------------------------------------------
// Laufende Vorfuehrungen (nur im Arbeitsspeicher)
// ---------------------------------------------------------------------------
const sessions = new Map();

function session(id) {
  if (!sessions.has(id)) sessions.set(id, { scene: 0, step: 0, rev: 1, startedAt: null, remote: null, remoteUntil: 0, cancelledAt: null, rescuedAt: null, simulated: false, quote: null, signed: null });
  return sessions.get(id);
}
function changed(id) {
  const s = session(id);
  s.rev++;
  signal('show', { clientId: id, rev: s.rev });
}

/** Buchung am eigenen Handy, Zusage ueber den Link: Die Buehne geht von selbst weiter. */
onLive((e) => {
  const s = !e.signal && e.clientId && sessions.get(e.clientId);
  if (!s) return;
  if (e.type === 'gerettet') {
    s.rescuedAt ||= e.at;
    if (s.scene === scene('retter')) s.step = 2;
  } else if (e.type === 'buchung' && s.scene === scene('buchen')) s.step = 1;
  s.rev++;
});

/** Kunde zur Vorfuehrung – nach der Unterschrift noch, solange die letzte Szene offen ist. */
export function showClient(id) {
  const client = get('SELECT * FROM clients WHERE id = ?', Number(id));
  return client && (isDemo(client.id) || sessions.get(client.id)?.signed) ? client : null;
}

export function listShows() {
  return all("SELECT c.* FROM clients c JOIN client_meta m ON m.client_id = c.id AND m.key = 'demo' AND m.value = '1' ORDER BY c.id DESC").map((c) => ({
    ...c,
    day: clientMeta(c.id).show_tag,
    deletesOn: addDays(localDay(c.created_at), KEEP_DAYS),
  }));
}

// ---------------------------------------------------------------------------
// Vorbereiten
// ---------------------------------------------------------------------------
const COLORS = { friseur: '#d02c76', kosmetik: '#c2508f', nagelstudio: '#d6336c', massage: '#0f8a76', physio: '#1f7fb5', werkstatt: '#c4551a', autohaus: '#2563c9', restaurant: '#b3392f', fitness: '#2f8f3a', tierarzt: '#3a7d44', hundesalon: '#a8631b', tattoo: '#5b4bb5', fotograf: '#6d4bb0', elektriker: '#b07a00', installateur: '#1b74c4', reinigung: '#1d8f8a', handwerk: '#96602b', fahrschule: '#b8860b' };

/** Vorschlag fuer das Formular – aus dem Lead, sonst leer. */
export function showDraft(lead = null, category = lead?.category || 'friseur') {
  const cat = SERVICE_TEMPLATES[category] ? category : 'friseur';
  return {
    lead_id: lead?.id || null,
    name: lead?.name || '',
    category: cat,
    street: lead?.street || '',
    postcode: lead?.postcode || '',
    city: lead?.city || getSettings().agency_city || '',
    phone: lead?.phone || '',
    email: lead?.email || '',
    website: lead?.website || '',
    contact_person: '',
    brand_color: COLORS[cat] || '#7c3aed',
    hours: osmOpeningHoursToJson(lead?.opening_hours) || DEFAULT_HOURS,
    services: SERVICE_TEMPLATES[cat].map(([name, minutes, cents]) => ({ name, minutes, cents })),
  };
}

const hasHours = (hours) => Object.values(hours || {}).some((h) => parseIntervals(h).length);

/** Vorfuehrung anlegen oder aendern. Wirft BookingError mit verstaendlichem Text. */
export function saveShow(input, id = null) {
  const name = String(input.name || '').trim();
  if (name.length < 2) throw new BookingError('Bitte den Namen des Betriebs angeben.');
  const services = (input.services || []).filter((s) => s.name && s.minutes >= 5);
  if (!services.length) throw new BookingError('Bitte mindestens eine Leistung angeben.');
  if (!hasHours(input.hours)) throw new BookingError('Bitte an mindestens einem Tag Öffnungszeiten eintragen.');
  return tx(() => {
    const lead = input.lead_id ? get('SELECT * FROM leads WHERE id = ?', input.lead_id) : null;
    const known = id ? get('SELECT * FROM clients WHERE id = ?', id) : null;
    const data = {
      name, category: CATEGORIES[input.category] ? input.category : 'friseur', contact_person: input.contact_person || '', street: input.street || '', postcode: input.postcode || '', city: input.city || '',
      phone: input.phone || '', email: input.email || '', website: input.website || '',
    };
    const clientId = known ? known.id : createClient({ ...data, lead_id: lead?.id ?? null, opening_hours: input.hours, monthly_price_cents: 0, plan_name: 'Vorführung', greeting: ' ' }, { withTemplates: false, demo: true });
    const moved = !known || known.street !== data.street || known.city !== data.city || known.postcode !== data.postcode;
    const samePlace = lead && (lead.street || '') === data.street && (lead.city || '') === data.city;
    run(
      `UPDATE clients SET name = ?, category = ?, contact_person = ?, street = ?, postcode = ?, city = ?, phone = ?, email = ?, website = ?, notify_email = '', brand_color = ?, opening_hours_json = ?,
        greeting = ?, min_notice_hours = 0, max_days_ahead = 30, capacity = 1, slot_interval = 15, monthly_price_cents = 0, paid_until = ?, lat = ?, lon = ?, updated_at = datetime('now') WHERE id = ?`,
      data.name, data.category, data.contact_person, data.street, data.postcode, data.city, data.phone, data.email, data.website,
      /^#[0-9a-f]{6}$/i.test(input.brand_color || '') ? input.brand_color : COLORS[data.category] || '#7c3aed', JSON.stringify(input.hours),
      welcome(data.name, true), addDays(today(), KEEP_DAYS + 5),
      samePlace ? lead.lat : moved ? null : known.lat, samePlace ? lead.lon : moved ? null : known.lon, clientId,
    );
    run('DELETE FROM services WHERE client_id = ?', clientId);
    services.slice(0, 12).forEach((s, i) => insertRow('services', { client_id: clientId, name: String(s.name).slice(0, 120), duration_min: Math.min(600, s.minutes), price_cents: s.cents ?? null, sort: i }));
    if (input.items) setClientMeta(clientId, { show_pakete: JSON.stringify(input.items) });
    if (!known) logEvent('vorfuehrung', `Vorführung für ${name} vorbereitet`, { leadId: lead?.id ?? null });
    resetShow(clientId);
    return clientId;
  });
}

/** Adresse nachschlagen, falls der Betrieb noch keine Lage auf der Karte hat. */
export async function locateShow(id) {
  const c = get('SELECT * FROM clients WHERE id = ?', id);
  if (!c || Number.isFinite(c.lat) || !c.city) return c;
  const hit = await geocode([c.street, [c.postcode, c.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')).catch(() => null);
  if (hit) run('UPDATE clients SET lat = ?, lon = ? WHERE id = ?', hit.lat, hit.lon, id);
  return get('SELECT * FROM clients WHERE id = ?', id);
}

export function deleteShow(id) {
  if (!isDemo(Number(id))) return false;
  // Uebergebene Angebote an einen Lead bleiben, Entwuerfe aus der Vorfuehrung nicht
  run("DELETE FROM quotes WHERE client_id = ? AND status != 'angenommen' AND (lead_id IS NULL OR status = 'entwurf')", Number(id));
  run('DELETE FROM clients WHERE id = ?', Number(id));
  sessions.delete(Number(id));
  return true;
}

/** Taeglich: Vorfuehrungen, aus denen nichts wurde, samt aller Daten loeschen. */
export function cleanupShows(todayStr = today()) {
  let n = 0;
  for (const c of listShows()) if (c.deletesOn <= todayStr && deleteShow(c.id)) n++;
  return n;
}

// ---------------------------------------------------------------------------
// Der Beispieltag
// ---------------------------------------------------------------------------
/** Die Leistung, um die sich alles dreht: gaengige Dauer, moeglichst mit Preis. */
export function mainService(clientId) {
  const list = clientServices(clientId, { onlyActive: true });
  const score = (s) => (s.price_cents ? 2 : 0) + (s.duration_min >= 30 && s.duration_min <= 75 ? 2 : s.duration_min <= 120 ? 1 : 0) - s.sort * 0.1;
  return list.reduce((a, b) => (score(b) > score(a) ? b : a), list[0]);
}

/** Naechster Tag nach heute, an dem genug offen ist – lieber ein voller Arbeitstag als ein kurzer Samstag. */
export function showDay(client) {
  const closed = closedDateSet(client);
  const hours = parseHoursJson(client.opening_hours_json);
  const now = nowInTz(client.timezone).date;
  let best = null;
  for (let i = 1; i <= 8; i++) {
    const date = addDays(now, i);
    if (closed.has(date)) continue;
    const open = parseIntervals(hours[weekdayKey(date)]).reduce((sum, [a, b]) => sum + b - a, 0);
    const value = Math.min(open, 420) - i * 12;
    if (open >= 60 && (!best || value > best.value)) best = { date, value };
  }
  return best?.date || null;
}

/** Tag fuellen: ein Termin, der spaeter absagt, zwei freie Plaetze zum Selbstbuchen, der Rest gut belegt. */
function planDay(client, date) {
  const intervals = parseIntervals(parseHoursJson(client.opening_hours_json)[weekdayKey(date)]);
  const services = clientServices(client.id, { onlyActive: true });
  const main = mainService(client.id);
  const need = main.duration_min;
  const total = intervals.reduce((s, [a, b]) => s + b - a, 0);
  const at = (share) => {
    let left = total * share;
    for (const [a, b] of intervals) {
      if (left <= b - a) return Math.round((a + left) / 15) * 15;
      left -= b - a;
    }
    return intervals.at(-1)[1];
  };
  const blocks = [];
  /** Block moeglichst nah an der Wunschzeit unterbringen. */
  const reserve = (wish, length, kind) => {
    let best = null;
    for (const [a, b] of intervals) for (let s = a; s + length <= b; s += 15) {
      if (blocks.some((x) => s < x.end && s + length > x.start)) continue;
      if (best === null || Math.abs(s - wish) < Math.abs(best - wish)) best = s;
    }
    if (best !== null) blocks.push({ start: best, end: best + length, kind });
    return best;
  };
  reserve(at(0.58), need, 'absage');
  reserve(at(0.26), need, 'frei');
  if (total >= need * 5) reserve(at(0.86), need, 'frei');
  blocks.sort((a, b) => a.start - b.start);

  const filler = services.filter((s) => s.duration_min <= Math.max(120, need)).sort((a, b) => a.sort - b.sort);
  const pool = filler.some((s) => s.duration_min >= 30) ? filler.filter((s) => s.duration_min >= 30) : filler.length ? filler : services;
  const out = [];
  const used = new Map([[main.id, 1]]);
  for (const [a, b] of intervals) {
    let pos = a;
    const stops = [...blocks.filter((x) => x.start >= a && x.end <= b), { start: b, end: b }];
    for (const stop of stops) {
      while (pos < stop.start) {
        const fits = pool.filter((s) => pos + s.duration_min <= stop.start);
        if (!fits.length) break;
        const service = fits.reduce((a, b) => ((used.get(b.id) || 0) < (used.get(a.id) || 0) ? b : a));
        used.set(service.id, (used.get(service.id) || 0) + 1);
        out.push({ service, start: pos });
        pos += Math.ceil(service.duration_min / 15) * 15;
      }
      if (stop.kind === 'absage') out.push({ service: main, start: stop.start, victim: true });
      pos = Math.max(pos, stop.end);
    }
  }
  return out.sort((x, y) => x.start - y.start);
}

/** Beispieltag neu aufbauen und die Buehne an den Anfang stellen. */
export function resetShow(id) {
  const client = get('SELECT * FROM clients WHERE id = ?', id);
  const date = showDay(client);
  tx(() => {
    for (const table of ['bookings', 'waitlist', 'gaps', 'executions', 'events']) run(`DELETE FROM ${table} WHERE client_id = ?`, id);
    setClientMeta(id, { show_tag: date, show_absage: null, retter: '1', blitz_vorlauf: null });
    if (!date) return;
    planDay(client, date).forEach(({ service, start, victim }, i) => {
      const b = insertBooking(client, { service_id: service.id, date, start: fromMinutes(start), customer_name: NAMES[i % NAMES.length] }, { source: 'show', force: true });
      if (victim) setClientMeta(id, { show_absage: b.id });
    });
    const main = mainService(id);
    const now = nowInTz(client.timezone).date;
    for (const name of WAITING) {
      insertRow('waitlist', { client_id: id, service_id: main.id, service_name: main.name, name, phone: NO_PHONE, date_from: now, date_to: addDays(now, 14), daytime: 'egal', token: randomToken(18) });
    }
  });
  Object.assign(session(id), { scene: 0, step: 0, startedAt: null, cancelledAt: null, rescuedAt: null, simulated: false });
  changed(id);
}

/** Liegt der Beispieltag in der Vergangenheit (Vorfuehrung vor ein paar Tagen vorbereitet), wird er neu angelegt. */
export function freshen(client) {
  const day = clientMeta(client.id).show_tag;
  if (isDemo(client.id) && (!day || day <= nowInTz(client.timezone).date)) resetShow(client.id);
}

// ---------------------------------------------------------------------------
// Steuern
// ---------------------------------------------------------------------------
/** Weiter, zurueck oder direkt zu einer Szene. Manche Schritte loesen echte Ablaeufe aus. */
export function moveShow(client, { dir = 0, to = null, step = 0 } = {}) {
  const s = session(client.id);
  s.startedAt ||= Date.now();
  const last = s.signed ? SCENES.length - 1 : SCENES.length - 2; // "Es geht los" gibt es erst mit Unterschrift
  if (to !== null) {
    s.scene = Math.min(last, Math.max(0, Number(to) || 0));
    s.step = Math.min(SCENES[s.scene].steps - 1, Math.max(0, Number(step) || 0));
  } else if (dir > 0) {
    if (s.step + 1 < SCENES[s.scene].steps) s.step++;
    else if (s.scene < last) (s.scene++, (s.step = 0));
  } else if (dir < 0) {
    if (s.step > 0) s.step--;
    else if (s.scene > 0) (s.scene--, (s.step = SCENES[s.scene].steps - 1));
  }
  if (s.scene === scene('angebot') && s.step === 1 && !s.signed) {
    try {
      s.quote = quoteToken(quoteFor(client));
    } catch {
      s.step = 0; // ohne ausgewaehlte Leistung gibt es nichts zu unterschreiben
    }
  }
  if (s.scene === scene('retter') && !s.signed) {
    if (s.step >= 1) startRescue(client, s);
    if (s.step >= 2) finishRescue(client, s);
  }
  changed(client.id);
  return s;
}

function startRescue(client, s) {
  if (s.cancelledAt) return;
  const id = Number(clientMeta(client.id).show_absage);
  if (!id || get('SELECT status FROM bookings WHERE id = ?', id)?.status !== 'bestaetigt') return;
  s.cancelledAt = Date.now();
  cancelBooking(id, { by: 'kunde' }); // der echte Ablauf: Luecke, erste Welle, Angebote
}

/** Hat noch niemand ueber den Link zugesagt, sagt die erste Person der Warteliste zu – auf der Buehne als "simuliert" gekennzeichnet. */
function finishRescue(client, s) {
  if (s.rescuedAt) return;
  const offer = get("SELECT o.token FROM offers o JOIN gaps g ON g.id = o.gap_id WHERE g.client_id = ? AND g.status = 'offen' AND o.status = 'offen' ORDER BY o.id LIMIT 1", client.id);
  if (!offer) return;
  s.simulated = true;
  claimOffer(offer.token);
  s.rescuedAt ||= Date.now();
}

const whole = (v, max) => Math.min(max, Math.max(0, Math.round(Number(v) || 0)));
/** Eigene Zahlen des Betriebs: Absagen pro Woche, die leer bleiben, und Durchschnittspreis in Euro. */
export function setNumbers(client, input) {
  const now = numbers(client);
  const next = { absagen: input.absagen === undefined ? now.absagen : whole(input.absagen, 60), preis: input.preis === undefined ? now.preis : whole(input.preis, 2000) };
  setClientMeta(client.id, { show_zahlen: JSON.stringify(next) });
  changed(client.id);
}
function parse(json, fallback) {
  try {
    return JSON.parse(json) ?? fallback;
  } catch {
    return fallback;
  }
}
function numbers(client, meta = clientMeta(client.id)) {
  const { absagen = 0, preis = 0 } = parse(meta.show_zahlen, {});
  const jahr = absagen * preis * 52;
  return { absagen, preis, monat: Math.round(jahr / 12), jahr };
}

// ---------------------------------------------------------------------------
// Fernbedienung: ein geheimer Link, der nur weiterblaettern und Stichworte zeigen kann
// ---------------------------------------------------------------------------
export function remoteToken(id) {
  const s = session(id);
  if (!s.remote || s.remoteUntil < Date.now()) (s.remote = randomToken(18)), (s.remoteUntil = Date.now() + REMOTE_HOURS * 3600_000);
  return s.remote;
}
export function showByRemote(token) {
  for (const [id, s] of sessions) if (s.remote && s.remote === String(token) && s.remoteUntil > Date.now()) return showClient(id);
  return null;
}

// ---------------------------------------------------------------------------
// Zustand fuer Buehne und Fernbedienung
// ---------------------------------------------------------------------------
/** "Maria Huber" -> "Maria H." – auf der grossen Leinwand steht nie der volle Name. */
export function shortName(name) {
  const parts = String(name || '').trim().split(/\s+/);
  return parts.length < 2 ? parts[0] || '' : `${parts[0]} ${parts.at(-1)[0].toUpperCase()}.`;
}

export function showItems(client, meta = clientMeta(client.id)) {
  const chosen = new Map(parse(meta.show_pakete, []).map((x) => [x.id, x]));
  return products({ onlyActive: true }).map((p) => ({ id: p.id, name: p.name, area: p.area, billing: p.billing, cents: chosen.get(p.id)?.cents ?? p.price_cents, text: p.description, on: chosen.has(p.id), quota: p.quota ?? null }));
}
export function toggleItem(client, productId, on) {
  const items = showItems(client).filter((i) => (i.id === Number(productId) ? on : i.on));
  setClientMeta(client.id, { show_pakete: JSON.stringify(items.map(({ id, cents }) => ({ id, cents }))) });
  if (session(client.id).quote && items.length) quoteFor(client); // offenes Angebot auf demselben Stand halten
  changed(client.id);
}
const quoteLines = (items) => items.filter((i) => i.on).map((i) => ({ product_id: i.id, area: i.area, name: i.name, description: i.text || '', billing: i.billing, price_cents: i.cents, qty: 1, quota: i.quota }));

/** Umgebung: echte Mitglieder des Netzwerks – sonst ehrlich nur, wie viele passende Betriebe es in Gehweite gibt. */
function around(client) {
  if (!Number.isFinite(client.lat)) return { mode: 'ohne', count: 0, shops: [] };
  const partner = comboPartners(client.category);
  const near = (list) => list.map((c) => ({ ...c, walk: walkMinutes(client, c) })).filter((c) => c.walk !== null && c.walk <= 15 && c.category !== client.category && partner.has(c.category)).sort((a, b) => a.walk - b.walk);
  const members = heuteEnabled() ? near(netClients()) : [];
  if (members.length >= 2) return { mode: 'netz', count: members.length, shops: members.slice(0, 7).map((c) => ({ id: c.id, name: c.name, icon: CATEGORY_ICONS[c.category] || '📍', lat: c.lat, lon: c.lon, walk: c.walk, color: c.brand_color })) };
  const leads = near(all('SELECT id, category, lat, lon FROM leads WHERE lat IS NOT NULL AND ABS(lat - ?) < 0.02 AND ABS(lon - ?) < 0.03', client.lat, client.lon));
  return { mode: 'umgebung', count: leads.length, shops: leads.slice(0, 8).map((l) => ({ id: `l${l.id}`, name: tr(CATEGORIES[l.category]?.label || '').split(' / ')[0], icon: CATEGORY_ICONS[l.category] || '📍', lat: l.lat, lon: l.lon, walk: l.walk, color: COLORS[l.category] || '#8b5cf6' })) };
}

/** Beispiel fuer einen Kombi-Termin: Wer gibt etwas ab, wer nutzt die Wartezeit? */
function comboExample(client, main) {
  const own = { icon: CATEGORY_ICONS[client.category] || '📍', name: client.name, service: tr(main.name), minutes: main.duration_min, own: true };
  if (isDropOff(client, main)) return { first: own, second: { icon: CATEGORY_ICONS.friseur, name: t('Friseur in der Nähe'), service: t('Haarschnitt'), minutes: 30 }, kind: 'abgeben' };
  if (main.duration_min <= 90) return { first: { icon: CATEGORY_ICONS.werkstatt, name: t('Werkstatt in der Nähe'), service: t('Reifenwechsel'), minutes: Math.max(90, main.duration_min + 45) }, second: own, kind: 'warten' };
  return { first: own, second: { icon: CATEGORY_ICONS.restaurant, name: t('Restaurant in der Nähe'), service: t('Tisch für zwei'), minutes: 90 }, kind: 'danach' };
}

export function showState(client) {
  const meta = clientMeta(client.id);
  const s = session(client.id);
  const main = mainService(client.id);
  const date = meta.show_tag || showDay(client);
  const intervals = date ? parseIntervals(parseHoursJson(client.opening_hours_json)[weekdayKey(date)]) : [];
  const rows = all("SELECT * FROM bookings WHERE client_id = ? AND status = 'bestaetigt' ORDER BY date, start", client.id);
  const victim = meta.show_absage ? get('SELECT * FROM bookings WHERE id = ?', Number(meta.show_absage)) : null;
  const gap = get('SELECT * FROM gaps WHERE client_id = ? ORDER BY id LIMIT 1', client.id);
  const offers = gap ? all('SELECT o.*, w.name FROM offers o JOIN waitlist w ON w.id = o.waitlist_id WHERE o.gap_id = ? ORDER BY o.id', gap.id) : [];
  const base = reachable();
  const items = showItems(client, meta);
  const totals = quoteTotals(quoteLines(items));
  const calc = numbers(client, meta);
  const value = calc.preis * 100 || main?.price_cents || 0;
  const open = offers.find((o) => o.status === 'offen');
  const slots = date && main ? availableSlots(client, main, date, rows.filter((b) => b.date === date), nowInTz(client.timezone)).length : 0;
  return {
    rev: s.rev,
    scene: s.scene,
    step: s.step,
    startedAt: s.startedAt,
    scenes: SCENES.map((x) => ({ key: x.key, title: t(x.title), steps: x.steps })),
    shop: { id: client.id, name: client.name, icon: CATEGORY_ICONS[client.category] || '📍', color: client.brand_color, lat: client.lat, lon: client.lon, city: client.city, address: [client.street, client.city].filter(Boolean).join(', '), slug: client.slug, person: client.contact_person || '' },
    day: { date, label: date ? longDay(date) : '', weekday: date ? longDay(date).split(',')[0] : '', intervals, free: slots },
    main: main ? { name: tr(main.name), minutes: main.duration_min, cents: main.price_cents } : null,
    bookings: rows.map((b) => ({ id: b.id, date: b.date, start: b.start, end: b.end, service: tr(b.service_name), name: shortName(b.customer_name), cents: b.price_cents, kind: b.source === 'show' ? 'beispiel' : b.source === 'retter' ? 'gerettet' : 'eigen', victim: b.id === victim?.id })),
    victim: victim && { id: victim.id, start: victim.start, end: victim.end, service: tr(victim.service_name), name: shortName(victim.customer_name), cents: victim.price_cents, cancelled: victim.status !== 'bestaetigt' },
    rescue: { cancelledAt: s.cancelledAt, rescuedAt: s.rescuedAt, simulated: s.simulated, seconds: s.cancelledAt && s.rescuedAt ? Math.max(1, Math.round((s.rescuedAt - s.cancelledAt) / 1000)) : null },
    offers: offers.slice(0, 3).map((o) => ({ name: shortName(o.name), start: o.start, status: o.status })),
    calc,
    net: { ...around(client), combo: main ? comboExample(client, main) : null },
    offer: { items: items.map(({ text, quota, ...i }) => ({ ...i, text })), ...totals, cover: value && totals.monthly ? Math.ceil(totals.monthly / value) : null, value },
    public: base ? { kind: base.kind, host: new URL(base.url).host } : null,
    links: base ? { buchen: `${base.url}/b/${client.slug}`, zusage: open && s.scene === scene('retter') ? `${base.url}/retten/${open.token}` : null, angebot: s.quote && !s.signed ? `${base.url}/angebot/${s.quote}` : null, app: s.signed?.start ? `${base.url}/app/start/${s.signed.start}` : null } : {},
    signed: s.signed && { username: s.signed.username, password: s.signed.password, invoiceId: s.signed.invoiceId },
  };
}

// ---------------------------------------------------------------------------
// Abschluss
// ---------------------------------------------------------------------------
function quoteFor(client) {
  const items = quoteLines(showItems(client));
  if (!items.length) throw new BookingError('Bitte mindestens eine Leistung auswählen.');
  // Ein offenes Angebot aus derselben Vorfuehrung wird aktualisiert, statt ein zweites anzulegen
  const open = get("SELECT * FROM quotes WHERE client_id = ? AND status IN ('entwurf','gesendet') ORDER BY id DESC LIMIT 1", client.id);
  const intro = 'vielen Dank für das nette Gespräch. Wie besprochen erhalten Sie unser Angebot. Monatliche Leistungen sind monatlich kündbar.';
  if (!open) return createQuote({ clientId: client.id, leadId: client.lead_id, title: `Angebot für ${client.name}`, intro, items });
  run('UPDATE quotes SET items_json = ?, valid_until = ? WHERE id = ?', JSON.stringify(items), addDays(today(), 30), open.id);
  return open.id;
}

/** Unterschrift auf der Buehne: Vorfuehrung wird zum Kunden, Zugang zur App entsteht. */
export function signShow(client, input) {
  if (!isDemo(client.id)) throw new BookingError('Diese Vorführung ist bereits abgeschlossen.');
  const { clientId, invoiceId } = signQuote(quoteFor(client), input);
  const fresh = get('SELECT * FROM clients WHERE id = ?', clientId);
  const login = createLogin(fresh);
  const s = session(clientId);
  s.signed = { ...login, start: createAppStart(clientId), invoiceId };
  s.scene = scene('start');
  s.step = 0;
  publish('neukunde', { clientId, name: fresh.name, category: fresh.category, city: fresh.city, color: fresh.brand_color, cents: fresh.monthly_price_cents });
  changed(clientId);
  return { clientId, invoiceId, ...login };
}

/** "Spaeter entscheiden": Angebot liegt bereit, Lead bleibt warm, Erinnerung in drei Tagen. */
export function postponeShow(client) {
  const id = quoteFor(client);
  const token = quoteToken(id);
  run("UPDATE quotes SET status = 'gesendet' WHERE id = ? AND status = 'entwurf'", id);
  if (client.lead_id) {
    run("UPDATE leads SET status = CASE WHEN status IN ('neu','analysiert','kontaktiert') THEN 'interessiert' ELSE status END, next_action_at = ?, updated_at = datetime('now') WHERE id = ?", addDays(today(client.timezone), 3), client.lead_id);
  }
  logEvent('vorfuehrung', `Vorführung bei ${client.name}: Entscheidung später`, { leadId: client.lead_id });
  return { quoteId: id, token };
}

// ---------------------------------------------------------------------------
// Stichworte fuer Fernbedienung und Regiefenster
// ---------------------------------------------------------------------------
export function notesFor(state) {
  const { shop, day, calc, victim, rescue, offer, main } = state;
  const who = victim?.name || '';
  const list = {
    stadt: [
      [t`„Das ist ${shop.city || 'die Stadt'} bei Nacht. Jedes Haus hier steht wirklich da.“`, t('Kurz wirken lassen. Dein Gegenüber steht direkt vor dem Bildschirm, du daneben.')],
      [t`„Und das sind Sie. In fünf Minuten zeige ich Ihnen, wie sich Ihr Kalender von selbst füllt.“`, t('Name und Adresse stimmen? Sonst vorher unter „Anpassen“ ändern.')],
    ],
    luecken: [
      [t('„Wie oft sagt bei Ihnen in einer normalen Woche jemand ab, und der Platz bleibt leer?“'), t('Die Zahlen nennt dein Gegenüber, nicht du. Du stellst sie hier ein.')],
      [calc.monat ? t`„Mit Ihren eigenen Zahlen sind das ${money(calc.monat * 100).replace(',00', '')} im Monat.“` : t('„Das rechnen wir gerade mit Ihren eigenen Zahlen aus.“'), t('Die Zahl stehen lassen und nichts dazu sagen. Erst nach ein paar Sekunden weiter.')],
    ],
    buchen: [
      [t('„Nehmen Sie bitte Ihr Handy und scannen Sie den Code. Sie buchen jetzt bei sich selbst.“'), state.public ? t('Klappt das Scannen nicht, buchst du auf dem Handy am Bildschirm.') : t('Handys erreichen diesen Computer gerade nicht. Nutze das Handy am Bildschirm oder schalte vorher den Online-Zugang ein.')],
      [t('„Der Termin steht schon im Kalender. Ganz ohne Anruf, auch am Sonntagabend.“'), t('Kurz auf die Bestätigung am Handy zeigen lassen.')],
      [t('„Und wer lieber Türkisch oder Kroatisch spricht, bucht genauso leicht. Bei Ihnen kommt es auf Deutsch an.“'), t('Auf eine Sprache tippen, dann bleibt sie stehen. Übliche Leistungen werden übersetzt, eigene Namen bleiben, wie sie eingetragen sind.')],
    ],
    retter: [
      [t`„Ein normaler ${day.weekday}. ${who} hat um ${victim?.start || ''} Uhr einen Termin. Was machen Sie heute, wenn jemand absagt?“`, t('Antwort abwarten. Meistens lautet sie: nichts, oder herumtelefonieren.')],
      [t`„${who} sagt gerade ab. Das System schreibt schon die Warteliste an.“`, state.public ? t('Dein Gegenüber kann den Code scannen und selbst zusagen. „Weiter“ löst sonst eine Zusage aus, sie wird als simuliert gekennzeichnet.') : t('„Weiter“ löst eine Zusage aus. Sie wird auf dem Bildschirm als simuliert gekennzeichnet.')],
      [rescue.seconds > 1 ? t`„Nach ${rescue.seconds} Sekunden ist der Platz wieder vergeben. Niemand musste telefonieren.“` : t('„Der Platz ist wieder vergeben. Niemand musste telefonieren.“'), main?.cents ? t`Der Termin ist ${money(main.cents)} wert. Zurück zu den eigenen Zahlen aus Szene 2.` : t('Zurück zu den eigenen Zahlen aus Szene 2.')],
    ],
    netz: [
      [t('„Die Betriebe rundherum haben dasselbe Problem. Gemeinsam schicken sie sich Kundschaft, ohne Provision.“'), state.net.mode === 'netz' ? t('Diese Betriebe machen schon mit.') : t('Ehrlich bleiben: Die Lichter sind passende Betriebe in Gehweite, noch keine Partner. Das Netzwerk wächst mit jedem, der mitmacht.')],
      [t('„Zwei Termine, ein Weg. Wer wartet, sieht Ihren freien Platz.“'), t('Fragen, mit welchem Nachbarbetrieb das gut passen würde. Das ist oft der nächste Besuch.')],
    ],
    angebot: [
      [offer.cover ? t`„Ab ${offer.cover} geretteten Terminen im Monat ist der Betrag gedeckt.“` : t('„Das ist alles, was Sie dafür brauchen. Monatlich kündbar.“'), t('Leistungen lassen sich am Bildschirm antippen. Preis nennen, dann schweigen.')],
      [t('„Wenn Sie möchten, sind Sie in einer Minute online.“'), t('Kein Druck. „Später entscheiden“ legt das Angebot bereit und erinnert dich in drei Tagen.')],
    ],
    start: [[t('„Scannen Sie diesen Code, dann sind Sie in Ihrer App angemeldet.“'), t('Öffnungszeiten und Preise gleich gemeinsam durchgehen. Danach den Aufsteller drucken.')]],
  };
  const [say, tip] = list[SCENES[state.scene].key][state.step];
  return { say, tip };
}

export const objections = (state) => [
  [t('„Meine Kundschaft ruft lieber an.“'), t('„Das bleibt auch so. Online buchen die, die nach Ladenschluss sonst gar nicht mehr angerufen hätten.“')],
  [t('„Wir sind ohnehin voll.“'), t('„Dann geht es nur um die Absagen. Der Lücken-Retter füllt, was ausfällt, und sonst nichts.“')],
  [t('„Das ist mir zu teuer.“'), state.offer.cover ? t`„Mit Ihrem Preis ist der Betrag ab ${state.offer.cover} geretteten Terminen im Monat gedeckt. Und Sie können jeden Monat kündigen.“` : t('„Sie können jeden Monat kündigen. Es gibt keine Bindung.“')],
  [t('„Ich nutze schon ein anderes System.“'), t('„Beides geht nebeneinander. Bei uns fällt pro Termin keine Provision an, und Ihre Kundschaft bleibt Ihre.“')],
  [t('„Was ist mit dem Datenschutz?“'), t('„Die Daten gehören Ihnen und werden nicht weitergegeben. Dafür schließen wir einen Vertrag zur Auftragsverarbeitung.“')],
];
