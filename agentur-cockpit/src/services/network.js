// Stadt-Netzwerk: Betriebe, die mitmachen, zeigen ihre freien Zeiten gemeinsam ("Heute frei") – ohne Provision.
// Kombi-Termine: "Auto in die Werkstatt, waehrenddessen zum Friseur nebenan" – alles auf einmal buchen, alles oder nichts.
// Datenschutz: Kein Betrieb erfaehrt, ueber welchen anderen Betrieb jemand kam oder was die Person sonst noch gebucht hat.
import { config } from '../config.js';
import { REAL_CLIENTS, all, get, run, tx } from '../db.js';
import { randomToken } from '../lib/auth.js';
import { diffDays, fromMinutes, isDateString, isTimeString, nowInTz, toMinutes, weekdayKey } from '../lib/dates.js';
import { t } from '../lib/i18n.js';
import { onLive } from '../lib/live.js';
import { getSettings } from '../settings.js';
import { serviceState } from './billing.js';
import { BookingError, afterBooking, bookingsOnDate, insertBooking } from './bookings.js';
import { clientMeta, setClientMeta } from './catalog.js';
import { clientServices } from './clients.js';
import { CATEGORIES, geocode } from './leadfinder.js';
import { blitzOffers, retterConfig } from './retter.js';
import { availableSlots, closedDateSet, parseHoursJson, parseIntervals } from './slots.js';

export const heuteEnabled = () => getSettings().heute_enabled === '1';
export const netName = (s = getSettings()) => s.agency_name;

/** Laufende Betriebe, die dem Netzwerk zugestimmt haben. */
export function netClients({ demo = false } = {}) {
  const flag = (key) => new Set(all("SELECT client_id FROM client_meta WHERE key = ? AND value = '1'", key).map((r) => r.client_id));
  const joined = flag('netz');
  const demos = flag('demo');
  return all('SELECT * FROM clients ORDER BY id').filter((c) => (demos.has(c.id) ? demo : joined.has(c.id)) && serviceState(c).running);
}

export const inNetwork = (client, meta = clientMeta(client.id)) => meta.netz === '1' && meta.demo !== '1';

// ---------------------------------------------------------------------------
// Entfernungen
// ---------------------------------------------------------------------------
export function distanceMeters(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}

const hasPlace = (c) => Number.isFinite(c.lat) && Number.isFinite(c.lon);

/** Gehminuten: Luftlinie x 1,3 (Umwege) bei 80 m pro Minute. null = Lage unbekannt. */
export function walkMinutes(a, b) {
  if (!hasPlace(a) || !hasPlace(b)) return null;
  return Math.max(1, Math.ceil((distanceMeters(a, b) * 1.3) / 80));
}

/** Fehlende Koordinaten ergaenzen: vom Lead uebernehmen oder die Adresse einmal nachschlagen (hoechstens eine je Aufruf). */
export async function locateClients() {
  for (const c of all('SELECT * FROM clients WHERE lat IS NULL OR lon IS NULL ORDER BY id')) {
    const lead = c.lead_id ? get('SELECT lat, lon, street, city FROM leads WHERE id = ?', c.lead_id) : null;
    if (lead && hasPlace(lead) && (lead.street || '') === (c.street || '') && (lead.city || '') === (c.city || '')) {
      run('UPDATE clients SET lat = ?, lon = ? WHERE id = ?', lead.lat, lead.lon, c.id);
      continue;
    }
    const place = [c.street, [c.postcode, c.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    if (!c.city || clientMeta(c.id).geo_gesucht === place) continue; // schon versucht – erst bei neuer Adresse wieder
    setClientMeta(c.id, { geo_gesucht: place });
    try {
      const hit = await geocode(place);
      run('UPDATE clients SET lat = ?, lon = ? WHERE id = ?', hit.lat, hit.lon, c.id);
    } catch {
      // Adresse nicht gefunden: der Betrieb laeuft trotzdem, nur ohne Karte und Gehzeiten
    }
    return c.id;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Heute frei
// ---------------------------------------------------------------------------
const icon = (category) => CATEGORY_ICONS[category] || '📍';
export const CATEGORY_ICONS = {
  friseur: '✂️', kosmetik: '💆', nagelstudio: '💅', massage: '🙌', tattoo: '🖋️', physio: '🦵', hundesalon: '🐩', werkstatt: '🔧', fahrschule: '🚦',
  fitness: '🏋️', fotograf: '📷', tierarzt: '🐾', restaurant: '🍽️', elektriker: '⚡', installateur: '🚿', reinigung: '🧽', handwerk: '🪚', autohaus: '🚗',
};

let cache = new Map();
onLive(() => (cache = new Map())); // jede Buchung oder Absage: sofort neu rechnen

const shopCard = (c) => ({
  slug: c.slug,
  name: c.name,
  category: c.category || '',
  label: CATEGORIES[c.category]?.label || '',
  icon: icon(c.category),
  city: c.city || '',
  street: c.street || '',
  color: /^#[0-9a-f]{6}$/i.test(c.brand_color || '') ? c.brand_color : '#8b5cf6',
  lat: c.lat,
  lon: c.lon,
});

/** Alle Betriebe mit freien Zeiten an einem Tag. Blitz-Termine zuerst, dann was am fruehesten frei ist. */
export const dayFeed = (date, options) => dayState(date, options).shops;

/** Betriebe, die an dem Tag offen haben, aber nichts mehr frei: "vollgebucht" – mit Warteliste, wenn der Betrieb eine fuehrt. */
export const dayFull = (date, options) => dayState(date, options).full;

function dayState(date, { demo = false } = {}) {
  const key = `${date}|${demo}`;
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  const shops = [];
  const full = [];
  for (const client of netClients({ demo })) {
    const now = nowInTz(client.timezone);
    const taken = bookingsOnDate(client.id, date);
    const all = clientServices(client.id, { onlyActive: true }).map((s) => ({ id: s.id, name: s.name, duration: s.duration_min, price: s.price_cents, dropOff: isDropOff(client, s), slots: availableSlots(client, s, date, taken, now) }));
    const services = all.filter((s) => s.slots.length);
    const blitz = blitzOffers(client, { now }).filter((b) => b.date === date);
    if (services.length || blitz.length) {
      const first = [...services.map((s) => s.slots[0]), ...blitz.map((b) => b.start)].sort()[0];
      shops.push({ ...shopCard(client), first, services, blitz });
    } else if (all.length && stillOpen(client, date, now)) {
      full.push({ ...shopCard(client), waitlist: retterConfig(client).on, services: all.map(({ id, name, duration, price }) => ({ id, name, duration, price })) });
    }
  }
  shops.sort((a, b) => Boolean(b.blitz.length) - Boolean(a.blitz.length) || a.first.localeCompare(b.first) || a.name.localeCompare(b.name));
  const value = { shops, full };
  cache.set(key, { until: Date.now() + 15_000, value });
  return value;
}

/** Geschlossen ist nicht ausgebucht: nur wer (noch) offen hat, gilt als voll. */
function stillOpen(client, date, now) {
  if (closedDateSet(client).has(date) || diffDays(date, now.date) > (client.max_days_ahead ?? 30)) return false;
  const last = parseIntervals(parseHoursJson(client.opening_hours_json)[weekdayKey(date)]).at(-1)?.[1] || 0;
  return last > (date === now.date ? now.minutes + 30 : 0);
}

export function netShop(slug, { demo = false } = {}) {
  return netClients({ demo }).find((c) => c.slug === String(slug)) || null;
}

// ---------------------------------------------------------------------------
// Kombi-Termine
// ---------------------------------------------------------------------------
// Hier gibt man etwas ab und hat waehrenddessen frei
const DROP_OFF = {
  werkstatt: () => true,
  hundesalon: (s) => s.duration_min >= 45,
  autohaus: (s) => /werkstatt|service|reifen|inspektion|öl|pickerl|57a|hu-/i.test(s.name),
};
export const isDropOff = (client, service) => Boolean(DROP_OFF[client.category]?.(service));

/** Branchen, die sich gut verbinden lassen (nichts Medizinisches). */
const PARTNERS = new Set(['friseur', 'kosmetik', 'nagelstudio', 'massage', 'restaurant', 'fotograf']);
/** Welche Branchen passen zu dieser? Wer etwas abgibt, sucht etwas fuer die Wartezeit – und umgekehrt. */
export const comboPartners = (category) => new Set([...PARTNERS, ...(PARTNERS.has(category) ? Object.keys(DROP_OFF) : [])]);
const HANDOVER_MIN = 5; // abgeben, bezahlen, Jacke anziehen
const MAX_WALK_MIN = 20;
const AFTER_WINDOW_MIN = 120;

/** Nach einer Buchung: was ist in der Naehe waehrenddessen oder direkt danach frei? Nie die Konkurrenz (gleiche Branche). */
export function comboSuggestions(client, booking, { limit = 3 } = {}) {
  if (!heuteEnabled() || !inNetwork(client) || !hasPlace(client)) return [];
  const service = booking.service_id ? get('SELECT * FROM services WHERE id = ?', booking.service_id) : null;
  const during = Boolean(service && isDropOff(client, service));
  const start = toMinutes(booking.start);
  const end = toMinutes(booking.end);
  const out = [];
  for (const partner of netClients()) {
    if (partner.id === client.id || partner.category === client.category || !PARTNERS.has(partner.category)) continue;
    const walk = walkMinutes(client, partner);
    if (walk === null || walk > MAX_WALK_MIN) continue;
    const now = nowInTz(partner.timezone);
    const taken = bookingsOnDate(partner.id, booking.date);
    const from = during ? start + HANDOVER_MIN + walk : end + walk;
    let best = null;
    for (const s of clientServices(partner.id, { onlyActive: true })) {
      const latest = during ? end - walk - s.duration_min : end + AFTER_WINDOW_MIN;
      const slot = availableSlots(partner, s, booking.date, taken, now).find((x) => toMinutes(x) >= from && toMinutes(x) <= latest);
      if (slot && (!best || slot < best.slot || (slot === best.slot && (s.price_cents ?? 0) > (best.service.price_cents ?? 0)))) best = { service: s, slot };
    }
    if (!best) continue;
    out.push({
      kind: during ? 'waehrend' : 'danach',
      slug: partner.slug,
      shop: partner.name,
      icon: icon(partner.category),
      service: best.service.name,
      serviceId: best.service.id,
      duration: best.service.duration_min,
      price: best.service.price_cents,
      date: booking.date,
      start: best.slot,
      walk,
    });
  }
  return out.sort((a, b) => a.start.localeCompare(b.start) || a.walk - b.walk).slice(0, limit);
}

/** Vorschlaege mit Link auf "Heute frei" – fuer die Buchungsbestaetigung im Assistenten und auf der Stadtseite. */
export const comboLinks = (client, booking) =>
  comboSuggestions(client, booking).map((c) => ({ ...c, url: `${config.baseUrl}/heute?${new URLSearchParams({ tag: c.date, shop: c.slug, service: c.serviceId, start: c.start })}` }));

/**
 * Mehrere Erledigungen an einem Tag so legen, dass moeglichst wenig Zeit verloren geht.
 * picks: [{ slug, service_id }] (2 bis 4). Rueckgabe: bis zu drei Plaene (frueh, mittags, spaet verteilt).
 */
export function planCombo(date, picks, { demo = false, limit = 3 } = {}) {
  if (!isDateString(date) || !Array.isArray(picks) || picks.length < 2 || picks.length > 4) throw new BookingError('Bitte zwei bis vier Termine auswählen.');
  const items = picks.map((p) => {
    const client = netShop(p.slug, { demo });
    const service = client && get('SELECT * FROM services WHERE id = ? AND client_id = ? AND active = 1', Number(p.service_id), client.id);
    if (!service) throw new BookingError('Eine der Leistungen ist gerade nicht buchbar.');
    const slots = availableSlots(client, service, date, bookingsOnDate(client.id, date), nowInTz(client.timezone)).map(toMinutes);
    return { client, service, slots, dropOff: isDropOff(client, service) };
  });
  const walk = items.map((a) => items.map((b) => (a.client.id === b.client.id ? 0 : walkMinutes(a.client, b.client) ?? 10)));
  const plans = [];
  const seen = new Set();

  // Reihenfolgen durchprobieren; innerhalb einer Reihenfolge jeweils den fruehesten passenden Beginn nehmen
  const orders = permute(items.map((_, i) => i));
  for (const order of orders) {
    for (const first of items[order[0]].slots) {
      const starts = [];
      starts[order[0]] = first;
      let ok = true;
      for (let k = 1; k < order.length && ok; k++) {
        const prev = items[order[k - 1]];
        const free = starts[order[k - 1]] + (prev.dropOff ? HANDOVER_MIN : prev.service.duration_min) + walk[order[k - 1]][order[k]];
        const slot = items[order[k]].slots.find((s) => s >= free);
        if (slot === undefined) ok = false;
        else starts[order[k]] = slot;
      }
      if (!ok) continue;
      const lastIdx = order.at(-1);
      let end = starts[lastIdx] + items[lastIdx].service.duration_min;
      // Abgegebenes am Schluss wieder abholen
      for (const i of order) {
        if (!items[i].dropOff || i === lastIdx) continue;
        end = Math.max(end + walk[lastIdx][i], starts[i] + items[i].service.duration_min);
      }
      const key = starts.join('-');
      if (seen.has(key)) continue;
      seen.add(key);
      plans.push({ order, starts, begin: first, end, span: end - first });
    }
  }
  if (!plans.length) return [];
  // Beste Plaene waehlen, aber ueber den Tag verteilt (mindestens 90 Minuten Abstand)
  plans.sort((a, b) => a.span - b.span || a.begin - b.begin);
  const chosen = [];
  for (const p of plans) {
    if (chosen.every((c) => Math.abs(c.begin - p.begin) >= 90)) chosen.push(p);
    if (chosen.length >= limit) break;
  }
  return chosen
    .sort((a, b) => a.begin - b.begin)
    .map((p) => ({
      start: fromMinutes(p.begin),
      end: fromMinutes(Math.min(1439, p.end)),
      minutes: p.span,
      saved: items.reduce((sum, x) => sum + x.service.duration_min, 0) - p.span, // > 0: Zeit gewonnen, weil sich Termine ueberlappen
      total: items.every((x) => x.service.price_cents !== null) ? items.reduce((sum, x) => sum + x.service.price_cents, 0) : null,
      steps: p.order.map((i, k) => ({
        slug: items[i].client.slug,
        shop: items[i].client.name,
        icon: icon(items[i].client.category),
        service: items[i].service.name,
        service_id: items[i].service.id,
        price: items[i].service.price_cents,
        start: fromMinutes(p.starts[i]),
        end: fromMinutes(Math.min(1439, p.starts[i] + items[i].service.duration_min)),
        dropOff: items[i].dropOff,
        walk: k ? walk[p.order[k - 1]][i] : 0,
      })),
    }));
}

function permute(list) {
  if (list.length < 2) return [list];
  return list.flatMap((x, i) => permute([...list.slice(0, i), ...list.slice(i + 1)]).map((rest) => [x, ...rest]));
}

/** Alle Termine auf einmal buchen – klappt einer nicht, wird keiner gebucht. */
export function bookCombo({ date, items, ...customer }, { demo = false } = {}) {
  if (!Array.isArray(items) || items.length < 2 || items.length > 4) throw new BookingError('Bitte zwei bis vier Termine auswählen.');
  const combo = randomToken(9);
  const done = tx(() =>
    items.map((i) => {
      const client = netShop(i?.slug, { demo });
      if (!client || !isTimeString(i.start)) throw new BookingError('Eine der Leistungen ist gerade nicht buchbar.');
      try {
        return { client, booking: insertBooking(client, { ...customer, service_id: i.service_id, date, start: i.start }, { source: 'kombi', combo }) };
      } catch (err) {
        if (err instanceof BookingError && err.taken) throw new BookingError(t`Bei ${client.name} ist ${i.start} Uhr gerade vergeben worden. Es wurde nichts gebucht – bitte neu planen.`);
        throw err;
      }
    }),
  );
  for (const { client, booking } of done) afterBooking(client, booking);
  return done;
}

/** Wie viele Termine kamen ueber das Netzwerk? (nur Anzahl – ohne Hinweis auf andere Betriebe) */
export function networkStats(clientId = null, month = null) {
  const where = ["status = 'bestaetigt'", "source IN ('heute','kombi')"];
  const params = [];
  if (clientId) {
    where.push('client_id = ?');
    params.push(clientId);
  } else where.push(`client_id IN ${REAL_CLIENTS}`);
  if (month) {
    where.push('substr(date, 1, 7) = ?');
    params.push(month);
  }
  return get(`SELECT COUNT(*) AS count, COALESCE(SUM(price_cents), 0) AS cents FROM bookings WHERE ${where.join(' AND ')}`, ...params);
}
