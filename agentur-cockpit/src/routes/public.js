import { config } from '../config.js';
import { all, get, isDemoClient, logEvent } from '../db.js';
import { WEEKDAY_LABELS, WEEKDAY_ORDER, addDays, diffDays, formatDateDE, formatDayShort, isDateString, nowInTz } from '../lib/dates.js';
import { html, money, raw, textToHtml } from '../lib/html.js';
import { clientIp, CORS_HEADERS, int, rateLimit, readBody, send, sendErrorPage, sendHtml, sendJson, sendNotFound, str } from '../lib/http.js';
import { LANGS, inGerman, lang, t, tr } from '../lib/i18n.js';
import { linkBase } from '../lib/lan.js';
import { aiEnabled, aiKind, answerQuestion } from '../services/ai.js';
import { serviceState } from '../services/billing.js';
import { BookingError, bookingsInRange, bookingsOnDate, cancelBooking, cancelUrl, createBooking } from '../services/bookings.js';
import { clientServices, hoursSummary } from '../services/clients.js';
import { buildCalendar } from '../services/ics.js';
import { CATEGORIES } from '../services/leadfinder.js';
import { track } from '../services/automations.js';
import { clientMeta } from '../services/catalog.js';
import { blitzOffers, bookBlitz, joinWaitlist, rangeLabel, retterConfig } from '../services/retter.js';
import { handleStripeEvent, verifyStripeSignature } from '../services/stripe.js';
import { comboLinks } from '../services/network.js';
import { availableSlots, parseHoursJson, upcomingDays } from '../services/slots.js';
import { getSettings } from '../settings.js';
import { langMenu } from '../views/langmenu.js';
import { browserTexts } from './words.js';

export function registerPublic(r) {
  r.options('/api/w/*', (ctx) => send(ctx.res, 204, '', CORS_HEADERS));
  r.get('/api/w/:key/config', widgetConfig);
  r.get('/api/w/:key/tage', widgetDays);
  r.get('/api/w/:key/slots', widgetSlots);
  r.post('/api/w/:key/buchen', widgetBook);
  r.post('/api/w/:key/blitz', widgetBlitz);
  r.post('/api/w/:key/warteliste', widgetWaitlist);
  r.post('/api/w/:key/frage', widgetQuestion);
  r.get('/b/:slug', bookingPage);
  // Rechtstexte gelten in der deutschen Fassung
  r.get('/b/:slug/impressum', (ctx) => inGerman(() => imprintPage(ctx)));
  r.get('/b/:slug/datenschutz', (ctx) => inGerman(() => privacyPage(ctx)));
  r.get('/storno/:token', cancelPage);
  r.post('/storno/:token', cancelConfirm);
  r.get('/kalender/:token.ics', calendarFeed);
  r.post('/webhooks/stripe', stripeWebhook);
  r.get('/health', (ctx) => sendJson(ctx.res, { ok: true, app: 'agentur-cockpit' }));
}

const json = (ctx, data, status = 200) => sendJson(ctx.res, data.error ? { ...data, error: tr(data.error) } : data, status, CORS_HEADERS);

function clientByKey(key) {
  return get('SELECT * FROM clients WHERE bot_key = ?', String(key));
}

function address(c) {
  return [c.street, [c.postcode, c.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
}

function limited(ctx, name, limit, windowMs) {
  if (rateLimit(`${name}:${clientIp(ctx.req)}`, limit, windowMs)) return false;
  json(ctx, { error: 'Zu viele Anfragen – bitte kurz warten.' }, 429);
  return true;
}

/** Laedt Kunde + aktive Leistung; antwortet selbst mit Fehler, wenn nicht moeglich. */
function loadForBooking(ctx) {
  const client = clientByKey(ctx.params.key);
  if (!client) {
    json(ctx, { error: 'Unbekannt' }, 404);
    return null;
  }
  if (!serviceState(client).running) {
    json(ctx, { active: false, error: 'Online-Buchung derzeit nicht verfügbar.' }, 403);
    return null;
  }
  return client;
}

function widgetConfig(ctx) {
  if (limited(ctx, 'cfg', 120, 60_000)) return;
  const client = clientByKey(ctx.params.key);
  if (!client) return json(ctx, { active: false }, 404);
  const st = serviceState(client);
  // Sprache des Assistenten: seine Texte kommen gleich mit
  const words = { lang: lang(), rtl: Boolean(LANGS[lang()].rtl), langs: Object.entries(LANGS).map(([code, l]) => [code, l.name]), texts: browserTexts('widget') };
  if (!st.running) return json(ctx, { active: false, name: client.name, phone: client.phone || null, ...words });
  const s = getSettings();
  const services = clientServices(client.id, { onlyActive: true });
  const base = linkBase(ctx.req);
  json(ctx, {
    active: true,
    ...words,
    demo: st.status === 'test',
    name: client.name,
    phone: client.phone || null,
    address: address(client),
    color: client.brand_color,
    greeting: client.greeting ? tr(client.greeting) : t`Hallo! Willkommen bei ${client.name}.`,
    hours: hoursSummary(client),
    services: services.map((sv) => ({ id: sv.id, name: tr(sv.name), duration: sv.duration_min, price: sv.price_cents, description: sv.description || '' })),
    privacyUrl: client.privacy_url || `${base}/b/${client.slug}/datenschutz`,
    pageUrl: `${base}/b/${client.slug}`,
    branding: s.widget_branding === '1' ? { name: s.agency_name, url: s.agency_website || null } : null,
    ai: aiEnabled(),
    waitlist: retterConfig(client).on,
    blitz: blitzForWidget(client),
  });
}

/** "Heute", "Morgen" oder "Do, 17.12." */
export function dayWord(date, today) {
  const d = diffDays(date, today);
  return d === 0 ? t`Heute` : d === 1 ? t`Morgen` : formatDateDE(date, { weekday: true }).slice(0, -4);
}

/** Kurzfristig frei gewordene Termine – je Luecke die passendste Leistung. */
function blitzForWidget(client) {
  const today = nowInTz(client.timezone).date;
  return blitzOffers(client, { limit: 3 }).map((b) => {
    const s = b.services[0];
    return { gap: b.gapId, date: b.date, label: formatDateDE(b.date, { weekday: true }), day: dayWord(b.date, today), start: s.best, service: s.id, name: tr(s.name), duration: s.duration, price: s.price, blitzPrice: s.blitzPrice, extra: b.extra };
  });
}

function findService(client, id) {
  return get('SELECT * FROM services WHERE id = ? AND client_id = ? AND active = 1', Number(id), client.id);
}

function widgetDays(ctx) {
  if (limited(ctx, 'days', 120, 60_000)) return;
  const client = loadForBooking(ctx);
  if (!client) return;
  const service = findService(client, ctx.query.get('service'));
  if (!service) return json(ctx, { error: 'Leistung nicht gefunden' }, 404);
  const now = nowInTz(client.timezone);
  const map = bookingsInRange(client.id, now.date, addDays(now.date, client.max_days_ahead));
  const days = upcomingDays(client, service, map, now).map((d) => ({ ...d, label: formatDayShort(d.date) }));
  json(ctx, { days });
}

function widgetSlots(ctx) {
  if (limited(ctx, 'slots', 120, 60_000)) return;
  const client = loadForBooking(ctx);
  if (!client) return;
  const service = findService(client, ctx.query.get('service'));
  const date = ctx.query.get('date');
  if (!service || !isDateString(date)) return json(ctx, { error: 'Ungültige Anfrage' }, 400);
  const slots = availableSlots(client, service, date, bookingsOnDate(client.id, date), nowInTz(client.timezone));
  json(ctx, { date, label: formatDateDE(date, { weekday: true }), slots });
}

export const bookingAnswer = (booking, base) => ({
  ok: true,
  booking: {
    service: tr(booking.service_name),
    date: booking.date,
    label: formatDateDE(booking.date, { weekday: true }),
    start: booking.start,
    end: booking.end,
    cancelUrl: cancelUrl(booking, base),
  },
});

/** Gemeinsame Pruefungen fuer Formulare des Assistenten: Spam-Falle, Zustimmung, verstaendliche Fehler. */
function widgetForm(ctx, action) {
  const client = loadForBooking(ctx);
  if (!client || limited(ctx, 'book', isDemoClient(client.id) ? 120 : 10, 60 * 60_000)) return;
  const b = ctx.body || {};
  if (b.website) return json(ctx, { error: 'Abgelehnt' }, 400); // Honeypot gegen Spam-Bots
  if (!b.consent) return json(ctx, { error: 'Bitte der Datenverarbeitung zustimmen.' }, 400);
  try {
    json(ctx, action(client, b));
  } catch (err) {
    if (err instanceof BookingError) return json(ctx, { error: err.message, taken: err.taken }, 409);
    throw err;
  }
}

/** Antwort samt passender freier Termine in der Naehe (nur wenn der Betrieb im Stadt-Netzwerk mitmacht). */
const withCombo = (ctx, client, booking) => ({ ...bookingAnswer(booking, linkBase(ctx.req)), combo: comboLinks(client, booking).map((c) => ({ ...c, service: tr(c.service) })) });

function widgetBook(ctx) {
  widgetForm(ctx, (client, b) => withCombo(ctx, client, createBooking(client, b, { source: b.source === 'seite' ? 'seite' : 'widget' })));
}

function widgetBlitz(ctx) {
  widgetForm(ctx, (client, b) => withCombo(ctx, client, bookBlitz(client, b)));
}

function widgetWaitlist(ctx) {
  widgetForm(ctx, (client, b) => {
    const today = nowInTz(client.timezone).date;
    const entry = joinWaitlist(client, { ...b, date_from: today, date_to: addDays(today, int(b.days, 14, { min: 1, max: 90 })) });
    return { ok: true, service: tr(entry.service_name), range: rangeLabel(entry), mail: Boolean(entry.email) };
  });
}

async function widgetQuestion(ctx) {
  if (limited(ctx, 'ask', 20, 60 * 60_000)) return;
  const client = loadForBooking(ctx);
  if (!client) return;
  const question = str(ctx.body?.question, 500);
  if (!question) return json(ctx, { error: 'Leere Frage' }, 400);
  const answer = await answerQuestion(question, client, clientServices(client.id, { onlyActive: true }), hoursSummary(client));
  json(ctx, { answer });
}

// ---------------------------------------------------------------------------
// Buchungsseite (Mini-Website fuer den Kunden)
// ---------------------------------------------------------------------------
function publicShell(client, { title, body, robots = 'index', cls = '', menu = '', head = '' }) {
  const color = /^#[0-9a-f]{6}$/i.test(client.brand_color || '') ? client.brand_color : '#4f46e5';
  return html`<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${`${client.name}${client.city ? `, ${client.city}` : ''} – ${t`Termin online buchen`}`}">
<meta name="robots" content="${robots}">
<meta property="og:title" content="${title}">
<link rel="stylesheet" href="/assets/public.css">${head}
</head><body class="${cls}" style="--brand:${color}">
${menu}${body}
<footer class="pfoot">
  <a href="/b/${client.slug}">Start</a> · <a href="/b/${client.slug}/impressum">Impressum</a> · <a href="${client.privacy_url || `/b/${client.slug}/datenschutz`}">Datenschutz</a>
</footer>
</body></html>`;
}

/** Suchmaschinen zeigen jeder Person die Seite in ihrer Sprache */
export const languageLinks = (url) => raw(Object.keys(LANGS).map((code) => `<link rel="alternate" hreflang="${code}" href="${url}?lang=${code}">`).join(''));

function bookingPage(ctx) {
  const client = get('SELECT * FROM clients WHERE slug = ?', ctx.params.slug);
  if (!client) return sendNotFound(ctx.res);
  const st = serviceState(client);
  const services = clientServices(client.id, { onlyActive: true });
  const hours = parseHoursJson(client.opening_hours_json);
  const addr = address(client);
  const mapsUrl = addr ? `https://www.openstreetmap.org/search?query=${encodeURIComponent(addr)}` : null;

  if (!st.running) {
    return sendHtml(ctx.res, publicShell(client, {
      title: client.name,
      robots: 'noindex',
      body: html`<main class="pmain"><section class="hero"><h1>${client.name}</h1><p>Die Online-Buchung ist derzeit nicht verfügbar.</p>
        ${client.phone ? html`<a class="pbtn" href="tel:${client.phone}">📞 ${client.phone} anrufen</a>` : ''}</section></main>`,
    }));
  }

  const demo = isDemoClient(client.id);
  const kind = CATEGORIES[client.category]?.label || '';
  const body = html`${demo ? html`<p class="demo-hinweis">Vorführung: Alle Buchungen hier sind Beispiele.</p>` : ''}
  <header class="hero">
    <p class="cat">${kind && client.city ? t`${kind} in ${client.city}` : kind || client.city}</p>
    <h1>${client.name}</h1>
    ${client.about ? html`<p class="about">${client.about}</p>` : ''}
    <div class="hero-actions">
      <a class="pbtn" href="#buchen">Termin online buchen</a>
      ${client.phone ? html`<a class="pbtn ghost" href="tel:${client.phone}">📞 Anrufen</a>` : ''}
    </div>
  </header>
  <main class="pmain">
    <section id="buchen" class="pcard booking-card"><h2>Termin buchen</h2><div id="widget-inline"></div>
      <noscript>Bitte JavaScript aktivieren oder telefonisch buchen${client.phone ? `: ${client.phone}` : ''}.</noscript></section>
    <div class="pgrid">
      <section class="pcard">
        <h2>Leistungen & Preise</h2>
        <ul class="svc">${services.map((sv) => html`<li><div><strong>${sv.name}</strong>${sv.description ? html`<br><small>${sv.description}</small>` : ''}<br><small>${sv.duration_min} Min.</small></div><span>${sv.price_cents === null ? 'auf Anfrage' : sv.price_cents === 0 ? 'kostenlos' : money(sv.price_cents)}</span></li>`)}</ul>
      </section>
      <section class="pcard">
        <h2>Öffnungszeiten</h2>
        <table class="hours">${WEEKDAY_ORDER.map((k) => html`<tr><td>${WEEKDAY_LABELS[k]}</td><td>${hours[k] || 'geschlossen'}</td></tr>`)}</table>
        <h2>Kontakt</h2>
        <p>${addr}${mapsUrl ? html`<br><a href="${mapsUrl}" target="_blank" rel="noopener noreferrer">Route anzeigen ↗</a>` : ''}</p>
        ${client.phone ? html`<p><a href="tel:${client.phone}">${client.phone}</a></p>` : ''}
        ${client.website ? html`<p><a href="${client.website}" target="_blank" rel="noopener noreferrer">${client.website.replace(/^https?:\/\//, '')}</a></p>` : ''}
      </section>
    </div>
  </main>
  <script src="/widget.js" data-key="${client.bot_key}" data-inline="#widget-inline" data-source="seite" data-lang="${lang()}" async></script>`;
  sendHtml(ctx.res, publicShell(client, { title: t`${client.name} – Termin online buchen`, body, menu: langMenu(`/b/${client.slug}`), head: demo ? '' : languageLinks(`${config.baseUrl}/b/${client.slug}`), robots: demo ? 'noindex, nofollow' : 'index', cls: demo && ctx.query.get('buehne') ? 'kompakt' : '' }));
}

function imprintPage(ctx) {
  const client = get('SELECT * FROM clients WHERE slug = ?', ctx.params.slug);
  if (!client) return sendNotFound(ctx.res);
  const s = getSettings();
  const body = html`<main class="pmain"><section class="pcard prose">
    <h1>Impressum</h1>
    ${client.imprint_text ? textToHtml(client.imprint_text) : html`<p><strong>${client.name}</strong><br>${client.contact_person ? html`${client.contact_person}<br>` : ''}${client.street}<br>${client.postcode} ${client.city}</p>
      <p>${client.phone ? html`Telefon: ${client.phone}<br>` : ''}${client.email ? html`E-Mail: ${client.email}` : ''}</p>`}
    <h2>Technische Umsetzung</h2>
    <p>Online-Buchung bereitgestellt von ${s.agency_name}${s.agency_city ? `, ${s.agency_city}` : ''}.</p>
  </section></main>`;
  sendHtml(ctx.res, publicShell(client, { title: `Impressum – ${client.name}`, body, robots: 'noindex' }));
}

/** Online-Zugang oder ein eigener Server hinter Cloudflare: gehoert in die Datenschutzhinweise. */
const viaCloudflare = (req) => Boolean(req.headers['cf-ray'] || req.headers['cf-connecting-ip'] || getSettings().tunnel_host);

function privacyPage(ctx) {
  const client = get('SELECT * FROM clients WHERE slug = ?', ctx.params.slug);
  if (!client) return sendNotFound(ctx.res);
  const s = getSettings();
  const forwarded = !!clientMeta(client.id).forward_url;
  const body = html`<main class="pmain"><section class="pcard prose">
    <h1>Datenschutzhinweise zur Online-Terminbuchung</h1>
    <h2>Verantwortlicher</h2>
    <p>${client.name}, ${address(client)}${client.email ? `, ${client.email}` : ''}${client.phone ? `, Tel. ${client.phone}` : ''}</p>
    <h2>Welche Daten wir verarbeiten</h2>
    <p>Wenn Sie online einen Termin buchen, verarbeiten wir Ihren Namen, Ihre Telefonnummer, optional Ihre E-Mail-Adresse und Ihre Anmerkung sowie den gewählten Termin.</p>
    ${retterConfig(client).on ? html`<p>Wenn Sie sich auf die <strong>Warteliste</strong> setzen, verarbeiten wir zusätzlich Ihren Wunschzeitraum. Wird ein passender Termin frei, schreiben wir Ihnen per E-Mail oder WhatsApp. Sie können sich über den Link in jeder Nachricht jederzeit austragen. Haben Sie bereits einen späteren Termin, bieten wir Ihnen beim Zusagen an, ihn freizugeben.</p>` : ''}
    <p>Wenn Sie uns über das Kontaktformular schreiben, verarbeiten wir Ihren Namen, Ihre Kontaktdaten und Ihre Nachricht. Die Nachricht wird automatisch einer Kategorie zugeordnet (z. B. Terminwunsch, Angebot), damit wir schneller antworten können.</p>
    <h2>Zweck und Rechtsgrundlage</h2>
    <p>Die Daten werden ausschließlich zur Durchführung und Organisation Ihres Termins bzw. zur Beantwortung Ihrer Anfrage verwendet (Art. 6 Abs. 1 lit. b DSGVO). Haben Sie eine E-Mail-Adresse angegeben, erhalten Sie eine Bestätigung und gegebenenfalls eine Terminerinnerung.</p>
    <h2>Dienstleister</h2>
    <p>Das Buchungssystem wird im Auftrag von ${client.name} durch ${s.agency_name} betrieben (Auftragsverarbeitung gemäß Art. 28 DSGVO).
    ${aiKind() === 'gemini' ? ' Fragen, die Sie in das Chat-Feld eingeben, sowie der Text von Kontaktanfragen (ohne Name und Kontaktdaten) können zur automatischen Beantwortung bzw. für einen Antwortvorschlag an einen KI-Dienst (Google Gemini) übermittelt werden. Bitte geben Sie dort keine sensiblen Daten ein. Ihre Buchungsdaten werden nicht an den KI-Dienst übermittelt.' : ''}
    ${viaCloudflare(ctx.req) ? ' Die Seiten werden verschlüsselt über das Netz von Cloudflare (Cloudflare, Inc., USA) ausgeliefert. Dabei verarbeitet Cloudflare technische Zugriffsdaten wie Ihre IP-Adresse.' : ''}
    ${forwarded ? ` Kontaktanfragen werden zusätzlich an ein von ${client.name} genutztes System (z. B. Kundenverwaltung) übermittelt.` : ''}</p>
    <h2>Speicherdauer</h2>
    <p>Ihre personenbezogenen Daten werden spätestens ${s.retention_days} Tage nach dem Termin bzw. nach Eingang Ihrer Anfrage automatisch anonymisiert.</p>
    <h2>Cookies, Tracking und Karte</h2>
    <p>Die Website und die Buchung verwenden keine Tracking- oder Werbe-Cookies. Eine Karte von Google Maps wird erst geladen, wenn Sie auf „Karte laden“ klicken; dabei werden Daten (z. B. Ihre IP-Adresse) an Google übertragen.</p>
    <h2>Ihre Rechte</h2>
    <p>Sie haben das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch sowie das Recht auf Beschwerde bei einer Datenschutz-Aufsichtsbehörde. Wenden Sie sich dazu an den oben genannten Verantwortlichen.</p>
    <p class="small muted">Stand: ${formatDateDE(nowInTz(client.timezone).date)}</p>
  </section></main>`;
  sendHtml(ctx.res, publicShell(client, { title: `Datenschutz – ${client.name}`, body, robots: 'noindex' }));
}

// ---------------------------------------------------------------------------
// Storno-Link fuer Endkund:innen
// ---------------------------------------------------------------------------
function cancelShell(title, inner, menu = '') {
  return html`<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>${title}</title><link rel="stylesheet" href="/assets/public.css"></head>
<body>${menu}<main class="pmain narrow"><section class="pcard">${inner}</section></main></body></html>`;
}

function cancelPage(ctx) {
  const b = get('SELECT * FROM bookings WHERE cancel_token = ?', ctx.params.token);
  if (!b || b.anonymized) return sendHtml(ctx.res, cancelShell('Termin', html`<h1>Termin nicht gefunden</h1><p>Der Link ist ungültig oder abgelaufen.</p>`), 404);
  const client = get('SELECT * FROM clients WHERE id = ?', b.client_id);
  const now = nowInTz(client.timezone);
  const past = b.date < now.date || (b.date === now.date && b.start <= now.time);
  const info = html`<p><strong>${client.name}</strong><br>${b.service_name}<br>${formatDateDE(b.date, { weekday: true })}, ${b.start}–${b.end} Uhr</p>`;
  let inner;
  if (b.status === 'storniert') inner = html`<h1>Termin storniert</h1>${info}<p>Dieser Termin ist bereits storniert.</p>`;
  else if (past) inner = html`<h1>Termin vorbei</h1>${info}`;
  else
    inner = html`<h1>Termin stornieren?</h1>${info}
      <form method="post"><button class="pbtn danger">Ja, Termin stornieren</button></form>
      ${client.phone ? html`<p class="small">Oder rufen Sie an: <a href="tel:${client.phone}">${client.phone}</a></p>` : ''}`;
  sendHtml(ctx.res, cancelShell('Termin stornieren', inner, langMenu(`/storno/${b.cancel_token}`)));
}

function cancelConfirm(ctx) {
  if (!rateLimit(`storno:${clientIp(ctx.req)}`, 20, 60 * 60_000)) return sendErrorPage(ctx.res, 429, 'Zu viele Anfragen', 'Es gab zu viele Anfragen in kurzer Zeit. Bitte warten Sie einen Moment und laden Sie die Seite dann neu.');
  const b = get('SELECT * FROM bookings WHERE cancel_token = ?', ctx.params.token);
  if (!b || b.anonymized) return sendHtml(ctx.res, cancelShell('Termin', html`<h1>Termin nicht gefunden</h1>`), 404);
  const client = get('SELECT * FROM clients WHERE id = ?', b.client_id);
  const now = nowInTz(client.timezone);
  const past = b.date < now.date || (b.date === now.date && b.start <= now.time);
  if (!past) cancelBooking(b.id, { by: 'kunde' });
  sendHtml(ctx.res, cancelShell('Storniert', html`<h1>${past ? 'Termin bereits vorbei' : 'Termin storniert'}</h1>
    <p>${past ? '' : 'Vielen Dank, dass Sie abgesagt haben – so kann jemand anderes den Termin bekommen.'}</p>
    <p><a class="pbtn" href="/b/${client.slug}">Neuen Termin buchen</a></p>`));
}

// ---------------------------------------------------------------------------
// Kalender-Abo (ICS) & Stripe
// ---------------------------------------------------------------------------
function calendarFeed(ctx) {
  const client = get('SELECT * FROM clients WHERE calendar_token = ?', ctx.params.token);
  if (!client) return send(ctx.res, 404, 'Nicht gefunden', { 'Content-Type': 'text/plain; charset=utf-8' });
  const now = nowInTz(client.timezone).date;
  const bookings = all(
    'SELECT * FROM bookings WHERE client_id = ? AND anonymized = 0 AND date BETWEEN ? AND ? ORDER BY date, start',
    client.id,
    addDays(now, -60),
    addDays(now, 400),
  );
  let host = 'agentur-cockpit';
  try {
    host = new URL(config.baseUrl).hostname;
  } catch {
    /* Standard */
  }
  send(ctx.res, 200, buildCalendar(client, bookings, host), {
    'Content-Type': 'text/calendar; charset=utf-8',
    'Content-Disposition': `inline; filename="buchungen-${client.slug}.ics"`,
    'Cache-Control': 'no-cache',
  });
}

async function stripeWebhook(ctx) {
  if (!config.stripeWebhookSecret) return sendJson(ctx.res, { error: 'Stripe nicht eingerichtet' }, 404);
  const raw = ctx.rawBody ?? (await readBody(ctx.req));
  if (!verifyStripeSignature(raw, ctx.req.headers['stripe-signature'], config.stripeWebhookSecret)) {
    return sendJson(ctx.res, { error: 'Ungültige Signatur' }, 400);
  }
  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return sendJson(ctx.res, { error: 'Ungültiges JSON' }, 400);
  }
  try {
    const result = await track('zahlung', 'webhook', () => handleStripeEvent(event));
    sendJson(ctx.res, { received: true, ...result });
  } catch (err) {
    logEvent('zahlung', `Stripe-Webhook-Fehler: ${err.message}`);
    sendJson(ctx.res, { error: 'Verarbeitung fehlgeschlagen' }, 500);
  }
}
