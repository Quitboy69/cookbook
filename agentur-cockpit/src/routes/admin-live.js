// Lebendige Ansichten im Cockpit: Stadtpuls (Vollbild), Live-Strom fuer Hinweise, Schnellsuche (⌘K) und Besuchstour.
import { REAL_CLIENTS, all, get, logEvent, run } from '../db.js';
import { addDays, formatDateDE, isDateString, isTimeString, longDay, monthName, today } from '../lib/dates.js';
import { html, raw } from '../lib/html.js';
import { int, redirect, redirectMsg, sendHtml, sendJson, sendNotFound, str } from '../lib/http.js';
import { t, t as say } from '../lib/i18n.js';
import { LIVE_SINCE, recentEvents, serveLive } from '../lib/live.js';
import { CATEGORIES } from '../services/leadfinder.js';
import { leadPoints, pulseData, pulseHistory, shortLabel } from '../services/pulse.js';
import { defaultStart, planTour, routeLink, tourStops } from '../services/tour.js';
import { getSettings } from '../settings.js';
import { THEME_INIT, appHead, cockpitData, csrfField, empty, input, page, scorePill, select } from '../views/layout.js';

export function registerLive(r) {
  r.get('/admin/live', livePage);
  r.get('/admin/live/strom', (ctx) => serveLive(ctx.req, ctx.res, visible));
  r.get('/admin/live/daten', liveData);
  r.get('/admin/suche', search);
  r.get('/admin/tour', tourPage);
  r.post('/admin/tour/:id/besuch', visit);
}

/** Vorfuehrungen erscheinen nur in der Vorfuehrung selbst, nie bei den echten Ereignissen. */
const visible = (event) => (event.demo || event.signal ? null : event);

export const jsonScript = (id, data) => raw(`<script type="application/json" id="${id}">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`);
export const MAP_SOURCE = html`<small class="quelle"><a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></small>`;

/** Startdaten fuer die Stadt: Zahlen, Betriebe, letzte Ereignisse, offene Leads. */
export function liveState() {
  const seen = recentEvents().filter(visible).reverse();
  return { ...pulseData(), leads: leadPoints(), feed: [...seen, ...pulseHistory(9).filter((e) => e.at < LIVE_SINCE)].slice(0, 9) };
}

function liveData(ctx) {
  const since = int(ctx.query.get('seit'), 0);
  const events = recentEvents();
  // Nach einem Neustart beginnen die Nummern wieder bei 1
  const last = events.at(-1)?.id || 0;
  sendJson(ctx.res, { ...pulseData(), events: since > last ? events.filter(visible) : events.filter((e) => e.id > since && visible(e)), last });
}

function livePage(ctx) {
  const s = getSettings();
  const state = liveState();
  if (ctx.query.has('schreibtisch')) return desktopPage(ctx, s, state);
  const n = state.numbers;
  const toggle = (action, label, title) => html`<button type="button" data-tu="${action}" title="${title}">${label}</button>`;
  sendHtml(ctx.res, html`<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="robots" content="noindex, nofollow">
<title>Stadtpuls · ${s.agency_name}</title>${appHead()}<link rel="stylesheet" href="/assets/admin.css"><link rel="stylesheet" href="/assets/puls.css">${THEME_INIT}</head>
<body class="puls" data-modus="voll">
<div class="pl-stadt"><canvas id="stadt" aria-hidden="true"></canvas></div><div class="pl-schleier"></div>
<header class="pl-oben"><div><strong>${s.agency_name}</strong><time class="pl-uhr" id="uhr">${state.time}</time><p id="datum">${longDay(state.date)}</p></div>
  <nav class="pl-knoepfe" aria-label="Ansicht">
    ${toggle('leads', 'Leads', 'Offene Leads als Lichter zeigen (L)')}${toggle('regie', 'Kamerafahrt', 'Die Kamera besucht von selbst alle Betriebe (K)')}${toggle('diskret', 'Diskret', 'Namen und Beträge verstecken (D)')}${toggle('ton', 'Ton', 'Klang bei neuen Buchungen (T)')}${toggle('voll', 'Vollbild', 'Ganzer Bildschirm (F)')}
    <a href="/admin" aria-label="Schließen">×</a></nav></header>
<aside class="pl-feed" id="feed" aria-live="polite" aria-label="Letzte Ereignisse"></aside>
<section class="pl-karte" id="karte" hidden></section>
<footer class="pl-unten">
  <dl class="pl-zahlen">
    <div><dt>Termine heute</dt><dd id="z-today">${n.today}</dd></div>
    <div><dt>Heute gebucht</dt><dd id="z-booked">${n.booked}</dd></div>
    <div class="gold"><dt>Gerettet im ${monthName(state.date)}</dt><dd id="z-rescued" class="geheim">${Math.round(n.rescued / 100)} €</dd></div>
    <div><dt>Betriebe online</dt><dd id="z-running">${n.running}</dd></div>
    <div><dt>Auf Wartelisten</dt><dd id="z-waiting">${n.waiting}</dd></div>
  </dl>
  <div class="pl-band" id="band" role="img" aria-label="Termine heute im Tagesverlauf"></div>${MAP_SOURCE}</footer>
${jsonScript('puls-daten', state)}${cockpitData(ctx)}<script type="module" src="/assets/puls.js"></script>
</body></html>`);
}

/** Schreibtischhintergrund im Mac- und Windows-Programm: nur die Stadt, bei einer Buchung kurz die Karte dazu */
function desktopPage(ctx, s, state) {
  sendHtml(ctx.res, html`<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><title>Stadtpuls · ${s.agency_name}</title><link rel="stylesheet" href="/assets/admin.css"><link rel="stylesheet" href="/assets/puls.css">${THEME_INIT}</head>
<body class="puls tisch" data-modus="tisch">
<div class="pl-stadt"><canvas id="stadt" aria-hidden="true"></canvas></div><div class="pl-schleier"></div>
<section class="pl-karte" id="karte" hidden></section>${MAP_SOURCE}
${jsonScript('puls-daten', state)}${cockpitData(ctx)}<script type="module" src="/assets/puls.js"></script>
</body></html>`);
}

// ---------------------------------------------------------------------------
// Schnellsuche
// ---------------------------------------------------------------------------
function search(ctx) {
  const words = str(ctx.query.get('q'), 80).toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5);
  if (!words.length) return sendJson(ctx.res, { hits: [] });
  // Jedes Wort muss irgendwo vorkommen; % und _ werden als normale Zeichen gesucht
  const like = (columns) => words.map(() => `(${columns.map((c) => `${c} LIKE ? ESCAPE '\\'`).join(' OR ')})`).join(' AND ');
  const args = (columns) => words.flatMap((w) => columns.map(() => `%${w.replace(/[\\%_]/g, '\\$&')}%`));
  const CLIENT = ['name', 'city', 'contact_person', 'phone', 'email'];
  const LEAD = ['name', 'city', 'street', 'phone'];
  const QUOTE = ['q.number', "COALESCE(c.name, l.name, '')"];
  const clients = all(`SELECT id, name, city, category FROM clients WHERE ${like(CLIENT)} AND id IN ${REAL_CLIENTS} ORDER BY name LIMIT 6`, ...args(CLIENT));
  const leads = all(`SELECT id, name, city, street, lead_score FROM leads WHERE ${like(LEAD)} ORDER BY lead_score DESC, id DESC LIMIT 6`, ...args(LEAD));
  const quotes = all(`SELECT q.id, q.number, COALESCE(c.name, l.name, '') AS who FROM quotes q LEFT JOIN clients c ON c.id = q.client_id LEFT JOIN leads l ON l.id = q.lead_id WHERE ${like(QUOTE)} ORDER BY q.id DESC LIMIT 4`, ...args(QUOTE));
  sendJson(ctx.res, {
    hits: [
      ...clients.map((c) => ({ group: t('Kunden'), title: c.name, sub: [shortLabel(c.category), c.city].filter(Boolean).join(', '), url: `/admin/kunden/${c.id}` })),
      ...leads.map((l) => ({ group: t('Leads'), title: l.name, sub: [l.street, l.city].filter(Boolean).join(', '), url: `/admin/leads/${l.id}` })),
      ...quotes.map((q) => ({ group: t('Angebote'), title: q.number, sub: q.who, url: `/admin/angebote/${q.id}` })),
    ],
  });
}

// ---------------------------------------------------------------------------
// Besuchstour
// ---------------------------------------------------------------------------
const VISITS = {
  interesse: { label: 'Interesse', note: 'Interesse', status: 'interessiert', days: 1 },
  weg: { label: 'Nicht da', note: 'Leitung nicht da', status: 'kontaktiert', days: 3 },
  spaeter: { label: 'Später', note: 'später noch einmal', status: 'kontaktiert', days: 14 },
  nein: { label: 'Nein', note: 'kein Interesse', status: 'verloren', days: null },
};
const numberOr = (v, fallback) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : fallback);
const span = (m) => (m < 60 ? t`${m} Min.` : m % 60 ? t`${Math.floor(m / 60)} Std. ${m % 60} Min.` : t`${m / 60} Std.`);

function tourPage(ctx) {
  const q = ctx.query;
  const start = defaultStart();
  const date = isDateString(q.get('tag')) ? q.get('tag') : start.date;
  const time = isTimeString(q.get('zeit')) ? q.get('zeit') : start.time;
  const from = { lat: numberOr(q.get('lat'), null), lon: numberOr(q.get('lon'), null) };
  const count = int(q.get('halte'), 8, { min: 3, max: 10 });
  const category = CATEGORIES[q.get('branche')] ? q.get('branche') : '';
  if (!q.has('ids')) {
    // Planen und unter fester Adresse zeigen: So bleibt die Tour gleich, auch wenn unterwegs Ergebnisse eingetragen werden
    const ids = planTour({ ...from, count, category, date, time });
    if (ids.length) {
      const next = new URLSearchParams({ ids: ids.join(','), tag: date, zeit: time, halte: count, ...(category ? { branche: category } : {}), ...(from.lat !== null && from.lon !== null ? { lat: from.lat, lon: from.lon } : {}) });
      return redirect(ctx.res, `/admin/tour?${next}`);
    }
  }
  const ids = str(q.get('ids'), 300).split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 12);
  const tour = tourStops(ids, { date, time, ...from });
  const self = new URLSearchParams(q);
  self.delete('ok');
  self.delete('err');
  const here = `/admin/tour?${self}`;
  const cats = all("SELECT DISTINCT category FROM leads WHERE category IS NOT NULL AND lat IS NOT NULL AND status IN ('neu','analysiert')").map((r) => r.category).filter((c) => CATEGORIES[c]);
  const body = html`
  <form class="filters tour-plan" method="get" id="tour-plan">
    ${input('Wann?', 'tag', date, { type: 'date' })}${input('Ab', 'zeit', time, { type: 'time' })}
    ${select('Besuche', 'halte', [[5, '5'], [8, '8'], [10, '10']], count)}
    ${select('Branche', 'branche', [['', 'Alle'], ...cats.map((c) => [c, CATEGORIES[c].label])], category)}
    <input type="hidden" name="lat" value="${from.lat ?? ''}"><input type="hidden" name="lon" value="${from.lon ?? ''}">
    <button type="button" class="btn" id="tour-ort">${from.lat !== null ? 'Start: eigener Standort' : 'Hier starten'}</button><button class="btn primary">Neu planen</button>
  </form>
  ${tour.stops.length ? html`<div class="tour">
    <div class="tour-karte"><canvas id="stadt" aria-hidden="true"></canvas>${MAP_SOURCE}</div>
    <section class="tour-liste"><header><div><strong>${tour.stops.length} Besuche</strong><span>${span(tour.minutes)}, davon ${span(tour.walking)} zu Fuß</span></div><a class="btn" href="${routeLink(tour.stops, from.lat !== null && from.lon !== null ? from : null)}" target="_blank" rel="noopener">Route öffnen</a></header>
      <ol>${tour.stops.map((x, i) => stopCard(ctx, x, i, here))}</ol></section></div>
  ${jsonScript('tour-daten', { from: from.lat !== null && from.lon !== null ? from : null, stops: tour.stops.map((x, i) => ({ id: x.lead.id, n: i + 1, name: x.lead.name, lat: x.lead.lat, lon: x.lead.lon })) })}`
    : html`<section class="card">${empty(html`Für eine Tour braucht es offene Leads mit Adresse. <a href="/admin/leads/suche">Jetzt Betriebe in deiner Stadt suchen →</a>`)}</section>`}
  <script type="module" src="/assets/tour.js"></script>`;
  sendHtml(ctx.res, page(ctx, { title: 'Besuchstour', active: 'tour', body }));
}

function stopCard(ctx, { lead, walk, arrive, open, until }, i, here) {
  const done = ['kontaktiert', 'interessiert', 'gewonnen', 'verloren'].includes(lead.status);
  const why = [lead.website ? '' : say('keine Website'), lead.has_booking === 0 ? say('keine Online-Buchung') : '', shortLabel(lead.category)].filter(Boolean).join(', ');
  return html`<li class="${done ? 'fertig' : ''}" id="halt-${lead.id}">
    <div class="tour-nr">${i + 1}</div>
    <div><p class="tour-weg">${arrive} Uhr${walk ? t`, ${walk} Min. zu Fuß` : ''} ${open === null ? '' : open ? html`<span class="pos">offen bis ${until}</span>` : html`<span class="neg">hat dann laut Karte zu</span>`}</p>
      <h3><a href="/admin/leads/${lead.id}">${lead.name}</a> ${scorePill(lead.lead_score)}</h3><p class="muted">${[lead.street, lead.city].filter(Boolean).join(', ')}${why ? html`<br>${why}` : ''}</p>
      ${done ? html`<p><span class="badge l-${lead.status}">${lead.status === 'verloren' ? 'Kein Interesse' : lead.status === 'interessiert' ? 'Interesse!' : lead.status === 'gewonnen' ? 'Kunde!' : lead.next_action_at ? t`Wieder am ${formatDateDE(lead.next_action_at)}` : 'Später wieder'}</span></p>` : ''}
      <div class="tour-knoepfe"><a class="btn primary small" href="/admin/show/neu?lead=${lead.id}">Vorführen</a>${lead.phone ? html`<a class="btn small" href="tel:${lead.phone.replace(/[^\d+]/g, '')}">Anrufen</a>` : ''}
      <form method="post" action="/admin/tour/${lead.id}/besuch">${csrfField(ctx)}<input type="hidden" name="back" value="${here}">${Object.entries(VISITS).map(([key, v]) => html`<button class="btn small" name="ergebnis" value="${key}">${v.label}</button>`)}</form></div></div></li>`;
}

function visit(ctx) {
  const lead = get('SELECT * FROM leads WHERE id = ?', int(ctx.params.id));
  const result = VISITS[ctx.body.ergebnis];
  if (!lead || !result) return sendNotFound(ctx.res);
  const t = today(getSettings().default_timezone);
  const note = say`${formatDateDE(t)} vor Ort: ${result.note}`;
  run("UPDATE leads SET status = ?, next_action_at = ?, notes = ?, updated_at = datetime('now') WHERE id = ?", result.status, result.days ? addDays(t, result.days) : null, [note, lead.notes].filter(Boolean).join('\n').slice(0, 5000), lead.id);
  logEvent('lead', `${lead.name}: Besuch vor Ort, ${result.note}`, { leadId: lead.id });
  const back = str(ctx.body.back, 600);
  redirectMsg(ctx.res, back.startsWith('/admin/tour?') ? back : '/admin/tour', `${lead.name}: ${result.note}${result.days ? `, Erinnerung am ${formatDateDE(addDays(t, result.days))}` : ''}`);
}
