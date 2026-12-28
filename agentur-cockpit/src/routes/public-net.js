// Seiten fuer die Kundschaft der Betriebe:
//  /retten/:token      frei gewordenen Termin mit einem Klick zusagen (Link aus der Nachricht)
//  /warteliste/:token  Eintrag ansehen und austragen
//  /heute              Stadt-Netzwerk: was ist heute noch frei? Blitz-Termine und Kombi-Termine
// Niemand braucht ein Konto. Alles ist auf Handys ausgelegt.
import { config } from '../config.js';
import { get } from '../db.js';
import { getSessionId } from '../lib/auth.js';
import { addDays, diffDays, formatDateDE, isDateString, nowInTz, toMinutes } from '../lib/dates.js';
import { html, money, raw } from '../lib/html.js';
import { clientIp, int, rateLimit, redirect, send, sendErrorPage, sendHtml, sendJson, sendNotFound, str } from '../lib/http.js';
import { inGerman, lang, t, tr } from '../lib/i18n.js';
import { linkBase } from '../lib/lan.js';
import { BookingError, cancelUrl, createBooking } from '../services/bookings.js';
import { cityFile } from '../services/city.js';
import { customerEvent } from '../services/ics.js';
import { CATEGORIES } from '../services/leadfinder.js';
import { CATEGORY_ICONS, bookCombo, comboLinks, dayFeed, dayFull, heuteEnabled, netClients, netName, netShop, planCombo } from '../services/network.js';
import { bookBlitz, claimOffer, joinWaitlist, leaveWaitlist, offerByToken, offerDeadline, rangeLabel, waitlistEntry } from '../services/retter.js';
import { getSettings } from '../settings.js';
import { langMenu } from '../views/langmenu.js';
import { bookingAnswer, dayWord, languageLinks } from './public.js';

export function registerPublicNet(r) {
  r.get('/retten/:token', offerPage);
  r.post('/retten/:token', offerClaim);
  r.get('/api/retten/:token', offerState);
  r.get('/warteliste/:token', waitlistPage);
  r.post('/warteliste/:token', waitlistLeave);
  r.get('/termin/:token.ics', bookingCalendar);
  r.get('/heute', heutePage);
  r.get('/heute/datenschutz', (ctx) => inGerman(() => heutePrivacy(ctx)));
  r.get('/heute.webmanifest', heuteManifest);
  r.get('/api/heute', heuteData);
  r.get('/api/heute/stadt', heuteCity);
  r.post('/api/heute/buchen', heuteBook);
  r.post('/api/heute/plan', heutePlan);
  r.post('/api/heute/kombi', heuteCombo);
  r.post('/api/heute/warteliste', heuteWait);
}

const jsonScript = (id, data) => raw(`<script type="application/json" id="${id}">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`);

export function netShell({ title, body, description = '', robots = 'noindex', head = '', cls = '', accent = '', menu = '' }) {
  const color = /^#[0-9a-f]{6}$/i.test(accent) ? accent : '';
  return html`<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title}</title>${description ? html`<meta name="description" content="${description}">` : ''}
<meta name="robots" content="${robots}"><meta name="theme-color" content="#120a26"><meta name="color-scheme" content="dark">
<link rel="stylesheet" href="/assets/netz.css">${head}
</head><body class="nz ${cls}" ${color ? raw(`style="--farbe:${color}"`) : ''}>
${menu}${body}
</body></html>`;
}

const tooMany = (ctx) => sendErrorPage(ctx.res, 429, 'Zu viele Anfragen', 'Es gab zu viele Anfragen in kurzer Zeit. Bitte warten Sie einen Moment und laden Sie die Seite dann neu.');
const place = (c) => [c.street, [c.postcode, c.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
const routeUrl = (c) => `https://www.openstreetmap.org/search?query=${encodeURIComponent(place(c))}`;

// ---------------------------------------------------------------------------
// Zusagen
// ---------------------------------------------------------------------------
function ticket({ shop, date, start, end, service, price, oldPrice = null, extra = '', stamp = '' }) {
  const day = formatDateDE(date, { weekday: true });
  return html`<article class="tk gross">
    <div class="tk-zeit"><small>${day.split(',')[0]}</small><strong>${start}</strong><small>${day.slice(-10, -4)}</small></div>
    <div class="tk-was"><h2>${service}</h2><p>${shop}</p><p class="tk-info">${end ? html`bis ${end} Uhr` : ''}${price !== null && price !== undefined ? html` · ${oldPrice && oldPrice > price ? html`<s>${money(oldPrice)}</s> ` : ''}<b>${price === 0 ? 'kostenlos' : money(price)}</b>` : ''}${extra ? html`<br>${extra}` : ''}</p></div>
    ${stamp ? html`<span class="tk-stempel">${stamp}</span>` : ''}</article>`;
}

function offerPage(ctx) {
  if (!rateLimit(`angebot:${clientIp(ctx.req)}`, 60, 60_000)) return tooMany(ctx);
  const o = offerByToken(ctx.params.token);
  if (!o) return sendNotFound(ctx.res, 'Dieses Angebot gibt es nicht mehr.');
  const { client, service, offer, gap, entry, state } = o;
  const error = str(ctx.query.get('err'), 200);
  const endMin = toMinutes(offer.start) + service.duration_min;
  const end = `${String(Math.floor(endMin / 60)).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`;
  const card = (stamp = '') => ticket({ shop: client.name, date: gap.date, start: offer.start, end, service: service.name, price: service.price_cents, stamp });
  let body;
  if (state === 'gebucht') {
    const b = o.booking || {};
    body = html`<p class="nz-marke ok">Geschafft</p><h1>Der Termin gehört Ihnen!</h1>${card('Gebucht')}
      <p class="nz-text">${entry.email ? html`Die Bestätigung ist per E-Mail unterwegs.` : ''} ${t`${client.name} freut sich auf Sie.`}</p>
      <div class="nz-knoepfe"><a class="kn" href="/termin/${b.cancel_token}.ics">In den Kalender</a><a class="kn leise" href="${routeUrl(client)}" target="_blank" rel="noopener">Route</a></div>
      <p class="nz-klein"><a href="/storno/${b.cancel_token}">Doch keine Zeit? Hier absagen</a></p>
      ${ctx.query.get('neu') === '1' ? raw('<script type="module">import { konfetti } from "/assets/netz.js"; konfetti();</script>') : ''}`;
  } else if (state === 'offen') {
    const until = offerDeadline(gap, offer.start, o.cfg);
    body = html`<p class="nz-marke"><i></i>Gerade frei geworden</p><h1>Möchten Sie diesen Termin?</h1>${card()}
      ${error ? html`<p class="nz-fehler" role="alert">${error}</p>` : ''}
      <form method="post" class="nz-form">
        ${o.later ? html`<label class="nz-haken"><input type="checkbox" name="freigeben" value="1" checked><span>Meinen späteren Termin am <b>${formatDateDE(o.later.date, { weekday: true })}, ${o.later.start} Uhr</b> dafür freigeben</span></label>` : ''}
        <button class="kn voll">Ja, ich nehme ihn</button></form>
      <p class="nz-frist" data-min="${o.left}">Zusagen möglich bis <b>${dayWord(until.date, nowInTz(client.timezone).date)}, ${until.time} Uhr</b></p>
      <p class="nz-klein">Gebucht wird für ${entry.name}. Wer zuerst zusagt, bekommt den Termin.<br>Passt nicht? Einfach schließen – Sie bleiben auf der <a href="/warteliste/${entry.token}">Warteliste</a>.</p>
      ${raw(`<script type="module">import { wacheAngebot } from "/assets/netz.js"; wacheAngebot(${JSON.stringify(offer.token)});</script>`)}`;
  } else {
    const late = state === 'vorbei';
    body = html`<p class="nz-marke grau">${late ? 'Zeit abgelaufen' : 'Schon vergeben'}</p><h1>${late ? 'Dieser Termin ist vorbei' : 'Jemand war schneller'}</h1>${card(late ? 'Vorbei' : 'Vergeben')}
      <p class="nz-text">${entry.status === 'wartet' ? 'Sie bleiben auf der Warteliste. Beim nächsten freien Termin melden wir uns sofort.' : 'Schauen Sie gerne nach einer anderen Zeit.'}</p>
      <div class="nz-knoepfe"><a class="kn" href="/b/${client.slug}#buchen">Andere Zeiten ansehen</a></div>`;
  }
  sendHtml(ctx.res, netShell({ title: t`${client.name} – Termin frei`, cls: 'mitte', accent: client.brand_color, menu: langMenu(`/retten/${offer.token}`), body: html`<main class="nz-karte">${body}</main>` }));
}

function offerState(ctx) {
  if (!rateLimit(`angebot-status:${clientIp(ctx.req)}`, 120, 60_000)) return sendJson(ctx.res, { state: 'offen' }, 429);
  const o = offerByToken(ctx.params.token);
  sendJson(ctx.res, { state: o?.state || 'weg' }, o ? 200 : 404);
}

function offerClaim(ctx) {
  if (!rateLimit(`zusage:${clientIp(ctx.req)}`, 20, 60 * 60_000)) return tooMany(ctx);
  const url = `/retten/${encodeURIComponent(ctx.params.token)}`;
  try {
    claimOffer(ctx.params.token, { releaseLater: ctx.body.freigeben === '1' });
    redirect(ctx.res, `${url}?neu=1`);
  } catch (err) {
    if (!(err instanceof BookingError)) throw err;
    redirect(ctx.res, `${url}?err=${encodeURIComponent(err.message)}`);
  }
}

function waitlistPage(ctx) {
  const w = waitlistEntry(ctx.params.token);
  if (!w) return sendNotFound(ctx.res, 'Dieser Eintrag ist nicht (mehr) vorhanden.');
  const client = get('SELECT * FROM clients WHERE id = ?', w.client_id);
  const waiting = w.status === 'wartet';
  const text = { wartet: t`Sie stehen auf der Warteliste`, gebucht: t`Sie haben einen Termin bekommen`, ausgetragen: t`Sie sind ausgetragen`, abgelaufen: t`Ihr Zeitraum ist abgelaufen` }[w.status];
  sendHtml(ctx.res, netShell({
    title: t`Warteliste – ${client.name}`,
    cls: 'mitte',
    menu: langMenu(`/warteliste/${w.token}`),
    accent: client.brand_color,
    body: html`<main class="nz-karte"><p class="nz-marke ${waiting ? '' : 'grau'}">${waiting ? html`<i></i>` : ''}Warteliste</p><h1>${text}</h1>
      <p class="nz-text"><b>${w.service_name}</b><br>${client.name}<br>${rangeLabel(w)}</p>
      ${waiting ? html`<p class="nz-text">Wird etwas frei, bekommen Sie sofort eine Nachricht mit einem Link. Ein Klick genügt.</p>
        <form method="post"><button class="kn leise">Austragen</button></form>` : html`<div class="nz-knoepfe"><a class="kn" href="/b/${client.slug}#buchen">Termin buchen</a></div>`}</main>`,
  }));
}

function waitlistLeave(ctx) {
  const w = waitlistEntry(ctx.params.token);
  if (!w) return sendNotFound(ctx.res, 'Dieser Eintrag ist nicht (mehr) vorhanden.');
  leaveWaitlist(w);
  redirect(ctx.res, `/warteliste/${encodeURIComponent(ctx.params.token)}`);
}

function bookingCalendar(ctx) {
  const b = get('SELECT * FROM bookings WHERE cancel_token = ? AND anonymized = 0', ctx.params.token);
  if (!b) return sendNotFound(ctx.res);
  const client = get('SELECT * FROM clients WHERE id = ?', b.client_id);
  let host = 'agentur-cockpit';
  try {
    host = new URL(config.baseUrl).hostname;
  } catch {
    /* Standard */
  }
  send(ctx.res, 200, customerEvent(client, b, { cancelUrl: cancelUrl(b), host }), {
    'Content-Type': 'text/calendar; charset=utf-8',
    'Content-Disposition': 'attachment; filename="termin.ics"',
    'Cache-Control': 'no-store',
  });
}

// ---------------------------------------------------------------------------
// Heute frei
// ---------------------------------------------------------------------------
/** Oeffentlich nur, wenn eingeschaltet. Eingeloggt gibt es immer die Vorschau (mit ?demo=1 auch die Vorfuehr-Betriebe). */
function access(ctx) {
  const admin = Boolean(getSessionId(ctx.req));
  return { ok: heuteEnabled() || admin, demo: admin && ctx.query.get('demo') === '1', preview: !heuteEnabled() };
}

function town(shops) {
  const s = getSettings();
  if (s.heute_ort) return s.heute_ort;
  const count = {};
  for (const c of shops) if (c.city) count[c.city] = (count[c.city] || 0) + 1;
  return Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0] || s.agency_city || t`Ihrer Stadt`;
}

/** Leistungen und Branche in der Sprache der Seite; Namen von Betrieben bleiben, wie sie sind */
const inWords = (shop) => (lang() === 'de' ? shop : { ...shop, label: tr(shop.label), services: shop.services.map((s) => ({ ...s, name: tr(s.name) })) });

function feed(ctx, date, demo) {
  const today = nowInTz(getSettings().default_timezone);
  const shops = dayFeed(date, { demo }).map((s) => ({
    ...inWords(s),
    blitz: s.blitz.map((b) => ({ ...inWords({ ...b, label: '' }), left: diffDays(b.date, today.date) * 1440 + toMinutes(b.services[0].best) - today.minutes })),
  }));
  return { date, day: dayWord(date, today.date), now: today.time, shops, full: dayFull(date, { demo }).map(inWords) };
}

function heutePage(ctx) {
  if (!rateLimit(`heute:${clientIp(ctx.req)}`, 60, 60_000)) return tooMany(ctx);
  const a = access(ctx);
  if (!a.ok) return sendNotFound(ctx.res);
  const s = getSettings();
  const today = nowInTz(s.default_timezone).date;
  const all = netClients({ demo: a.demo });
  const ort = town(all);
  const wanted = ctx.query.get('tag');
  let date = isDateString(wanted) && wanted >= today && wanted <= addDays(today, 13) ? wanted : '';
  const free = (d) => dayFeed(d, { demo: a.demo }).length > 0;
  // Abends ist heute oft nichts mehr zu holen: dann gleich den naechsten Tag zeigen, an dem etwas frei ist
  const late = !date && !free(today);
  if (!date) date = Array.from({ length: 7 }, (_, i) => addDays(today, i)).find(free) || today;
  const data = {
    ...feed(ctx, date, a.demo),
    late: late && date !== today,
    ort,
    demo: a.demo,
    days: Array.from({ length: 7 }, (_, i) => ({ date: addDays(today, i), label: dayWord(addDays(today, i), today).replace(/,.*$/, '') })),
    categories: [...new Set(all.map((c) => c.category))].filter((c) => CATEGORIES[c]).map((c) => ({ key: c, icon: CATEGORY_ICONS[c], label: tr(CATEGORIES[c].label).split(/ [/(]/)[0] })),
    open: ctx.query.get('shop') ? { slug: str(ctx.query.get('shop'), 60), service: int(ctx.query.get('service'), 0), start: str(ctx.query.get('start'), 5) } : null,
  };
  const name = netName(s);
  sendHtml(ctx.res, netShell({
    title: `${t`Heute noch frei in ${ort}`} – ${name}`,
    description: t`Freie Termine heute in ${ort}: Friseur, Kosmetik, Werkstatt und mehr. Direkt online buchen, ohne Anmeldung.`,
    menu: langMenu('/heute'),
    robots: a.preview ? 'noindex' : 'index, follow',
    cls: 'stadt',
    head: html`<link rel="manifest" href="/heute.webmanifest"><link rel="apple-touch-icon" href="/icons/cockpit-180.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Heute frei"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta property="og:title" content="${t`Heute noch frei in ${ort}`}">${a.preview ? '' : languageLinks(`${config.baseUrl}/heute`)}`,
    body: html`${a.preview ? html`<p class="nz-vorschau">Vorschau – nur du siehst diese Seite. <a href="/admin/einstellungen#heute">Freischalten</a></p>` : ''}
<header class="st-kopf"><canvas id="stadt" aria-hidden="true"></canvas><div class="st-schleier"></div>
  <div class="st-oben"><strong>${name}</strong><span class="st-live"><i></i><time id="uhr">${data.now}</time></span></div>
  <div class="st-titel"><h1><span id="tagwort">${data.day}</span> <span>noch frei<br>in ${ort}</span></h1><p id="zahl"></p></div>
  <small class="st-quelle"><a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></small></header>
<main class="st-main">
  <nav class="st-tage" id="tage" aria-label="Tag"></nav>
  <nav class="st-arten" id="arten" aria-label="Branche"></nav>
  <section id="blitz" class="st-blitz" hidden><h2>Gerade frei geworden</h2><div class="st-liste"></div></section>
  <section id="frei"><h2>Freie Zeiten</h2><div class="st-liste"></div></section>
  <section id="voll" class="st-voll" hidden><h2>Schon vollgebucht</h2><div class="st-liste"></div></section>
  <section id="kombi" class="st-kombi" hidden><h2>Mehrere Termine, ein Weg</h2><p class="nz-text">Auto in die Werkstatt, währenddessen zum Friseur? Wählen Sie, was ansteht – wir legen alles so, dass Sie möglichst wenig Zeit verlieren.</p><form class="nz-form" id="planer"></form><div id="plaene" aria-live="polite"></div></section>
</main>
<dialog id="blatt" class="blatt" aria-label="Termin buchen"></dialog>
<footer class="nz-fuss"><p>Ohne Anmeldung, ohne Provision. Sie buchen direkt beim Betrieb.</p><p><a href="/agentur/impressum">Impressum</a> · <a href="/heute/datenschutz">Datenschutz</a> · <a href="/agentur">Für Betriebe</a></p></footer>
<noscript><p class="nz-text">Bitte schalten Sie JavaScript ein, um freie Termine zu sehen.</p></noscript>
${jsonScript('daten', data)}<script type="module" src="/assets/heute.js"></script>`,
  }));
}

const json = (ctx, data, status = 200) => sendJson(ctx.res, data.error ? { ...data, error: tr(data.error) } : data, status);
/** Vorschlaege und Plaene: Leistung in der Sprache der Seite */
const named = (list) => list.map((x) => ({ ...x, service: tr(x.service) }));

function heuteData(ctx) {
  if (!rateLimit(`heute-daten:${clientIp(ctx.req)}`, 120, 60_000)) return json(ctx, { error: 'Zu viele Anfragen – bitte kurz warten.' }, 429);
  const a = access(ctx);
  if (!a.ok) return json(ctx, { error: 'Nicht verfügbar' }, 404);
  const today = nowInTz(getSettings().default_timezone).date;
  const date = ctx.query.get('tag');
  json(ctx, feed(ctx, isDateString(date) && date >= today && date <= addDays(today, 13) ? date : today, a.demo));
}

async function heuteCity(ctx) {
  // Haeuser und Strassen sind oeffentliche Kartendaten. Ohne Freigabe (z. B. auf der Anmeldeseite) wird aber nie etwas nachgeladen.
  const file = await cityFile({ load: access(ctx).ok });
  if (!file) return json(ctx, { error: 'Keine Stadtdaten' }, 503);
  send(ctx.res, 200, file.data, { 'Content-Type': 'application/octet-stream', 'Content-Encoding': 'gzip', 'Cache-Control': 'public, max-age=86400', ETag: file.etag });
}

/** Gemeinsame Pruefungen fuer Buchungen im Netzwerk. */
function netForm(ctx, action) {
  const a = access(ctx);
  if (!a.ok) return json(ctx, { error: 'Nicht verfügbar' }, 404);
  if (!rateLimit(`netz-buchen:${clientIp(ctx.req)}`, 12, 60 * 60_000)) return json(ctx, { error: 'Zu viele Anfragen – bitte kurz warten.' }, 429);
  const b = ctx.body || {};
  if (b.website) return json(ctx, { error: 'Abgelehnt' }, 400); // Honeypot
  if (!b.consent) return json(ctx, { error: 'Bitte der Datenverarbeitung zustimmen.' }, 400);
  try {
    json(ctx, action(b, a));
  } catch (err) {
    if (err instanceof BookingError) return json(ctx, { error: err.message, taken: err.taken }, 409);
    throw err;
  }
}

function heuteBook(ctx) {
  netForm(ctx, (b, a) => {
    const client = netShop(b.slug, { demo: a.demo });
    if (!client) throw new BookingError('Dieser Betrieb ist gerade nicht online buchbar.');
    const booking = b.gap_id ? bookBlitz(client, b) : createBooking(client, b, { source: 'heute' });
    return { ...bookingAnswer(booking, linkBase(ctx.req)), shop: client.name, calendar: `/termin/${booking.cancel_token}.ics`, route: routeUrl(client), combo: named(comboLinks(client, booking)) };
  });
}

function heutePlan(ctx) {
  const a = access(ctx);
  if (!a.ok) return json(ctx, { error: 'Nicht verfügbar' }, 404);
  if (!rateLimit(`plan:${clientIp(ctx.req)}`, 60, 60_000)) return json(ctx, { error: 'Zu viele Anfragen – bitte kurz warten.' }, 429);
  try {
    json(ctx, { plans: planCombo(str(ctx.body.date, 10), ctx.body.picks, { demo: a.demo }).map((p) => ({ ...p, steps: named(p.steps) })) });
  } catch (err) {
    if (err instanceof BookingError) return json(ctx, { error: err.message }, 409);
    throw err;
  }
}

function heuteCombo(ctx) {
  netForm(ctx, (b, a) => ({
    ok: true,
    bookings: bookCombo(b, { demo: a.demo }).map(({ client, booking }) => ({ shop: client.name, ...bookingAnswer(booking, linkBase(ctx.req)).booking, calendar: `/termin/${booking.cancel_token}.ics` })),
  }));
}

function heuteWait(ctx) {
  netForm(ctx, (b, a) => {
    const client = netShop(b.slug, { demo: a.demo });
    if (!client) throw new BookingError('Dieser Betrieb ist gerade nicht online buchbar.');
    const today = nowInTz(client.timezone).date;
    const from = isDateString(b.date) && b.date > today ? b.date : today;
    const entry = joinWaitlist(client, { ...b, date_from: from, date_to: addDays(from, int(b.days, 0, { min: 0, max: 60 })) });
    return { ok: true, service: tr(entry.service_name), range: rangeLabel(entry), mail: Boolean(entry.email) };
  });
}

function heuteManifest(ctx) {
  if (!access(ctx).ok) return sendNotFound(ctx.res);
  const s = getSettings();
  const data = {
    id: '/heute',
    name: `Heute frei – ${s.agency_name}`,
    short_name: 'Heute frei',
    description: t('Freie Termine in der Stadt, direkt buchbar.'),
    lang: lang(),
    start_url: '/heute',
    scope: '/',
    display: 'standalone',
    background_color: '#120a26',
    theme_color: '#120a26',
    icons: [192, 512].map((size) => ({ src: `/icons/cockpit-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'any' })),
  };
  send(ctx.res, 200, JSON.stringify(data), { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'no-cache' });
}

function heutePrivacy(ctx) {
  if (!access(ctx).ok) return sendNotFound(ctx.res);
  const s = getSettings();
  sendHtml(ctx.res, netShell({
    title: `Datenschutz – ${netName(s)}`,
    cls: 'text',
    body: html`<main class="nz-prosa"><p><a href="/heute">← Zurück</a></p><h1>Datenschutz bei „Heute frei“</h1>
    <h2>Wer ist verantwortlich?</h2>
    <p>Diese Seite betreibt ${s.agency_name}, ${s.agency_street}, ${s.agency_postcode} ${s.agency_city}${s.agency_email ? `, ${s.agency_email}` : ''}. Für Ihren Termin ist der Betrieb verantwortlich, bei dem Sie buchen. ${s.agency_name} verarbeitet die Daten in dessen Auftrag (Art. 28 DSGVO).</p>
    <h2>Nur ansehen</h2><p>Zum Ansehen freier Zeiten brauchen Sie kein Konto. Es gibt keine Werbe- oder Tracking-Cookies. Die Stadtansicht wird von unserem eigenen Server geladen; an Kartendienste werden keine Daten von Ihnen übertragen.</p>
    <h2>Buchen</h2><p>Bei einer Buchung verarbeiten wir Name, Telefonnummer, freiwillig E-Mail-Adresse und Anmerkung sowie den Termin, um ihn durchzuführen (Art. 6 Abs. 1 lit. b DSGVO). Die Angaben bekommt nur der gebuchte Betrieb.</p>
    <h2>Mehrere Termine auf einmal</h2><p>Buchen Sie mehrere Termine zusammen, bekommt jeder Betrieb nur seinen eigenen Termin. Kein Betrieb erfährt, bei wem Sie noch gebucht haben.</p>
    <h2>Speicherdauer</h2><p>Ihre Angaben werden spätestens ${s.retention_days} Tage nach dem Termin automatisch anonymisiert.</p>
    <h2>Ihre Rechte</h2><p>Sie haben das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung, Datenübertragbarkeit und Widerspruch sowie auf Beschwerde bei einer Datenschutz-Aufsichtsbehörde.</p></main>`,
  }));
}
