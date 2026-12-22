// Vorfuehrung: Auswahl, Vorbereitung, Buehne, Fernbedienung, Unterschrift und Aufsteller.
import { all, get } from '../db.js';
import { WEEKDAY_LABELS, WEEKDAY_ORDER, formatDateDE, longDay, nowInTz } from '../lib/dates.js';
import { html, money, parseMoney, raw } from '../lib/html.js';
import { clientIp, int, rateLimit, redirect, redirectMsg, send, sendHtml, sendJson, sendNotFound, str } from '../lib/http.js';
import { inGerman, LANGS, t } from '../lib/i18n.js';
import { linkBase, reachable } from '../lib/lan.js';
import { serveLive } from '../lib/live.js';
import { qrSvg } from '../lib/qr.js';
import { BookingError } from '../services/bookings.js';
import { BILLING, ensureDefaultProducts, products, quoteByToken, quoteItems, quoteRecipient, quoteTotals, recommendPackages, signQuote } from '../services/catalog.js';
import { createAppStart, createLogin } from '../services/client-auth.js';
import { clientServices, demoForLead } from '../services/clients.js';
import { cityFile } from '../services/city.js';
import { CATEGORIES } from '../services/leadfinder.js';
import { CATEGORY_ICONS } from '../services/network.js';
import {
  SCENES, deleteShow, freshen, listShows, locateShow, moveShow, notesFor, objections, postponeShow, remoteToken, resetShow, saveShow, setNumbers, showByRemote, showClient, showDraft, showItems, showState, signShow, toggleItem,
} from '../services/show.js';
import { normalizeHoursText, parseHoursJson } from '../services/slots.js';
import { getSettings, smallBusinessNote } from '../settings.js';
import { signature } from '../views/letter.js';
import { appHead, csrfField, empty, input, page, postButton, scanButton, scorePill, select } from '../views/layout.js';
import { onlineStart } from './admin-online.js';
import { parseAnalysis } from './admin-leads.js';
import { MAP_SOURCE, jsonScript } from './admin-live.js';

export function registerShow(r) {
  r.get('/admin/show', listPage);
  r.get('/admin/show/neu', newPage);
  r.post('/admin/show/neu', save);
  r.get('/admin/show/:id', stage);
  r.get('/admin/show/:id/bereit', withShow(readyPage));
  r.get('/admin/show/:id/anpassen', withShow(editPage));
  r.post('/admin/show/:id/anpassen', withShow(save));
  r.get('/admin/show/:id/stand', withShow((ctx, c) => sendJson(ctx.res, stageState(c))));
  r.get('/admin/show/:id/strom', withShow((ctx, c) => serveLive(ctx.req, ctx.res, (e) => (e.clientId === c.id ? { id: e.id, type: e.type, at: e.at } : null))));
  r.get('/admin/show/:id/stadt', withShow(city));
  r.get('/admin/show/:id/qr/:kind.svg', withShow(qr));
  r.post('/admin/show/:id/schritt', withShow((ctx, c) => step(ctx, c, ctx.body)));
  r.post('/admin/show/:id/zahlen', withShow((ctx, c) => (setNumbers(c, ctx.body), sendJson(ctx.res, stageState(c)))));
  r.post('/admin/show/:id/leistung', withShow((ctx, c) => (toggleItem(c, int(ctx.body.id), ctx.body.an === true || ctx.body.an === '1'), sendJson(ctx.res, stageState(c)))));
  r.post('/admin/show/:id/unterschrift', withShow(sign));
  r.post('/admin/show/:id/spaeter', withShow(later));
  r.post('/admin/show/:id/neu-beginnen', withShow(restart));
  r.post('/admin/show/:id/loeschen', withShow((ctx, c) => (deleteShow(c.id), redirectMsg(ctx.res, '/admin/show', `Vorführung für ${c.name} gelöscht`))));
  r.get('/admin/kunden/:id/aufsteller', standee);
  r.get('/fern/:token', remotePage);
  r.get('/fern/:token/stand', withRemote((ctx, c) => sendJson(ctx.res, remoteState(c))));
  r.post('/fern/:token', withRemote(remoteAction));
  r.get('/angebot/:token', quotePage);
  r.post('/angebot/:token', quoteSign);
}

const STYLE = raw('<link rel="stylesheet" href="/assets/show.css">');

function withShow(handler) {
  return (ctx) => {
    const client = showClient(int(ctx.params.id));
    if (client) return handler(ctx, client);
    return /\/(stand|strom|schritt|zahlen|leistung|unterschrift|spaeter|stadt)$/.test(ctx.req.url.split('?')[0]) ? sendJson(ctx.res, { error: t('Diese Vorführung gibt es nicht mehr.') }, 404) : redirectMsg(ctx.res, '/admin/show', 'Diese Vorführung gibt es nicht mehr.', 'err');
  };
}

// ---------------------------------------------------------------------------
// Auswahl
// ---------------------------------------------------------------------------
const REACH = {
  domain: ['Handys erreichen die Vorführung von überall.', 'ok'],
  tunnel: ['Der Online-Zugang läuft: Handys erreichen die Vorführung von überall.', 'ok'],
  wlan: ['Handys erreichen die Vorführung nur im selben WLAN wie dieser Computer.', 'info'],
};
function reachLine() {
  const at = reachable();
  if (at) return html`<div class="flash ${REACH[at.kind][1]}">${REACH[at.kind][0]}${at.kind === 'wlan' ? html` Beim Betrieb vor Ort brauchst du den <a href="/admin/online">Online-Zugang</a>.` : ''}</div>`;
  return html`<div class="flash info">Handys erreichen diesen Computer gerade nicht. Schalte vor dem Besuch den <a href="/admin/online">Online-Zugang</a> ein, dann kann der Betrieb am eigenen Handy buchen. Ohne ihn läuft alles auf dem Bildschirm.</div>`;
}

const leadLine = (l) => [l.street, l.city].filter(Boolean).join(', ');

function listPage(ctx) {
  const q = str(ctx.query.get('q'), 80);
  const shows = listShows();
  const taken = new Set(shows.map((c) => c.lead_id));
  const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
  const leads = all(
    `SELECT * FROM leads WHERE client_id IS NULL AND status NOT IN ('verloren','ungeeignet','gewonnen') ${q ? "AND (name LIKE ?1 ESCAPE '\\' OR street LIKE ?1 ESCAPE '\\' OR city LIKE ?1 ESCAPE '\\')" : ''} ORDER BY CASE status WHEN 'interessiert' THEN 0 ELSE 1 END, lead_score DESC, id DESC LIMIT 24`,
    ...(q ? [like] : []),
  ).filter((l) => !taken.has(l.id)).slice(0, 8);
  const body = html`${reachLine()}
  <section class="card sh-kopf"><div><h2>Zeigen statt erklären</h2>
    <p>Der Betrieb sieht sein eigenes Geschäft in der Stadt bei Nacht, rechnet mit eigenen Zahlen, bucht am eigenen Handy und erlebt, wie eine Absage in Sekunden wieder gefüllt wird. Am Ende steht das Angebot zum Unterschreiben.</p></div>
    <ol class="sh-ablauf">${SCENES.map((s) => html`<li>${s.title}</li>`)}</ol></section>
  ${shows.length ? html`<section class="card"><h2>Vorbereitet</h2><div class="sh-liste">${shows.map((c) => html`<article>
      <span class="sh-zeichen" style="--m:${c.brand_color}" aria-hidden="true">${CATEGORY_ICONS[c.category] || '📍'}</span>
      <div><h3>${c.name}</h3><p class="muted">${[c.street, c.city].filter(Boolean).join(', ')}${c.street || c.city ? ' · ' : ''}wird am ${formatDateDE(c.deletesOn)} gelöscht</p></div>
      <div class="actions"><a class="btn primary" href="/admin/show/${c.id}/bereit">Öffnen</a><a class="btn" href="/admin/show/${c.id}/anpassen">Anpassen</a>${postButton(ctx, `/admin/show/${c.id}/loeschen`, 'Löschen', { cls: 'btn danger', confirm: 'Vorführung mit allen Beispieldaten löschen?' })}</div></article>`)}</div></section>` : ''}
  <section class="card"><h2>Für wen?</h2>
    <form class="filters" method="get"><label class="field"><span>Lead suchen</span><input name="q" value="${q}" placeholder="Name, Straße oder Ort"></label><button class="btn">Suchen</button><a class="btn" href="/admin/show/neu">Ohne Lead vorbereiten</a></form>
    ${leads.length ? html`<div class="sh-liste">${leads.map((l) => html`<article>
      <span class="sh-zeichen" aria-hidden="true">${CATEGORY_ICONS[l.category] || '📍'}</span>
      <div><h3><a href="/admin/leads/${l.id}">${l.name}</a> ${scorePill(l.lead_score)}</h3><p class="muted">${[CATEGORIES[l.category]?.label, leadLine(l)].filter(Boolean).join(' · ')}</p></div>
      <div class="actions"><a class="btn primary" href="/admin/show/neu?lead=${l.id}">Vorbereiten</a></div></article>`)}</div>`
      : empty(q ? 'Kein offener Lead gefunden.' : html`Noch keine offenen Leads. <a href="/admin/leads/suche">Betriebe in deiner Stadt suchen</a> oder ohne Lead vorbereiten.`)}</section>`;
  sendHtml(ctx.res, page(ctx, { title: 'Vorführung', active: 'show', body, head: STYLE }));
}

// ---------------------------------------------------------------------------
// Vorbereiten
// ---------------------------------------------------------------------------
function newPage(ctx) {
  const lead = int(ctx.query.get('lead')) ? get('SELECT * FROM leads WHERE id = ?', int(ctx.query.get('lead'))) : null;
  const open = lead && demoForLead(lead.id);
  if (open) return redirect(ctx.res, `/admin/show/${open.id}/bereit`);
  const category = CATEGORIES[ctx.query.get('branche')] ? ctx.query.get('branche') : undefined;
  ensureDefaultProducts();
  const picks = lead ? recommendPackages(lead, parseAnalysis(lead)).filter((p) => p.product.billing === 'monatlich' || p.product.area === 'website').slice(0, 2).map((p) => p.product.id) : [];
  const booking = products({ onlyActive: true }).find((p) => p.area === 'buchung');
  form(ctx, { ...showDraft(lead, category), items: new Set([booking?.id, ...picks].filter(Boolean)) }, '/admin/show/neu', lead ? `Vorführung für ${lead.name}` : 'Neue Vorführung');
}

function editPage(ctx, c) {
  form(ctx, {
    ...c, hours: parseHoursJson(c.opening_hours_json), services: clientServices(c.id).map((s) => ({ name: s.name, minutes: s.duration_min, cents: s.price_cents })), items: new Set(showItems(c).filter((i) => i.on).map((i) => i.id)),
  }, `/admin/show/${c.id}/anpassen`, `${c.name}: Vorführung anpassen`);
}

function form(ctx, d, action, title) {
  const fresh = action.endsWith('/neu');
  const rows = [...d.services, ...Array(Math.max(2, 7 - d.services.length)).fill({ name: '', minutes: '', cents: null })];
  const body = html`<form method="post" action="${action}" class="form" id="show-form">${csrfField(ctx)}<input type="hidden" name="lead_id" value="${d.lead_id || ''}">
  <div class="grid2"><div><section class="card"><h2>Der Betrieb</h2>
    <div class="form">${input('Name, wie er auf dem Schild steht', 'name', d.name, { required: true })}
    <div class="row">${select('Branche', 'category', Object.entries(CATEGORIES).map(([k, v]) => [k, v.label]), d.category, fresh && !d.lead_id ? { help: 'Beim Wechseln werden passende Leistungen vorgeschlagen.' } : {})}<label class="field" style="flex:0 0 7rem"><span>Farbe</span><input type="color" name="brand_color" value="${d.brand_color}"></label></div>
    ${input('Ansprechperson', 'contact_person', d.contact_person, { placeholder: 'Vor- und Nachname, falls bekannt' })}
    ${input('Straße & Nr.', 'street', d.street)}<div class="row">${input('PLZ', 'postcode', d.postcode)}${input('Ort', 'city', d.city, { required: true })}</div>
    <div class="row">${input('Telefon', 'phone', d.phone, { type: 'tel' })}${input('E-Mail', 'email', d.email, { type: 'email' })}</div>
    <input type="hidden" name="website" value="${d.website || ''}"></div></section>
  <section class="card"><h2>Öffnungszeiten</h2><div class="hours">${WEEKDAY_ORDER.map((k) => input(WEEKDAY_LABELS[k], `h_${k}`, d.hours[k], { placeholder: 'geschlossen' }))}</div><p class="muted small">So eintragen: 09:00-12:00, 13:00-18:00. Leer heißt geschlossen.</p></section></div>
  <section class="card"><h2>Leistungen und Preise</h2><p class="muted">Am besten von der Preisliste im Schaufenster oder auf der Website übernehmen. Je genauer, desto mehr wirkt die Vorführung wie der eigene Betrieb.</p>
    <p>${scanButton('Preisliste einlesen', { scan: 'leistungen zeiten kontakt', form: '#show-form', name: d.name })}</p>
    <div class="table-wrap"><table class="table compact"><thead><tr><th>Leistung</th><th>Minuten</th><th>Preis €</th></tr></thead><tbody>${rows.map((s, i) => html`<tr><td><input name="s_name_${i}" value="${s.name}" aria-label="Leistung"></td><td style="width:7rem"><input name="s_min_${i}" type="number" min="5" max="600" step="5" value="${s.minutes}" aria-label="Minuten"></td><td style="width:8rem"><input name="s_preis_${i}" inputmode="decimal" value="${s.cents === null || s.cents === undefined ? '' : money(s.cents, { withSymbol: false })}" placeholder="auf Anfrage" aria-label="Preis"></td></tr>`)}</tbody></table></div></section></div>
  <section class="card"><h2>Im Angebot vorausgewählt</h2><div class="sh-pakete">${products({ onlyActive: true }).map((p) => html`<label><input type="checkbox" name="p_${p.id}" value="1" ${d.items.has(p.id) ? raw('checked') : ''}><span>${p.name}</span><b>${money(p.price_cents)} ${BILLING[p.billing]}</b></label>`)}</div>
    <div class="actions" style="margin-top:1.2rem"><button class="btn primary">${fresh ? 'Vorführung vorbereiten' : 'Speichern'}</button><a class="btn" href="/admin/show">Abbrechen</a></div>
    <p class="muted small">Aus diesen Angaben entsteht ein Beispieltag mit erfundenen Namen. Er zählt in keiner Statistik mit und wird nach 30 Tagen gelöscht.</p></section></form>
  ${fresh && !d.lead_id ? raw(`<script>document.querySelector('#show-form [name=category]').addEventListener('change',(e)=>{location.href='/admin/show/neu?branche='+encodeURIComponent(e.target.value)})</script>`) : ''}`;
  sendHtml(ctx.res, page(ctx, { title, active: 'show', body, head: STYLE }));
}

function readForm(b) {
  const hours = {};
  for (const k of WEEKDAY_ORDER) {
    const value = normalizeHoursText(str(b[`h_${k}`], 80));
    if (value === null) throw new BookingError(`${t(WEEKDAY_LABELS[k])}: ${t('Bitte so eintragen: 09:00-12:00, 13:00-18:00')}`);
    hours[k] = value;
  }
  const services = [];
  for (let i = 0; i < 14; i++) {
    const name = str(b[`s_name_${i}`], 120);
    if (name) services.push({ name, minutes: int(b[`s_min_${i}`], 30, { min: 5, max: 600 }), cents: parseMoney(str(b[`s_preis_${i}`], 20)) });
  }
  const items = products({ onlyActive: true }).filter((p) => b[`p_${p.id}`] === '1').map((p) => ({ id: p.id, cents: p.price_cents }));
  const text = (key, max) => str(b[key], max);
  return {
    lead_id: int(b.lead_id) || null, name: text('name', 120), category: text('category', 40), contact_person: text('contact_person', 100), street: text('street', 120), postcode: text('postcode', 12), city: text('city', 80), phone: text('phone', 40), email: text('email', 150), website: text('website', 300), brand_color: text('brand_color', 7), hours, services, items,
  };
}

async function save(ctx, client = null) {
  const back = client ? `/admin/show/${client.id}/anpassen` : `/admin/show/neu${int(ctx.body.lead_id) ? `?lead=${int(ctx.body.lead_id)}` : ''}`;
  let id;
  try {
    id = saveShow(readForm(ctx.body), client?.id || null);
  } catch (err) {
    if (err instanceof BookingError) return redirectMsg(ctx.res, back, err.message, 'err');
    throw err;
  }
  // Lage und Stadt schon jetzt holen, damit die Vorfuehrung spaeter auch ohne Internet laeuft
  await Promise.race([locateShow(id).then((c) => cityFile({ place: placeOf(c) })).catch(() => null), new Promise((done) => { setTimeout(done, 12_000).unref(); })]);
  redirect(ctx.res, `/admin/show/${id}/bereit`);
}

const placeOf = (c) => (Number.isFinite(c?.lat) ? { lat: c.lat, lon: c.lon, name: c.city || 'Ort' } : null);

async function readyPage(ctx, c) {
  freshen(c);
  const state = showState(c);
  const at = reachable();
  const hasCity = Boolean(await cityFile({ load: false, place: placeOf(c) }));
  const remote = at ? `${at.url}/fern/${remoteToken(c.id)}` : null;
  const check = (ok, yes, no) => html`<li class="${ok ? 'ja' : 'nein'}">${ok ? yes : no}</li>`;
  const body = html`<div class="grid2 wide-left"><section class="card sh-bereit" style="--m:${c.brand_color}">
    <span class="sh-zeichen gross" aria-hidden="true">${state.shop.icon}</span><h2>${c.name}</h2><p class="muted">${state.shop.address}</p>
    <ul class="sh-pruefung">
      ${check(state.day.date && state.victim, html`Beispieltag: ${state.day.label}, ${state.bookings.length} Termine`, 'Kein passender Arbeitstag in den nächsten acht Tagen. Bitte die Öffnungszeiten prüfen.')}
      ${check(Number.isFinite(c.lat), 'Adresse auf der Karte gefunden', html`Adresse nicht gefunden. <a href="/admin/show/${c.id}/anpassen">Straße und Ort prüfen</a>`)}
      ${check(hasCity, 'Stadt in 3D ist geladen und läuft auch ohne Internet', 'Die Stadt in 3D lädt noch oder ist nicht erreichbar. Dann startet die Vorführung mit einem Nachthimmel.')}
      ${check(at, at ? REACH[at.kind][0] : '', html`Handys erreichen diesen Computer nicht. ${onlineStart(ctx, `/admin/show/${c.id}/bereit`)}`)}
    </ul>
    <div class="actions"><a class="btn primary sh-start" href="/admin/show/${c.id}" data-buehne="/fern/${remoteToken(c.id)}">Vorführung starten</a><a class="btn" href="/admin/show/${c.id}/anpassen">Anpassen</a>${postButton(ctx, `/admin/show/${c.id}/neu-beginnen`, 'Beispieltag neu füllen', { cls: 'btn' })}</div>
    <p class="muted small">Weiter mit der Leertaste, den Pfeiltasten oder einem Presenter. F öffnet das Vollbild, N zeigt die Stichworte in einem eigenen Fenster.</p></section>
  <section class="card sh-fern"><h2>Dein Handy als Fernbedienung</h2>
    ${remote ? html`<div class="sh-qr">${raw(qrSvg(remote, { label: t('Fernbedienung öffnen') }))}</div><p>Scannen, dann liegt das Handy in deiner Hand und zeigt dir zu jeder Szene, was du sagen kannst. Weiterblättern geht dort auch.</p><p class="muted small">Der Code gilt 12 Stunden und erlaubt nur das Blättern, keinen Zugriff auf das Cockpit. Nicht dem Betrieb zeigen.</p>`
      : html`<p>Sobald Handys diesen Computer erreichen, erscheint hier ein Code zum Scannen. Bis dahin zeigt dir das <a href="/fern/${remoteToken(c.id)}" target="_blank">Stichwort-Fenster</a> auf dem Laptop, was du sagen kannst.</p>`}</section></div>`;
  sendHtml(ctx.res, page(ctx, { title: 'Bereit für die Vorführung', active: 'show', body, head: STYLE }));
}

function restart(ctx, c) {
  resetShow(c.id);
  if (String(ctx.req.headers.accept || '').includes('application/json')) return sendJson(ctx.res, stageState(c));
  redirectMsg(ctx.res, `/admin/show/${c.id}/bereit`, 'Der Beispieltag ist neu gefüllt.');
}

// ---------------------------------------------------------------------------
// Buehne
// ---------------------------------------------------------------------------
const stageState = (c) => showState(get('SELECT * FROM clients WHERE id = ?', c.id));

function stage(ctx) {
  const c = showClient(int(ctx.params.id));
  if (!c) return redirectMsg(ctx.res, '/admin/show', 'Diese Vorführung gibt es nicht mehr.', 'err');
  freshen(c);
  const s = getSettings();
  const state = stageState(c);
  const now = nowInTz(c.timezone);
  sendHtml(ctx.res, html`<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="robots" content="noindex, nofollow">
<title>${c.name}</title>${appHead()}<link rel="stylesheet" href="/assets/admin.css"><link rel="stylesheet" href="/assets/show.css"></head>
<body class="buehne" data-id="${c.id}" style="--m:${c.brand_color}">
<div class="bu-stadt"><canvas id="stadt" aria-hidden="true"></canvas></div><div class="bu-schleier"></div>
<main id="szene"></main>
<nav class="bu-leiste" aria-label="Vorführung"><button type="button" data-tu="zurueck" aria-label="Zurück">‹</button><ol id="punkte"></ol><button type="button" data-tu="weiter" aria-label="Weiter">›</button></nav>
<div class="bu-knoepfe"><button type="button" data-tu="stichworte" title="Stichworte in eigenem Fenster (N)">Stichworte</button><button type="button" data-tu="ton" aria-pressed="true" title="Ton (T)">Ton</button><button type="button" data-tu="vollbild" title="Vollbild (F)">Vollbild</button><a href="/admin/show/${c.id}/bereit" title="Beenden (Esc)" aria-label="Beenden">×</a></div>
<div class="bu-quelle">${MAP_SOURCE}</div>
${jsonScript('show-daten', { state, csrf: ctx.csrf, remote: `/fern/${remoteToken(c.id)}`, agency: s.agency_name, time: now.time, today: longDay(now.date), sprachen: Object.entries(LANGS).map(([code, l]) => [code, l.name]) })}<script type="module" src="/assets/show.js"></script>
</body></html>`);
}

function step(ctx, c, b) {
  moveShow(c, b.szene !== undefined ? { to: int(b.szene), step: int(b.schritt) } : { dir: b.richtung === 'zurueck' ? -1 : 1 });
  sendJson(ctx.res, stageState(c));
}

async function city(ctx, c) {
  const file = await cityFile({ place: placeOf(c) });
  if (!file) return sendJson(ctx.res, { error: 'Keine Stadtdaten' }, 503);
  send(ctx.res, 200, file.data, { 'Content-Type': 'application/octet-stream', 'Content-Encoding': 'gzip', 'Cache-Control': 'private, max-age=3600', ETag: file.etag });
}

function qr(ctx, c) {
  const url = stageState(c).links[ctx.params.kind];
  if (!url) return sendNotFound(ctx.res);
  send(ctx.res, 200, qrSvg(url), { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-store' });
}

function sign(ctx, c) {
  try {
    signShow(c, { name: str(ctx.body.name, 100), path: String(ctx.body.pfad || ''), netz: ctx.body.netz === true });
    sendJson(ctx.res, stageState(c));
  } catch (err) {
    sendJson(ctx.res, { error: t(err.message) }, 409);
  }
}

function later(ctx, c) {
  try {
    const { quoteId, token } = postponeShow(c);
    const at = reachable();
    sendJson(ctx.res, { ok: true, quote: `/admin/angebote/${quoteId}`, qr: at && at.kind !== 'wlan' ? qrSvg(`${at.url}/angebot/${token}`) : null, lead: Boolean(c.lead_id) });
  } catch (err) {
    sendJson(ctx.res, { error: t(err.message) }, 409);
  }
}

// ---------------------------------------------------------------------------
// Fernbedienung (geheimer Link, ohne Anmeldung, nur blaettern)
// ---------------------------------------------------------------------------
function withRemote(handler) {
  return (ctx) => {
    const client = showByRemote(ctx.params.token);
    return client ? handler(ctx, client) : sendJson(ctx.res, { error: t('Diese Fernbedienung ist abgelaufen. Bitte den Code am Computer neu scannen.') }, 404);
  };
}

function remoteState(c) {
  const state = stageState(c);
  const s = SCENES[state.scene];
  return {
    rev: state.rev, scene: state.scene, step: state.step, startedAt: state.startedAt, now: Date.now(), shop: state.shop.name, title: t(s.title), key: s.key, scenes: state.scenes.map((x) => x.title), steps: s.steps, last: Boolean(state.signed),
    ...notesFor(state), calc: state.calc, objections: objections(state),
  };
}

function remotePage(ctx) {
  const c = showByRemote(ctx.params.token);
  if (!c) return sendNotFound(ctx.res, 'Diese Fernbedienung ist abgelaufen. Bitte den Code am Computer neu scannen.');
  ctx.res.setHeader('X-Frame-Options', 'DENY');
  ctx.res.setHeader('Referrer-Policy', 'no-referrer');
  sendHtml(ctx.res, html`<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="robots" content="noindex, nofollow"><meta name="theme-color" content="#0d0719">
<title>Fernbedienung</title><link rel="stylesheet" href="/assets/admin.css"><link rel="stylesheet" href="/assets/show.css"></head>
<body class="fern">
<header><strong id="f-titel"></strong><time id="f-zeit">0:00</time></header>
<ol id="f-punkte" aria-label="Szenen"></ol>
<main><p id="f-sag"></p><p id="f-tipp"></p><div id="f-regler" hidden></div><details id="f-einwand"><summary>Wenn dein Gegenüber zögert</summary><dl></dl></details></main>
<footer><button type="button" data-tu="zurueck">Zurück</button><button type="button" data-tu="weiter">Weiter</button></footer>
${jsonScript('fern-daten', remoteState(c))}<script type="module" src="/assets/fern.js"></script>
</body></html>`);
}

function remoteAction(ctx, c) {
  const b = ctx.body || {};
  if (b.absagen !== undefined || b.preis !== undefined) setNumbers(c, b);
  else if (b.szene !== undefined) moveShow(c, { to: int(b.szene) });
  else moveShow(c, { dir: b.richtung === 'zurueck' ? -1 : 1 });
  sendJson(ctx.res, remoteState(c));
}

// ---------------------------------------------------------------------------
// Angebot ansehen und unterschreiben (Link oder QR-Code)
// ---------------------------------------------------------------------------
function signShell(ctx, title, body, status = 200) {
  ctx.res.setHeader('Referrer-Policy', 'no-referrer');
  sendHtml(ctx.res, html`<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="robots" content="noindex, nofollow">
<title>${title}</title><link rel="stylesheet" href="/assets/admin.css"><link rel="stylesheet" href="/assets/show.css"></head><body class="vertrag">${body}</body></html>`, status);
}

function quotePage(ctx, error = '') {
  const q = quoteByToken(ctx.params.token);
  if (!q) return sendNotFound(ctx.res, 'Dieses Angebot gibt es nicht (mehr).');
  const s = getSettings();
  const rec = quoteRecipient(q) || {};
  const items = quoteItems(q);
  const total = quoteTotals(items);
  const done = q.status === 'angenommen';
  const old = !done && q.valid_until && q.valid_until < nowInTz(s.default_timezone).date;
  // Angebote sind Vertragstexte und bleiben deshalb deutsch
  return inGerman(() => signShell(ctx, q.title, html`<main class="blatt angebot">
    <p class="an-von">${s.agency_name}</p><h1>${q.title}</h1><p class="an-nr">Nr. ${q.number}, gültig bis ${formatDateDE(q.valid_until)}</p>
    <ul class="an-liste">${items.map((i) => html`<li><div><strong>${i.name}</strong>${i.description ? html`<small>${i.description}</small>` : ''}</div><b>${money(i.price_cents * (i.qty || 1))}<small>${BILLING[i.billing]}</small></b></li>`)}</ul>
    <dl class="an-summe">${total.monthly ? html`<div><dt>Monatlich, monatlich kündbar</dt><dd>${money(total.monthly)}</dd></div>` : ''}${total.once ? html`<div><dt>Einmalig</dt><dd>${money(total.once)}</dd></div>` : ''}</dl>
    <p class="an-hinweis">${s.small_business === '1' ? smallBusinessNote(s) : 'Alle Preise zuzüglich der gesetzlichen Umsatzsteuer.'} Zahlbar binnen ${s.payment_terms_days} Tagen nach Rechnung.</p>
    ${done ? html`<div class="an-fertig"><h2>Unterschrieben</h2><p>${q.signed_name ? html`${q.signed_name}, ${formatDateDE(q.signed_at || q.decided_at)}` : 'Dieses Angebot ist angenommen.'}</p>${signature(q)}</div>`
      : old ? html`<div class="an-fertig"><h2>Abgelaufen</h2><p>Dieses Angebot ist nicht mehr gültig. Bitte melden Sie sich bei ${s.agency_name}${s.agency_phone ? html`, <a href="tel:${s.agency_phone}">${s.agency_phone}</a>` : ''}.</p></div>`
      : html`<form method="post" id="unterschrift" class="an-form">${error ? html`<p class="an-fehler" role="alert">${error}</p>` : ''}
        <label>Vor- und Nachname<input name="name" required minlength="3" autocomplete="name" value="${str(ctx.body?.name, 100) || rec.contact_person || ''}"></label>
        <div class="an-feld"><span>Unterschrift</span><div id="feld" class="feld"></div><button type="button" id="leeren">Löschen</button></div><input type="hidden" name="pfad">
        <label class="an-haken"><input type="checkbox" name="netz" value="1"><span>Beim Stadt-Netzwerk mitmachen: Freie Termine erscheinen gemeinsam mit anderen Betrieben, ohne Provision. Jederzeit abschaltbar.</span></label>
        <button class="btn primary">Kostenpflichtig beauftragen</button><p class="an-hinweis">Mit Ihrer Unterschrift nehmen Sie das Angebot im Namen von ${rec.name || 'Ihrem Betrieb'} an.</p></form><script type="module" src="/assets/angebot.js"></script>`}</main>`));
}

function quoteSign(ctx) {
  if (!rateLimit(`unterschrift:${clientIp(ctx.req)}`, 12, 60 * 60_000)) return signShell(ctx, 'Zu viele Versuche', html`<main class="blatt angebot"><h1>Zu viele Versuche</h1><p>Bitte warten Sie eine Stunde und versuchen Sie es dann noch einmal.</p></main>`, 429);
  const q = quoteByToken(ctx.params.token);
  if (!q) return sendNotFound(ctx.res, 'Dieses Angebot gibt es nicht (mehr).');
  const values = { name: str(ctx.body.name, 100), path: String(ctx.body.pfad || ''), netz: ctx.body.netz === '1' };
  let access;
  try {
    const demo = q.client_id && listShows().some((c) => c.id === q.client_id);
    if (demo) access = signShow(showClient(q.client_id), values);
    else {
      const first = !q.client_id;
      const { clientId } = signQuote(q.id, values);
      if (first) access = { clientId, ...createLogin(get('SELECT * FROM clients WHERE id = ?', clientId)) };
    }
  } catch (err) {
    if (/^(Bitte|Dieses|Diese)/.test(err.message)) return quotePage(ctx, err.message);
    throw err;
  }
  ctx.res.setHeader('Cache-Control', 'no-store');
  signShell(ctx, 'Vielen Dank', html`<main class="blatt angebot"><h1>Vielen Dank, das Angebot ist unterschrieben.</h1>
    ${access ? html`<p>Ihr Zugang ist sofort bereit. Bitte notieren Sie das Passwort, es wird nur einmal angezeigt.</p>
      <dl class="an-zugang"><div><dt>Benutzername</dt><dd>${access.username}</dd></div><div><dt>Passwort</dt><dd>${access.password}</dd></div></dl>
      <p><a class="btn primary" href="${linkBase(ctx.req)}/app/start/${createAppStart(access.clientId)}">Zu meiner App</a></p>` : html`<p>${getSettings().agency_name} schaltet die Leistungen frei und meldet sich bei Ihnen.</p>`}</main>`);
}

// ---------------------------------------------------------------------------
// Aufsteller fuer die Theke (A4, zwei Stueck A5 zum Ausschneiden)
// ---------------------------------------------------------------------------
const CALLS = ['Termin online buchen', 'Book online', 'Online randevu', 'Rezerviraj online'];

function standee(ctx) {
  const c = get('SELECT * FROM clients WHERE id = ?', int(ctx.params.id));
  if (!c) return redirectMsg(ctx.res, '/admin/kunden', 'Kunde nicht gefunden', 'err');
  const at = reachable();
  const url = `${at?.url || linkBase(ctx.req)}/b/${c.slug}`;
  const card = html`<article style="--m:${c.brand_color}"><span aria-hidden="true">${CATEGORY_ICONS[c.category] || '📍'}</span><h1>${c.name}</h1><p class="ruf">${CALLS[0]}</p>${raw(qrSvg(url, { label: t('Termin buchen') }))}<p>Kamera öffnen, Code scannen, Termin aussuchen. Rund um die Uhr.</p><small>${raw(CALLS.slice(1).join(' · '))}</small></article>`;
  sendHtml(ctx.res, html`<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>Aufsteller ${c.name}</title><link rel="stylesheet" href="/assets/show.css"></head><body class="aufsteller">
  <div class="druckleiste"><button onclick="window.print()">Drucken</button><a href="/admin/kunden/${c.id}">Zum Kunden</a>${at && at.kind !== 'domain' ? html`<strong>Achtung: Diese Adresse gilt nur vorübergehend. Den Aufsteller erst drucken, wenn die eigene Domain läuft.</strong>` : at ? '' : html`<strong>Achtung: Diese Adresse funktioniert nur auf diesem Computer. Den Aufsteller erst drucken, wenn das Cockpit online ist.</strong>`}</div>
  <main>${card}${card}</main></body></html>`);
}
