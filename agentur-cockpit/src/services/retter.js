// Luecken-Retter: Sagt jemand ab, sucht das System von selbst Ersatz.
//  1. Warteliste anschreiben – zuerst die ersten drei, nach 15 Minuten alle anderen (wer zuerst zusagt, bekommt den Platz)
//  2. Meldet sich niemand, wird der Platz als "Blitz-Termin" oeffentlich angeboten – auf Wunsch mit einem kleinen Vorteil
//  3. Hatte die Person schon einen spaeteren Termin, gibt sie ihn beim Zusagen frei – und die Suche beginnt dort neu (Domino)
// Gezaehlt wird nur, was wirklich gebucht wurde.
import { config } from '../config.js';
import { REAL_CLIENTS, all, get, insertRow, logEvent, run } from '../db.js';
import { randomToken } from '../lib/auth.js';
import { addDays, diffDays, formatDateDE, fromMinutes, isDateString, isTimeString, nowInTz, toMinutes, weekdayKey } from '../lib/dates.js';
import { money } from '../lib/html.js';
import { inGerman, labels, lang, t, withLang } from '../lib/i18n.js';
import { publish } from '../lib/live.js';
import { logExecution } from './automations.js';
import { serviceState } from './billing.js';
import { BookingError, bookingHooks, bookingsOnDate, cancelBooking, createBooking, letter, liveClient, signature } from './bookings.js';
import { clientMeta, setClientMeta } from './catalog.js';
import { clientServices } from './clients.js';
import { mailConfigured, sendMail } from './notify.js';
import { availableSlots, closedDateSet, parseHoursJson, parseIntervals } from './slots.js';

export const DAYTIMES = labels({
  egal: 'egal, wann',
  vormittag: 'vormittags (bis 12 Uhr)',
  nachmittag: 'nachmittags (12 bis 17 Uhr)',
  abend: 'abends (ab 17 Uhr)',
});
const DAYTIME_RANGE = { vormittag: [0, 720], nachmittag: [720, 1020], abend: [1020, 1440] };

const WAVE_SIZE = 3;
export const WAVE_MINUTES = 15;
/** Ist es so knapp, werden alle gleichzeitig angeschrieben und der Platz sofort oeffentlich angeboten. */
const RUSH_MINUTES = 180;
const MAX_PER_PERSON = 3;
const PUBLIC_WAVE = 3;

export const RESCUE_SOURCES = ['retter', 'blitz'];
const RESCUED = "source IN ('retter','blitz')";

/** Einstellungen des Betriebs. Ohne Angabe: eingeschaltet, kein Nachlass, Vorlauf wie bei normalen Buchungen (hoechstens 2 Std.). */
export function retterConfig(client, meta = clientMeta(client.id)) {
  const number = (key, fallback, min, max) => {
    const n = Number.parseInt(meta[key], 10);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };
  return {
    on: meta.retter !== '0',
    percent: number('blitz_prozent', 0, 0, 50),
    extra: String(meta.blitz_extra || '').slice(0, 80),
    lead: number('blitz_vorlauf', Math.min(120, (client.min_notice_hours ?? 2) * 60), 10, 1440),
    auto: meta.blitz_auto === '1',
  };
}

export const RETTER_FIELDS = ['retter', 'blitz_prozent', 'blitz_extra', 'blitz_vorlauf', 'blitz_auto'];

export function saveRetterConfig(client, input) {
  setClientMeta(client.id, {
    retter: input.retter ? '1' : '0',
    blitz_prozent: Math.min(50, Math.max(0, Number.parseInt(input.blitz_prozent, 10) || 0)),
    blitz_extra: String(input.blitz_extra || '').trim().slice(0, 80),
    blitz_vorlauf: Math.min(1440, Math.max(10, Number.parseInt(input.blitz_vorlauf, 10) || 60)),
    blitz_auto: input.blitz_auto ? '1' : '0',
  });
  // Ausgeschaltet heisst ausgeschaltet: laufende Suchen beenden
  if (!input.retter) for (const g of openGaps(client.id)) closeGap(g, 'verfallen');
}

/** Preis mit Vorteil, auf volle 10 Cent gerundet. */
export function blitzPrice(cents, percent) {
  if (cents === null || cents === undefined || !percent) return cents ?? null;
  return Math.round((cents * (100 - percent)) / 1000) * 10;
}

const minutesUntil = (date, start, now) => diffDays(date, now.date) * 1440 + toMinutes(start) - now.minutes;
const inDaytime = (start, daytime) => {
  const range = DAYTIME_RANGE[daytime];
  return !range || (toMinutes(start) >= range[0] && toMinutes(start) < range[1]);
};
const clientById = (id) => get('SELECT * FROM clients WHERE id = ?', id);
const openGaps = (clientId) => all("SELECT * FROM gaps WHERE client_id = ? AND status = 'offen' ORDER BY date, start, id", clientId);
const gapEndLabel = (gap) => (gap.end === '23:59' ? '24:00' : gap.end);

/** Freie Startzeiten einer Leistung, die in die Luecke fallen – die beste (moeglichst gleicher Beginn) zuerst. */
function startsIn(client, service, gap, cfg, now, taken = bookingsOnDate(client.id, gap.date)) {
  const from = toMinutes(gap.start);
  const to = toMinutes(gap.end);
  const rules = { ...client, min_notice_hours: cfg.lead / 60 };
  return availableSlots(rules, service, gap.date, taken, now)
    .filter((s) => toMinutes(s) < to && toMinutes(s) + service.duration_min > from)
    .sort((a, b) => Math.abs(toMinutes(a) - from) - Math.abs(toMinutes(b) - from));
}

/** Leistungen mit Startzeiten, die noch in die Luecke passen. */
function fitting(client, gap, cfg, now) {
  const taken = bookingsOnDate(client.id, gap.date);
  return clientServices(client.id, { onlyActive: true })
    .map((service) => ({ service, starts: startsIn(client, service, gap, cfg, now, taken) }))
    .filter((x) => x.starts.length);
}

function closeGap(gap, status, bookingId = null) {
  run("UPDATE gaps SET status = ?, booking_id = COALESCE(?, booking_id), next_wave_at = NULL, closed_at = datetime('now') WHERE id = ?", status, bookingId, gap.id);
  run("UPDATE offers SET status = ? WHERE gap_id = ? AND status = 'offen'", status === 'verfallen' ? 'verfallen' : 'vergeben', gap.id);
}

// ---------------------------------------------------------------------------
// Luecke entsteht
// ---------------------------------------------------------------------------
function openGap(client, { kind, service = null, date, start, end, value = null }) {
  const id = insertRow('gaps', {
    client_id: client.id,
    kind,
    service_id: service?.id ?? null,
    service_name: service?.name || '',
    date,
    start,
    end,
    value_cents: value,
  });
  return get('SELECT * FROM gaps WHERE id = ?', id);
}

/** Nach einer Absage: Ersatz suchen, wenn noch genug Zeit ist und der Betrieb das moechte. */
function onCancelled(client, booking, { refill }) {
  if (!refill || !serviceState(client).running) return;
  const cfg = retterConfig(client);
  if (!cfg.on) return;
  const now = nowInTz(client.timezone);
  if (minutesUntil(booking.date, booking.start, now) < cfg.lead) return;
  const service = booking.service_id ? get('SELECT * FROM services WHERE id = ?', booking.service_id) : null;
  const gap = openGap(client, {
    kind: 'absage',
    service: service || { id: null, name: booking.service_name },
    date: booking.date,
    start: booking.start,
    end: booking.end,
    value: booking.price_cents ?? service?.price_cents ?? null,
  });
  if (!fitting(client, gap, cfg, now).length) return void run('DELETE FROM gaps WHERE id = ?', gap.id); // Tag geschlossen o. Ae.
  logEvent('retter', `${client.name}: Lücke am ${formatDateDE(gap.date)} ${gap.start} – Suche nach Ersatz gestartet`, { clientId: client.id });
  publish('luecke', { ...liveClient(client), service: gap.service_name, date: gap.date, start: gap.start, end: gap.end, cents: gap.value_cents });
  runWave(gap.id).catch((err) => console.error('[retter]', err));
}

/** Nach jeder Buchung: passt in die Luecke noch etwas? Sonst ist sie zu. */
function onCreated(client, booking) {
  const gaps = all(
    "SELECT * FROM gaps WHERE client_id = ? AND status = 'offen' AND date = ? AND start < ? AND end > ?",
    client.id, booking.date, booking.end, booking.start,
  );
  if (!gaps.length) return;
  const cfg = retterConfig(client);
  const now = nowInTz(client.timezone);
  const shortest = Math.min(...clientServices(client.id, { onlyActive: true }).map((s) => s.duration_min), Infinity);
  for (const gap of gaps) {
    const saved = all(`SELECT id, start, end FROM bookings WHERE gap_id = ? AND status = 'bestaetigt' AND ${RESCUED}`, gap.id);
    const minutes = saved.reduce((sum, b) => sum + toMinutes(b.end) - toMinutes(b.start), 0);
    const covered = gap.kind === 'absage' && saved.length > 0 && toMinutes(gap.end) - toMinutes(gap.start) - minutes < shortest;
    if (covered || !fitting(client, gap, cfg, now).length) closeGap(gap, saved.length ? 'gerettet' : 'gefuellt', saved.at(-1)?.id ?? null);
  }
}

bookingHooks.cancelled.add(onCancelled);
bookingHooks.created.add(onCreated);

// ---------------------------------------------------------------------------
// Warteliste
// ---------------------------------------------------------------------------
const cleanPhone = (p) => String(p || '').replace(/[^\d+()/\s-]/g, '').trim().slice(0, 40);
const phoneKey = (p) => String(p || '').replace(/\D/g, '').replace(/^0+/, '').slice(-9);

/** Auf die Warteliste setzen. Wirft BookingError mit verstaendlichem Text. */
export function joinWaitlist(client, input) {
  const cfg = retterConfig(client);
  if (!cfg.on) throw new BookingError('Dieser Betrieb führt keine Warteliste.');
  if (!serviceState(client).running) throw new BookingError('Online-Buchung ist derzeit nicht verfügbar.');
  const service = get('SELECT * FROM services WHERE id = ? AND client_id = ? AND active = 1', Number(input.service_id), client.id);
  if (!service) throw new BookingError('Bitte eine Leistung wählen.');
  const name = String(input.customer_name || '').trim().slice(0, 100);
  const phone = cleanPhone(input.customer_phone);
  const email = String(input.customer_email || '').trim().slice(0, 150);
  if (name.length < 2) throw new BookingError('Bitte Ihren Namen angeben.');
  if (phone.replace(/\D/g, '').length < 6) throw new BookingError('Bitte eine gültige Telefonnummer angeben.');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BookingError('Die E-Mail-Adresse ist ungültig.');
  const now = nowInTz(client.timezone);
  const last = addDays(now.date, Math.min(90, client.max_days_ahead ?? 30));
  let from = isDateString(input.date_from) ? input.date_from : now.date;
  let to = isDateString(input.date_to) ? input.date_to : addDays(now.date, 14);
  if (from < now.date) from = now.date;
  if (to > last) to = last;
  if (to < from) throw new BookingError('Bitte einen Zeitraum in der Zukunft wählen.');
  const daytime = DAYTIMES[input.daytime] ? input.daytime : 'egal';

  const mine = all("SELECT * FROM waitlist WHERE client_id = ? AND status = 'wartet' AND anonymized = 0", client.id)
    .filter((w) => phoneKey(w.phone) === phoneKey(phone) || (email && w.email?.toLowerCase() === email.toLowerCase()));
  const same = mine.find((w) => w.service_id === service.id);
  if (!same && mine.length >= MAX_PER_PERSON) throw new BookingError('Sie stehen hier bereits für mehrere Leistungen auf der Warteliste.');
  let id = same?.id;
  if (same) {
    // Schon eingetragen: Zeitraum aktualisieren, Reihenfolge behalten
    run('UPDATE waitlist SET date_from = ?, date_to = ?, daytime = ?, name = ?, phone = ?, email = COALESCE(?, email), lang = ? WHERE id = ?', from, to, daytime, name, phone, email || null, lang(), id);
  } else {
    id = insertRow('waitlist', {
      client_id: client.id,
      service_id: service.id,
      service_name: service.name,
      name,
      phone,
      email: email || null,
      date_from: from,
      date_to: to,
      daytime,
      token: randomToken(18),
      lang: lang(),
    });
    logEvent('retter', `${client.name}: neuer Eintrag auf der Warteliste (${service.name})`, { clientId: client.id });
    publish('warteliste', { ...liveClient(client), service: service.name });
  }
  const entry = get('SELECT * FROM waitlist WHERE id = ?', id);
  if (entry.email && !same) {
    const text = letter(
      t`Guten Tag ${entry.name},`,
      '',
      t`Sie stehen jetzt auf der Warteliste von ${client.name}:`,
      '',
      t(service.name),
      rangeLabel(entry),
      '',
      t`Wird ein passender Termin frei, bekommen Sie sofort eine Nachricht mit einem Link. Ein Klick genügt, dann gehört der Termin Ihnen.`,
      '',
      t`Wieder austragen: ${waitlistUrl(entry)}`,
      '',
      signature(client),
    );
    sendMail({ to: entry.email, subject: t`Sie stehen auf der Warteliste: ${client.name}`, text, replyTo: client.email || undefined }).catch(() => {});
  }
  // Ist gerade schon etwas Passendes frei? Dann gleich anbieten.
  for (const gap of openGaps(client.id)) offerTo(client, gap, [entry], cfg, now).catch(() => {});
  return entry;
}

export function rangeLabel(w) {
  const [from, to] = [w.date_from, w.date_to].map((d) => formatDateDE(d, { weekday: true }));
  return `${from === to ? t`am ${from}` : t`${from} bis ${to}`}, ${t(DAYTIMES[w.daytime] || DAYTIMES.egal)}`;
}

export const waitlistUrl = (w) => `${config.baseUrl}/warteliste/${w.token}`;
export const offerUrl = (o) => `${config.baseUrl}/retten/${o.token}`;

export const waitlistEntry = (token) => get('SELECT * FROM waitlist WHERE token = ? AND anonymized = 0', String(token));

export function leaveWaitlist(entry) {
  run("UPDATE waitlist SET status = 'ausgetragen' WHERE id = ? AND status = 'wartet'", entry.id);
  run("UPDATE offers SET status = 'verfallen' WHERE waitlist_id = ? AND status = 'offen'", entry.id);
}

export function waitingFor(clientId) {
  return all("SELECT * FROM waitlist WHERE client_id = ? AND status = 'wartet' AND anonymized = 0 ORDER BY created_at, id", clientId);
}

/** Wer von der Warteliste passt in diese Luecke? Reihenfolge: wer zuerst eingetragen war. */
function candidates(client, gap, cfg, now, entries = waitingFor(client.id)) {
  const taken = bookingsOnDate(client.id, gap.date);
  const services = new Map(clientServices(client.id, { onlyActive: true }).map((s) => [s.id, s]));
  const asked = new Set(all('SELECT waitlist_id FROM offers WHERE gap_id = ?', gap.id).map((o) => o.waitlist_id));
  const out = [];
  for (const entry of entries) {
    const service = services.get(entry.service_id);
    if (!service || asked.has(entry.id) || gap.date < entry.date_from || gap.date > entry.date_to) continue;
    const start = startsIn(client, service, gap, cfg, now, taken).find((s) => inDaytime(s, entry.daytime));
    if (start) out.push({ entry, service, start });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Anbieten
// ---------------------------------------------------------------------------
async function offerTo(client, gap, entries, cfg, now) {
  const batch = candidates(client, gap, cfg, now, entries).map(({ entry, service, start }) => {
    const id = insertRow('offers', { gap_id: gap.id, waitlist_id: entry.id, service_id: service.id, start, token: randomToken(18) });
    return { entry, service, offer: get('SELECT * FROM offers WHERE id = ?', id) };
  });
  for (const { entry, service, offer } of batch) {
    if (!entry.email) continue;
    const ok = await sendMail({ to: entry.email, ...offerMail(client, gap, entry, service, offer, cfg), replyTo: client.email || undefined });
    if (ok) run('UPDATE offers SET mailed = 1 WHERE id = ?', offer.id);
  }
  return batch.length;
}

/** Bis wann kann man zusagen? (Beginn minus Vorlauf des Betriebs) */
export function offerDeadline(gap, start, cfg) {
  const m = toMinutes(start) - cfg.lead;
  return m >= 0 ? { date: gap.date, time: fromMinutes(m) } : { date: addDays(gap.date, Math.floor(m / 1440)), time: fromMinutes(((m % 1440) + 1440) % 1440) };
}

/** Nachricht an jemanden von der Warteliste, in dessen Sprache */
const offerMail = (client, gap, entry, service, offer, cfg) => withLang(entry.lang, () => {
  const until = offerDeadline(gap, offer.start, cfg);
  const day = (d) => formatDateDE(d, { weekday: true });
  return {
    subject: t`Termin frei geworden: ${client.name} – ${day(gap.date)}, ${offer.start} Uhr`,
    text: letter(
      t`Guten Tag ${entry.name},`,
      '',
      t`bei ${client.name} ist gerade ein Termin frei geworden – und Sie stehen auf der Warteliste:`,
      '',
      t(service.name),
      t`${day(gap.date)}, ${offer.start} Uhr`,
      '',
      t`Ein Klick genügt, dann gehört der Termin Ihnen:`,
      offerUrl(offer),
      '',
      t`Wer zuerst zusagt, bekommt ihn. Möglich bis ${day(until.date)}, ${until.time} Uhr.`,
      '',
      t`Passt nicht? Dann können Sie diese Nachricht einfach löschen – Sie bleiben auf der Warteliste.`,
      t`Von der Warteliste austragen: ${waitlistUrl(entry)}`,
      '',
      signature(client),
    ),
  };
});

/** Naechste Welle: erst die ersten drei, dann alle, zuletzt oeffentlich. */
export async function runWave(gapId, nowMs = Date.now()) {
  const gap = get('SELECT * FROM gaps WHERE id = ?', gapId);
  if (!gap || gap.status !== 'offen') return null;
  const client = clientById(gap.client_id);
  const cfg = retterConfig(client);
  const now = nowInTz(client.timezone, new Date(nowMs));
  if (!cfg.on || !serviceState(client).running || !fitting(client, gap, cfg, now).length) {
    closeGap(gap, 'verfallen');
    return null;
  }
  const t0 = performance.now();
  const list = candidates(client, gap, cfg, now);
  const rush = minutesUntil(gap.date, gap.start, now) < RUSH_MINUTES + cfg.lead || gap.kind === 'leerlauf';
  const wave = !list.length || rush || gap.wave >= 2 ? PUBLIC_WAVE : gap.wave + 1;
  const batch = wave === 1 ? list.slice(0, WAVE_SIZE) : list;
  run('UPDATE gaps SET wave = ?, next_wave_at = ? WHERE id = ?', wave, wave < PUBLIC_WAVE ? nowMs + WAVE_MINUTES * 60_000 : null, gap.id);
  if (wave === PUBLIC_WAVE) {
    publish('blitz', { ...liveClient(client), service: gap.service_name, date: gap.date, start: gap.start, end: gap.end, cents: gap.value_cents, percent: cfg.percent });
  }
  const asked = await offerTo(client, { ...gap, wave }, batch.map((x) => x.entry), cfg, now);
  logExecution('retter', gap.kind, 'ok', performance.now() - t0, wave === PUBLIC_WAVE ? asked ? `Blitz-Termin online, ${asked} angeschrieben` : 'Blitz-Termin online' : `Welle ${wave}: ${asked} angeschrieben`, client.id);
  return { wave, asked };
}

// ---------------------------------------------------------------------------
// Zusagen (Link aus der Nachricht)
// ---------------------------------------------------------------------------
const sameMail = (a, b) => Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());

/**
 * Angebot samt Zustand: offen | gebucht | vergeben | vorbei.
 * `later`: ein spaeterer Termin derselben Person, den sie dabei freigeben kann. Er wird nur gezeigt, wenn der Link
 * nachweislich an diese Person ging (E-Mail-Adresse bzw. Telefonnummer stimmen ueberein) – sonst koennte man fremde Termine ausspaehen.
 */
export function offerByToken(token) {
  const offer = get('SELECT * FROM offers WHERE token = ?', String(token));
  if (!offer) return null;
  const gap = get('SELECT * FROM gaps WHERE id = ?', offer.gap_id);
  const entry = get('SELECT * FROM waitlist WHERE id = ?', offer.waitlist_id);
  const client = clientById(gap.client_id);
  const service = get('SELECT * FROM services WHERE id = ?', offer.service_id);
  if (!entry || entry.anonymized || !service) return null;
  const cfg = retterConfig(client);
  const now = nowInTz(client.timezone);
  const left = minutesUntil(gap.date, offer.start, now) - cfg.lead;
  let state = 'offen';
  if (offer.status === 'angenommen') state = 'gebucht';
  else if (left < 0) state = 'vorbei';
  else if (offer.status !== 'offen' || gap.status !== 'offen' || !serviceState(client).running || !startsIn(client, service, gap, cfg, now).includes(offer.start)) state = 'vergeben';
  const later = state === 'offen'
    ? all(
        "SELECT * FROM bookings WHERE client_id = ? AND service_id = ? AND status = 'bestaetigt' AND anonymized = 0 AND (date > ? OR (date = ? AND start > ?)) ORDER BY date, start",
        client.id, service.id, gap.date, gap.date, offer.start,
      ).find((b) => (offer.mailed ? sameMail(b.customer_email, entry.email) : phoneKey(b.customer_phone) === phoneKey(entry.phone) && phoneKey(entry.phone).length >= 6))
    : null;
  return { offer, gap, entry, client, service, cfg, state, left, later: later || null, booking: offer.status === 'angenommen' && entry.booking_id ? get('SELECT * FROM bookings WHERE id = ?', entry.booking_id) : null };
}

/** Termin zusagen. Wirft BookingError, wenn jemand schneller war. */
export function claimOffer(token, { releaseLater = false } = {}) {
  const o = offerByToken(token);
  if (!o) throw new BookingError('Dieses Angebot gibt es nicht mehr.');
  if (o.state === 'gebucht') return o.booking;
  if (o.state === 'vorbei') throw new BookingError('Die Zeit zum Zusagen ist leider vorbei.');
  if (o.state !== 'offen') throw new BookingError('Dieser Termin wurde gerade vergeben. Sie bleiben auf der Warteliste.');
  const booking = createBooking(
    o.client,
    { service_id: o.service.id, date: o.gap.date, start: o.offer.start, customer_name: o.entry.name, customer_phone: o.entry.phone, customer_email: o.entry.email || '' },
    { source: 'retter', noticeMin: o.cfg.lead, gapId: o.gap.id },
  );
  run("UPDATE offers SET status = 'angenommen' WHERE id = ?", o.offer.id);
  run("UPDATE offers SET status = 'verfallen' WHERE waitlist_id = ? AND id != ? AND status = 'offen'", o.entry.id, o.offer.id);
  run("UPDATE waitlist SET status = 'gebucht', booking_id = ? WHERE id = ?", booking.id, o.entry.id);
  rescued(o.client, booking);
  if (releaseLater && o.later) {
    cancelBooking(o.later.id, { by: 'kunde', reason: inGerman(() => `Der Termin wurde auf ${formatDateDE(booking.date, { weekday: true })}, ${booking.start} Uhr vorverlegt.`) });
  }
  return booking;
}

function rescued(client, booking) {
  const value = booking.price_cents ? ` (${money(booking.price_cents)})` : '';
  logEvent('retter', `${client.name}: Lücke gerettet – ${booking.service_name} am ${formatDateDE(booking.date)} ${booking.start}${value}`, { clientId: client.id });
  publish('gerettet', { ...liveClient(client), service: booking.service_name, date: booking.date, start: booking.start, end: booking.end, cents: booking.price_cents, source: booking.source });
}

// ---------------------------------------------------------------------------
// Blitz-Termine (oeffentlich)
// ---------------------------------------------------------------------------
/**
 * Offene Blitz-Termine eines Betriebs: je Luecke die passenden Leistungen mit Startzeiten und Preis.
 * Die urspruengliche Leistung steht vorne.
 */
export function blitzOffers(client, { now = nowInTz(client.timezone), limit = 6 } = {}) {
  const gaps = all("SELECT * FROM gaps WHERE client_id = ? AND status = 'offen' AND wave >= ? ORDER BY date, start, id", client.id, PUBLIC_WAVE);
  if (!gaps.length || !serviceState(client).running) return [];
  const cfg = retterConfig(client);
  if (!cfg.on) return [];
  const out = [];
  const seen = new Set();
  for (const gap of gaps) {
    if (out.length >= limit) break;
    const key = `${gap.date} ${gap.start} ${gap.end}`;
    if (seen.has(key)) continue; // zwei gleiche Plaetze: erst einen zeigen
    const services = fitting(client, gap, cfg, now)
      .sort((a, b) => (b.service.id === gap.service_id) - (a.service.id === gap.service_id))
      .map(({ service, starts }) => ({
        id: service.id,
        name: service.name,
        duration: service.duration_min,
        price: service.price_cents,
        blitzPrice: blitzPrice(service.price_cents, cfg.percent),
        starts: starts.slice().sort(),
        best: starts[0],
      }));
    if (!services.length) continue;
    seen.add(key);
    out.push({ gapId: gap.id, date: gap.date, start: gap.start, end: gapEndLabel(gap), percent: cfg.percent, extra: cfg.extra, services });
  }
  return out;
}

/** Text fuer den Betrieb: Was wurde versprochen? */
function blitzNote(service, cfg, price, note) {
  const parts = ['⚡ Blitz-Termin'];
  if (cfg.percent && service.price_cents) parts.push(`Preis ${money(price)} statt ${money(service.price_cents)}`);
  if (cfg.extra) parts.push(`Extra: ${cfg.extra}`);
  return [parts.join(' · '), String(note || '').trim()].filter(Boolean).join('\n');
}

export function bookBlitz(client, input) {
  const gap = get("SELECT * FROM gaps WHERE id = ? AND client_id = ? AND status = 'offen' AND wave >= ?", Number(input.gap_id), client.id, PUBLIC_WAVE);
  const cfg = retterConfig(client);
  const service = get('SELECT * FROM services WHERE id = ? AND client_id = ? AND active = 1', Number(input.service_id), client.id);
  const now = nowInTz(client.timezone);
  if (!gap || !service || !cfg.on || !startsIn(client, service, gap, cfg, now).includes(String(input.start))) {
    throw new BookingError('Dieser Blitz-Termin ist leider schon vergeben. Bitte eine andere Zeit wählen.', { taken: true });
  }
  const price = blitzPrice(service.price_cents, cfg.percent);
  const booking = createBooking(
    client,
    { ...input, service_id: service.id, date: gap.date, start: String(input.start), note: blitzNote(service, cfg, price, input.note) },
    { source: 'blitz', noticeMin: cfg.lead, priceCents: price, gapId: gap.id },
  );
  rescued(client, booking);
  return booking;
}

// ---------------------------------------------------------------------------
// Leerlauf: freie Fenster (ohne Absage) aktiv anbieten
// ---------------------------------------------------------------------------
/** Freie Zeitfenster eines Tages, in die mindestens die kuerzeste Leistung passt. */
export function freeWindows(client, date, now = nowInTz(client.timezone), cfg = retterConfig(client)) {
  const services = clientServices(client.id, { onlyActive: true });
  if (!services.length || closedDateSet(client).has(date) || diffDays(date, now.date) < 0) return [];
  const shortest = Math.min(...services.map((s) => s.duration_min));
  // Was schon als Luecke angeboten wird, zaehlt hier als vergeben – sonst wuerde dieselbe Zeit doppelt angeboten
  const offered = openGaps(client.id).filter((g) => g.date === date);
  const taken = [...bookingsOnDate(client.id, date), ...offered].map((b) => [toMinutes(b.start), toMinutes(b.end)]);
  const earliest = now.minutes + cfg.lead - diffDays(date, now.date) * 1440;
  const step = Math.max(5, client.slot_interval || 15);
  const windows = [];
  for (const [open, close] of parseIntervals(parseHoursJson(client.opening_hours_json)[weekdayKey(date)])) {
    let from = null;
    for (let m = open; m <= close; m += 5) {
      const free = m < close && m >= earliest && taken.filter(([s, e]) => s <= m && e > m).length < Math.max(1, client.capacity || 1);
      if (free && from === null) from = m;
      if (!free && from !== null) {
        // Auf das Buchungsraster aufrunden, damit der angezeigte Beginn auch buchbar ist
        const start = open + Math.ceil((from - open) / step) * step;
        if (m - start >= shortest) windows.push({ start: fromMinutes(start), end: fromMinutes(Math.min(m, 1439)), minutes: m - start });
        from = null;
      }
    }
  }
  return windows;
}

/** Freies Fenster als Blitz-Termin anbieten (vom Betrieb angetippt oder automatisch am Morgen). */
export function offerIdle(client, { date, start, end }, nowMs = Date.now()) {
  if (!isDateString(date) || !isTimeString(start) || !isTimeString(end)) throw new BookingError('Bitte ein freies Zeitfenster wählen.');
  if (!serviceState(client).running) throw new BookingError('Online-Buchung ist derzeit nicht verfügbar.');
  if (!retterConfig(client).on) throw new BookingError('Bitte zuerst den Lücken-Retter einschalten.');
  const existing = openGaps(client.id).find((g) => g.kind === 'leerlauf' && g.date === date && g.start === start && g.end === end);
  if (existing) return existing; // doppelt getippt
  const window = freeWindows(client, date, nowInTz(client.timezone, new Date(nowMs))).find((w) => w.start === start && w.end === end);
  if (!window) throw new BookingError('Dieses Zeitfenster ist nicht mehr frei.');
  const gap = openGap(client, { kind: 'leerlauf', date, start, end });
  runWave(gap.id, nowMs).catch((err) => console.error('[retter]', err));
  return get('SELECT * FROM gaps WHERE id = ?', gap.id);
}

export function stopGap(client, gapId) {
  const gap = get("SELECT * FROM gaps WHERE id = ? AND client_id = ? AND status = 'offen'", Number(gapId), client.id);
  if (!gap) return false;
  closeGap(gap, 'verfallen');
  return true;
}

// ---------------------------------------------------------------------------
// Zeitplan (jede Minute)
// ---------------------------------------------------------------------------
export async function retterTick(nowMs = Date.now()) {
  let waves = 0;
  for (const gap of all("SELECT * FROM gaps WHERE status = 'offen'")) {
    const client = clientById(gap.client_id);
    const now = nowInTz(client.timezone, new Date(nowMs));
    if (gap.date < now.date || !fitting(client, gap, retterConfig(client), now).length) closeGap(gap, 'verfallen');
    else if (gap.next_wave_at && gap.next_wave_at <= nowMs) {
      await runWave(gap.id, nowMs);
      waves++;
    }
  }
  run("UPDATE waitlist SET status = 'abgelaufen' WHERE status = 'wartet' AND date_to < date('now', '-1 day')");
  // Automatik am Morgen: heutige freie Fenster anbieten (nur wenn der Betrieb das eingeschaltet hat)
  for (const { client_id } of all("SELECT client_id FROM client_meta WHERE key = 'blitz_auto' AND value = '1'")) {
    const client = clientById(client_id);
    const now = nowInTz(client.timezone, new Date(nowMs));
    if (now.minutes < 7 * 60 || now.minutes > 12 * 60 || !serviceState(client).running) continue;
    const meta = clientMeta(client.id);
    if (meta.blitz_auto_tag === now.date || !retterConfig(client, meta).on) continue;
    setClientMeta(client.id, { blitz_auto_tag: now.date });
    for (const w of freeWindows(client, now.date, now)) {
      try {
        offerIdle(client, { date: now.date, start: w.start, end: w.end }, nowMs);
      } catch (err) {
        if (!(err instanceof BookingError)) throw err;
      }
    }
  }
  return waves;
}

/** DSGVO: Eintraege der Warteliste nach Ablauf anonymisieren. */
export function anonymizeWaitlist(retentionDays) {
  const days = Math.max(30, Number(retentionDays) || 180);
  return Number(
    run(
      "UPDATE waitlist SET name = 'anonymisiert', phone = NULL, email = NULL, anonymized = 1, status = CASE WHEN status = 'wartet' THEN 'abgelaufen' ELSE status END WHERE anonymized = 0 AND date_to < date('now', ?)",
      `-${days} days`,
    ).changes,
  );
}

// ---------------------------------------------------------------------------
// Zahlen und Ansichten
// ---------------------------------------------------------------------------
/** Was hat der Retter gebracht? Nur echte Buchungen; Leistungen ohne Preis zaehlen als Termin, aber nicht in Euro. */
export function retterStats(clientId = null, month = null) {
  const where = ["status = 'bestaetigt'", RESCUED, "COALESCE(attendance, '') != 'nicht_erschienen'"];
  const params = [];
  if (clientId) {
    where.push('client_id = ?');
    params.push(clientId);
  } else where.push(`client_id IN ${REAL_CLIENTS}`);
  if (month) {
    where.push('substr(date, 1, 7) = ?');
    params.push(month);
  }
  const r = get(`SELECT COUNT(*) AS count, COALESCE(SUM(price_cents), 0) AS cents, SUM(price_cents IS NULL) AS unpriced FROM bookings WHERE ${where.join(' AND ')}`, ...params);
  return { count: r.count, cents: r.cents, unpriced: r.unpriced || 0 };
}

/** Uebersicht fuer die Kunden-App und das Cockpit. */
export function retterOverview(client) {
  const now = nowInTz(client.timezone);
  const month = now.date.slice(0, 7);
  const total = retterStats(client.id);
  const thisMonth = retterStats(client.id, month);
  const gaps = openGaps(client.id).map((gap) => ({
    ...gap,
    public: gap.wave >= PUBLIC_WAVE,
    offers: all(
      `SELECT o.*, w.name, w.phone, w.email, w.lang, s.name AS service_label, s.price_cents FROM offers o
       JOIN waitlist w ON w.id = o.waitlist_id JOIN services s ON s.id = o.service_id WHERE o.gap_id = ? AND w.anonymized = 0 ORDER BY o.id`,
      gap.id,
    ).map((o) => ({ ...o, whatsapp: whatsappLink(client, gap, o) })),
  }));
  return {
    cfg: retterConfig(client),
    total,
    month: thisMonth,
    factor: client.monthly_price_cents > 0 ? thisMonth.cents / client.monthly_price_cents : null,
    waiting: waitingFor(client.id),
    gaps,
    recent: all(`SELECT * FROM bookings WHERE client_id = ? AND ${RESCUED} AND status = 'bestaetigt' ORDER BY id DESC LIMIT 12`, client.id),
    windows: freeWindows(client, now.date, now),
    today: now.date,
    mail: mailConfigured(),
  };
}

const COUNTRY_BY_TZ = { 'Europe/Vienna': '43', 'Europe/Berlin': '49', 'Europe/Zurich': '41' };

/** Telefonnummer fuer wa.me: "0664 123" -> "43664123" (Land nach Zeitzone des Betriebs). */
export function waNumber(phone, tz) {
  const text = String(phone || '').replace(/\(0\)/g, '').trim();
  const digits = text.replace(/\D/g, '');
  if (digits.length < 6) return null;
  if (text.startsWith('+')) return digits;
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('0')) return (COUNTRY_BY_TZ[tz] || '43') + digits.slice(1);
  return digits;
}

function whatsappLink(client, gap, offer) {
  const number = waNumber(offer.phone, client.timezone);
  if (!number || offer.status !== 'offen') return null;
  const text = withLang(offer.lang, () => t`Guten Tag ${offer.name}, bei ${client.name} ist ein Termin frei geworden: ${offer.service_label}, ${formatDateDE(gap.date, { weekday: true })} um ${offer.start} Uhr. Mit einem Klick gehört er Ihnen: ${offerUrl(offer)}`);
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}
