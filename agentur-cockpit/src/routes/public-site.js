// Oeffentliche Seiten aus dem Businessplan: Kunden-Websites, Anfrage-Automation, Webhooks,
// Kunden-Portal (CRM fuer den Betrieb), Agentur-Landingpage und kostenloser Website-Check.
import { timingSafeEqual } from 'node:crypto';
import { all, get, insertRow, logEvent, run, updateRow } from '../db.js';
import { getSessionId } from '../lib/auth.js';
import { addDays, formatDateDE, formatTimestampDE, nowInTz } from '../lib/dates.js';
import { html, money, raw, textToHtml } from '../lib/html.js';
import { publish } from '../lib/live.js';
import { clientIp, CORS_HEADERS, rateLimit, redirect, sendErrorPage, sendHtml, sendJson, sendNotFound, str } from '../lib/http.js';
import { inGerman, labels } from '../lib/i18n.js';
import { ONLINE_SOURCES } from '../services/bookings.js';
import { aiKind, answerQuestion } from '../services/ai.js';
import { buildFindings } from '../services/analyzer.js';
import { forwardEvent, logExecution, track, webhookToken } from '../services/automations.js';
import { serviceState } from '../services/billing.js';
import { AREAS, BILLING, clientMeta, products } from '../services/catalog.js';
import { clientServices, hoursSummary } from '../services/clients.js';
import { INQUIRY_CATEGORIES, INQUIRY_STATUS, InquiryError, receiveInquiry, validateInquiry, categorize } from '../services/inquiries.js';
import { runRules } from '../services/rules.js';
import { CATEGORIES } from '../services/leadfinder.js';
import { analyzeLead } from '../services/leads.js';
import { notifyAdmin } from '../services/notify.js';
import { FORMATS, PLATFORMS, POST_STATUS, upsertSocialStats } from '../services/social.js';
import { createTask } from '../services/tasks.js';
import { clientSiteData, splitList } from '../services/sites.js';
import { getSettings } from '../settings.js';
import { renderSite } from '../views/site.js';

export function registerPublicSite(router) {
  // Website der Agentur, Websites der Betriebe, Portal und Schnittstellen bleiben deutsch
  const r = Object.fromEntries(['get', 'post'].map((method) => [method, (path, fn) => router[method](path, (ctx) => inGerman(() => fn(ctx)))]));
  r.get('/w/:slug', clientSite);
  r.post('/w/:slug/anfrage', clientSiteInquiry);
  r.post('/api/w/:key/anfrage', apiInquiry);
  r.post('/hook/:token/lead', hookLead);
  r.post('/hook/:token/anfrage', hookInquiry);
  r.post('/hook/:token/ticket', hookTicket);
  r.post('/hook/:token/kunde', hookClientUpdate);
  r.post('/hook/:token/daten', hookData);
  r.get('/portal/:token', portal);
  r.post('/portal/:token/anfrage/:id', portalInquiryStatus);
  r.get('/agentur', landing);
  r.get('/agentur/impressum', agencyImprint);
  r.get('/agentur/datenschutz', agencyPrivacy);
  r.get('/check', checkForm);
  r.post('/check', checkRun);
}

export function landingEnabled() {
  return getSettings().landing_enabled === '1';
}

// ---------------------------------------------------------------------------
// Kunden-Website
// ---------------------------------------------------------------------------
function unavailable(ctx, client) {
  return sendHtml(
    ctx.res,
    html`<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>${client.name}</title><link rel="stylesheet" href="/assets/site.css"></head>
<body class="site t-hell"><main class="ssec"><h1>${client.name}</h1><p>Diese Website ist gerade nicht verfügbar.</p>
${client.phone ? html`<p>Sie erreichen uns telefonisch: <a href="tel:${client.phone}">${client.phone}</a></p>` : ''}</main></body></html>`,
    503,
  );
}

function siteClient(slug) {
  return get('SELECT * FROM clients WHERE slug = ?', String(slug));
}

function clientSite(ctx) {
  const client = siteClient(ctx.params.slug);
  if (!client || clientMeta(client.id).site_enabled !== '1') return sendNotFound(ctx.res);
  if (!serviceState(client).running) return unavailable(ctx, client);
  const sent = ctx.query.get('gesendet') === '1';
  sendHtml(ctx.res, renderSite(clientSiteData(client, { sent, sentMail: sent })));
}

/** Gemeinsamer Ablauf fuer Formular, Widget-API und Webhook. */
export async function handleInquiry(client, input, source) {
  const clean = validateInquiry(input); // Eingabefehler zaehlen nicht als Workflow-Fehler
  const meta = clientMeta(client.id);
  let autoAnswer = null;
  if (meta.auto_reply === 'antwort' && clean.email) {
    try {
      autoAnswer = await answerQuestion(clean.message, client, clientServices(client.id, { onlyActive: true }), hoursSummary(client));
    } catch {
      autoAnswer = null;
    }
  }
  const id = await track('anfrage', source, () => receiveInquiry(client, clean, { source, autoAnswer }), { clientId: client.id });
  runRules(client, 'anfrage', { ...clean, ...categorize(clean.message) });
  if (meta.forward_url) {
    const inq = get('SELECT * FROM inquiries WHERE id = ?', id);
    forwardEvent(
      client,
      'anfrage',
      {
        summary: `Neue Anfrage (${INQUIRY_CATEGORIES[inq.category]?.label}) von ${inq.name}`,
        id,
        name: inq.name,
        email: inq.email,
        phone: inq.phone,
        category: inq.category,
        urgent: !!inq.urgent,
        message: inq.message,
        reply_draft: inq.reply_draft,
      },
      meta.forward_url,
    ).catch(() => {});
  }
  return id;
}

async function clientSiteInquiry(ctx) {
  const client = siteClient(ctx.params.slug);
  if (!client || clientMeta(client.id).site_enabled !== '1') return sendNotFound(ctx.res);
  if (!serviceState(client).running) return unavailable(ctx, client);
  const b = ctx.body || {};
  const again = (error, status = 400) => sendHtml(ctx.res, renderSite(clientSiteData(client, { error })), status);
  if (b.website) return redirect(ctx.res, `/w/${client.slug}?gesendet=1#kontakt`); // Honeypot: so tun, als ob
  if (!rateLimit(`anfrage:${clientIp(ctx.req)}`, 8, 60 * 60_000)) return again('Zu viele Nachrichten – bitte später erneut versuchen oder anrufen.', 429);
  if (b.consent !== '1') return again('Bitte der Datenspeicherung zustimmen, damit wir antworten können.');
  try {
    await handleInquiry(client, b, 'website');
  } catch (err) {
    if (err instanceof InquiryError) return again(err.message);
    console.error('[anfrage]', err);
    return again('Die Nachricht konnte gerade nicht gesendet werden. Bitte rufen Sie uns an.', 500);
  }
  redirect(ctx.res, `/w/${client.slug}?gesendet=1#kontakt`);
}

async function apiInquiry(ctx) {
  const json = (data, status = 200) => sendJson(ctx.res, data, status, CORS_HEADERS);
  if (!rateLimit(`api-anfrage:${clientIp(ctx.req)}`, 10, 60 * 60_000)) return json({ error: 'Zu viele Anfragen – bitte später erneut versuchen.' }, 429);
  const client = get('SELECT * FROM clients WHERE bot_key = ?', String(ctx.params.key));
  if (!client) return json({ error: 'Unbekannt' }, 404);
  if (!serviceState(client).running) return json({ error: 'Derzeit nicht verfügbar.' }, 403);
  const b = ctx.body || {};
  if (b.website) return json({ ok: true });
  try {
    const id = await handleInquiry(client, b, 'api');
    json({ ok: true, id });
  } catch (err) {
    if (err instanceof InquiryError) return json({ error: err.message }, 400);
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Eingehende Webhooks (n8n, Make, Zapier, Typeform, Google Forms ...)
// ---------------------------------------------------------------------------
function tokenOk(given) {
  const a = Buffer.from(String(given || ''));
  const b = Buffer.from(webhookToken());
  return a.length === b.length && timingSafeEqual(a, b);
}

function hookGuard(ctx) {
  if (!rateLimit(`hook:${clientIp(ctx.req)}`, 60, 60_000)) {
    sendJson(ctx.res, { error: 'Zu viele Anfragen' }, 429);
    return false;
  }
  if (!tokenOk(ctx.params.token)) {
    sendJson(ctx.res, { error: 'Unbekannt' }, 404);
    return false;
  }
  return true;
}

async function hookLead(ctx) {
  if (!hookGuard(ctx)) return;
  const b = ctx.body || {};
  const name = str(b.name || b.firma || b.company, 160);
  if (!name) return sendJson(ctx.res, { error: 'Feld "name" fehlt' }, 400);
  let website = str(b.website || b.url, 300);
  if (website && !/^https?:\/\//i.test(website)) website = `https://${website}`;
  const category = CATEGORIES[str(b.category || b.branche, 40)] ? str(b.category || b.branche, 40) : null;
  const id = await track('lead', 'webhook', () =>
    insertRow('leads', {
      source: 'webhook',
      name,
      category,
      city: str(b.city || b.ort, 120) || null,
      street: str(b.street || b.strasse, 160) || null,
      postcode: str(b.postcode || b.plz, 20) || null,
      phone: str(b.phone || b.telefon, 60) || null,
      email: str(b.email, 200) || null,
      website: website || null,
      notes: str(b.note || b.notiz || b.message, 2000) || null,
      source_note: str(b.source || 'Webhook', 120),
      analysis_queued: website ? 1 : 0,
    }),
  );
  logEvent('lead', `Lead über Webhook: ${name}`, { leadId: id });
  publish('interessent', { leadId: id, name, category: category || '', topic: labels('über Webhook') });
  notifyAdmin(`🎯 Neuer Lead über Webhook: ${name}`).catch(() => {});
  sendJson(ctx.res, { ok: true, id });
}

function hookClient(b) {
  const ref = str(b.client || b.kunde || b.key, 120);
  return ref ? get('SELECT * FROM clients WHERE slug = ? OR bot_key = ?', ref, ref) : null;
}

const NO_CLIENT = { error: 'Feld "client" (Kürzel oder Bot-Schlüssel des Kunden) fehlt oder ist unbekannt' };

/** /form-submission: Anfrage fuer einen Kunden (z. B. aus Typeform, Google Forms, Make). */
async function hookInquiry(ctx) {
  if (!hookGuard(ctx)) return;
  const client = hookClient(ctx.body || {});
  if (!client) return sendJson(ctx.res, NO_CLIENT, 400);
  try {
    const id = await handleInquiry(client, ctx.body, 'webhook');
    sendJson(ctx.res, { ok: true, id });
  } catch (err) {
    if (err instanceof InquiryError) return sendJson(ctx.res, { error: err.message }, 400);
    throw err;
  }
}

/** /support-ticket: Aufgabe fuer dich (optional einem Kunden zugeordnet). */
async function hookTicket(ctx) {
  if (!hookGuard(ctx)) return;
  const b = ctx.body || {};
  const title = str(b.title || b.betreff || b.subject || b.message, 200);
  if (!title) return sendJson(ctx.res, { error: 'Feld "title" fehlt' }, 400);
  const client = hookClient(b);
  const priority = ['hoch', 'normal', 'niedrig'].includes(b.priority) ? b.priority : 'normal';
  const id = await track(
    'ticket',
    'webhook',
    () =>
      createTask({
        clientId: client?.id || null,
        area: str(b.area || b.bereich, 30) || 'allgemein',
        title,
        details: str(b.details || b.message || b.text, 4000),
        priority,
        dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(b.due || '')) ? b.due : null,
      }),
    { clientId: client?.id || null },
  );
  notifyAdmin(`🛠 Neues Ticket${client ? ` (${client.name})` : ''}: ${title}`).catch(() => {});
  sendJson(ctx.res, { ok: true, id });
}

/** /customer-update: Kontaktdaten eines Kunden aktualisieren (nur unkritische Felder). */
function hookClientUpdate(ctx) {
  if (!hookGuard(ctx)) return;
  const b = ctx.body || {};
  const client = hookClient(b);
  if (!client) return sendJson(ctx.res, NO_CLIENT, 400);
  const fields = { phone: 60, email: 200, notify_email: 200, contact_person: 120, website: 300 };
  const data = {};
  for (const [k, max] of Object.entries(fields)) if (b[k] !== undefined) data[k] = str(b[k], max) || null;
  for (const k of ['email', 'notify_email']) if (data[k] && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(data[k])) return sendJson(ctx.res, { error: `${k} ungültig` }, 400);
  if (data.website && !/^https?:\/\//i.test(data.website)) return sendJson(ctx.res, { error: 'website muss mit http(s):// beginnen' }, 400);
  if (!Object.keys(data).length) return sendJson(ctx.res, { error: `Keine Felder – erlaubt: ${Object.keys(fields).join(', ')}` }, 400);
  const t0 = performance.now();
  updateRow('clients', client.id, data, Object.keys(fields));
  logExecution('kunde', 'webhook', 'ok', performance.now() - t0, `Geänderte Felder: ${Object.keys(data).join(', ')}`, client.id);
  logEvent('kunde', `${client.name}: Kontaktdaten per Webhook aktualisiert (${Object.keys(data).join(', ')})`, { clientId: client.id });
  sendJson(ctx.res, { ok: true, updated: Object.keys(data) });
}

/** /integration-data: Social-Media-Kennzahlen aus anderen Tools uebernehmen (z. B. Make/Zapier-Export). */
function hookData(ctx) {
  if (!hookGuard(ctx)) return;
  const b = ctx.body || {};
  const client = hookClient(b);
  if (!client) return sendJson(ctx.res, NO_CLIENT, 400);
  const month = /^\d{4}-\d{2}$/.test(String(b.month || '')) ? b.month : new Date().toISOString().slice(0, 7);
  const platform = PLATFORMS[b.platform] ? b.platform : null;
  if (!platform) return sendJson(ctx.res, { error: `platform muss eine von ${Object.keys(PLATFORMS).join(', ')} sein` }, 400);
  const n = (v) => (v === undefined || v === '' || v === null ? null : Math.max(0, Math.round(Number(v)) || 0));
  const t0 = performance.now();
  upsertSocialStats(client.id, month, platform, {
    followers: n(b.followers),
    reach: n(b.reach),
    impressions: n(b.impressions),
    engagement: n(b.engagement),
    sentiment_pos: n(b.sentiment_pos),
    sentiment_neu: n(b.sentiment_neu),
    sentiment_neg: n(b.sentiment_neg),
  });
  logExecution('daten', 'webhook', 'ok', performance.now() - t0, `${PLATFORMS[platform]} ${month}`, client.id);
  sendJson(ctx.res, { ok: true });
}

// ---------------------------------------------------------------------------
// Kunden-Portal: der Betrieb sieht Termine, Anfragen (mit Antwortentwurf) und Social-Plan
// ---------------------------------------------------------------------------
function portalClient(token) {
  const t = String(token || '');
  if (t.length < 20) return null;
  const row = get("SELECT client_id FROM client_meta WHERE key = 'portal_token' AND value = ?", t);
  return row ? get('SELECT * FROM clients WHERE id = ?', row.client_id) : null;
}

function shell(title, body, { theme = 't-hell', robots = 'noindex, nofollow', head = '' } = {}) {
  return html`<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="${robots}"><title>${title}</title><link rel="stylesheet" href="/assets/site.css">${head}</head>
<body class="site ${theme}">${body}</body></html>`;
}

function portal(ctx) {
  if (!rateLimit(`portal:${clientIp(ctx.req)}`, 120, 60_000)) return sendErrorPage(ctx.res, 429, 'Zu viele Anfragen', 'Es gab zu viele Anfragen in kurzer Zeit. Bitte warten Sie einen Moment und laden Sie die Seite dann neu.');
  const client = portalClient(ctx.params.token);
  if (!client) return sendNotFound(ctx.res);
  ctx.res.setHeader('X-Frame-Options', 'DENY');
  ctx.res.setHeader('Referrer-Policy', 'no-referrer');
  const s = getSettings();
  const st = serviceState(client);
  if (!st.running) {
    return sendHtml(
      ctx.res,
      shell(`Portal – ${client.name}`, html`<main class="ssec"><h1>${client.name}</h1><p>Ihr Zugang ist derzeit pausiert. Bitte melden Sie sich bei ${s.agency_name}${s.agency_phone ? ` (${s.agency_phone})` : ''}.</p></main>`),
      403,
    );
  }
  const now = nowInTz(client.timezone);
  const bookings = all(
    "SELECT * FROM bookings WHERE client_id = ? AND status = 'bestaetigt' AND anonymized = 0 AND date BETWEEN ? AND ? ORDER BY date, start LIMIT 200",
    client.id,
    now.date,
    addDays(now.date, 14),
  );
  const month = now.date.slice(0, 7);
  const stats = get(
    `SELECT (SELECT COUNT(*) FROM bookings WHERE client_id = ?1 AND status = 'bestaetigt' AND substr(date,1,7) = ?2) AS termine,
            (SELECT COUNT(*) FROM bookings WHERE client_id = ?1 AND status = 'bestaetigt' AND substr(date,1,7) = ?2 AND source IN ${ONLINE_SOURCES}) AS online,
            (SELECT COUNT(*) FROM inquiries WHERE client_id = ?1 AND substr(created_at,1,7) = ?2) AS anfragen,
            (SELECT COUNT(*) FROM inquiries WHERE client_id = ?1 AND status != 'erledigt' AND anonymized = 0) AS offen,
            (SELECT COUNT(*) FROM social_posts WHERE client_id = ?1 AND status = 'veroeffentlicht' AND substr(planned_date,1,7) = ?2) AS posts`,
    client.id,
    month,
  );
  const inquiries = all('SELECT * FROM inquiries WHERE client_id = ? AND anonymized = 0 ORDER BY (status = \'erledigt\'), urgent DESC, id DESC LIMIT 60', client.id);
  const posts = all(
    "SELECT * FROM social_posts WHERE client_id = ? AND planned_date >= ? AND status != 'idee' ORDER BY planned_date, planned_time LIMIT 30",
    client.id,
    now.date,
  );
  const token = ctx.params.token;
  const meta = clientMeta(client.id);
  const body = html`
<nav class="snav"><span class="slogo">${client.name}</span><div class="slinks"><a href="#termine">Termine</a><a href="#anfragen">Anfragen</a><a href="#social">Social Media</a></div>
  <span class="muted small">Portal von ${s.agency_name}</span></nav>
<main class="pt-wrap">
  ${ctx.query.get('ok') ? html`<p class="pt-flash">${ctx.query.get('ok')}</p>` : ''}
  <section class="pt-kpis">
    <div><span>Termine ${formatMonth(month)}</span><strong>${stats.termine}</strong><small>davon online gebucht: ${stats.online}</small></div>
    <div><span>Anfragen ${formatMonth(month)}</span><strong>${stats.anfragen}</strong><small>offen: ${stats.offen}</small></div>
    <div><span>Beiträge veröffentlicht</span><strong>${stats.posts}</strong><small>in diesem Monat</small></div>
    <div><span>Ihre Links</span><small><a href="/b/${client.slug}" target="_blank" rel="noopener">Buchungsseite</a>${meta.site_enabled === '1' ? html` · <a href="/w/${client.slug}" target="_blank" rel="noopener">Website</a>` : ''}<br><a href="/kalender/${client.calendar_token}.ics">Kalender abonnieren</a></small></div>
  </section>
  <section class="ssec" id="termine"><h2>Termine der nächsten 14 Tage</h2>
    ${bookings.length
      ? html`<table class="pt-table"><thead><tr><th>Datum</th><th>Zeit</th><th>Leistung</th><th>Kund:in</th><th>Kontakt</th></tr></thead><tbody>
        ${bookings.map((b) => html`<tr><td>${formatDateDE(b.date, { weekday: true })}</td><td>${b.start}–${b.end}</td><td>${b.service_name}</td><td>${b.customer_name}${b.note ? html`<br><small>${b.note}</small>` : ''}</td>
          <td>${b.customer_phone ? html`<a href="tel:${b.customer_phone}">${b.customer_phone}</a>` : ''}${b.customer_email ? html`<br><small>${b.customer_email}</small>` : ''}</td></tr>`)}
      </tbody></table>`
      : html`<p class="muted">Keine Termine in den nächsten 14 Tagen.</p>`}
  </section>
  <section class="ssec salt" id="anfragen"><h2>Anfragen</h2>
    ${inquiries.length
      ? inquiries.map(
          (i) => html`<article class="pt-inq ${i.status === 'erledigt' ? 'done' : ''} ${i.urgent ? 'urgent' : ''}">
        <header><strong>${i.name}</strong> · <span class="pt-tag">${INQUIRY_CATEGORIES[i.category]?.label || i.category}</span>${i.urgent && i.category !== 'notfall' ? html` <span class="pt-tag red">dringend</span>` : ''}
          <small>${formatTimestampDE(i.created_at, client.timezone)} · ${INQUIRY_STATUS[i.status]}</small></header>
        <p>${i.message}</p>
        <p class="small">${i.phone ? html`📞 <a href="tel:${i.phone}">${i.phone}</a> ` : ''}${i.email ? html`✉️ <a href="mailto:${i.email}">${i.email}</a>` : ''}</p>
        ${i.reply_draft && i.status !== 'erledigt' ? html`<details><summary>Antwortvorschlag anzeigen</summary><pre class="pt-draft">${i.reply_draft}</pre>
          ${i.email ? html`<a class="sbtn small" href="mailto:${i.email}?subject=${encodeURIComponent(`Ihre Anfrage bei ${client.name}`)}&body=${encodeURIComponent(i.reply_draft)}">In E-Mail übernehmen</a>` : ''}</details>` : ''}
        <form method="post" action="/portal/${token}/anfrage/${i.id}" class="pt-actions">
          ${i.status !== 'erledigt' ? html`<button class="sbtn small" name="status" value="erledigt">✓ Erledigt</button>` : html`<button class="sbtn small ghost" name="status" value="neu">Wieder öffnen</button>`}
          ${i.status === 'neu' ? html`<button class="sbtn small ghost" name="status" value="in_arbeit">In Bearbeitung</button>` : ''}
        </form></article>`,
        )
      : html`<p class="muted">Noch keine Anfragen.</p>`}
  </section>
  <section class="ssec" id="social"><h2>Geplante Social-Media-Beiträge</h2>
    ${posts.length
      ? html`<table class="pt-table"><thead><tr><th>Datum</th><th>Plattform</th><th>Format</th><th>Thema</th><th>Status</th></tr></thead><tbody>
        ${posts.map((p) => html`<tr><td>${formatDateDE(p.planned_date)} ${p.planned_time || ''}</td><td>${PLATFORMS[p.platform] || p.platform}</td><td>${FORMATS[p.format] || p.format}</td><td>${p.title}</td><td>${POST_STATUS[p.status]}</td></tr>`)}
      </tbody></table>`
      : html`<p class="muted">Keine geplanten Beiträge.</p>`}
  </section>
</main>
<footer class="sfoot"><div>${client.name}</div><div>Fragen? ${s.agency_name}${s.agency_phone ? html` · <a href="tel:${s.agency_phone}">${s.agency_phone}</a>` : ''}${s.agency_email ? html` · <a href="mailto:${s.agency_email}">${s.agency_email}</a>` : ''}</div><div><small>Bitte diesen Link nicht weitergeben.</small></div></footer>`;
  sendHtml(ctx.res, shell(`Portal – ${client.name}`, body));
}

function formatMonth(m) {
  return `${m.slice(5)}/${m.slice(0, 4)}`;
}

function portalInquiryStatus(ctx) {
  if (!rateLimit(`portal-post:${clientIp(ctx.req)}`, 60, 60_000)) return sendErrorPage(ctx.res, 429, 'Zu viele Anfragen', 'Es gab zu viele Anfragen in kurzer Zeit. Bitte warten Sie einen Moment und laden Sie die Seite dann neu.');
  const client = portalClient(ctx.params.token);
  if (!client) return sendNotFound(ctx.res);
  if (!serviceState(client).running) return redirect(ctx.res, `/portal/${ctx.params.token}`);
  const status = String(ctx.body.status || '');
  if (!INQUIRY_STATUS[status]) return redirect(ctx.res, `/portal/${ctx.params.token}#anfragen`);
  run('UPDATE inquiries SET status = ? WHERE id = ? AND client_id = ?', status, Number(ctx.params.id), client.id);
  redirect(ctx.res, `/portal/${ctx.params.token}?ok=${encodeURIComponent('Gespeichert')}#anfragen`);
}

// ---------------------------------------------------------------------------
// Agentur-Landingpage (Stil "AXISVART") + kostenloser Website-Check
// ---------------------------------------------------------------------------
export function landingAllowed(ctx) {
  return landingEnabled() || !!getSessionId(ctx.req);
}

function agencyNav(s) {
  return html`<nav class="snav"><a class="slogo" href="/agentur">${s.agency_name}</a>
  <div class="slinks"><a href="/agentur#leistungen">Leistungen</a><a href="/agentur#ablauf">Ablauf</a><a href="/agentur#kontakt">Kontakt</a></div>
  <a class="sbtn small" href="/check">Gratis Website-Check</a></nav>`;
}

function agencyFooter(s) {
  return html`<footer class="sfoot"><div><strong>${s.agency_name}</strong><br>${s.agency_street}${s.agency_street ? html`<br>` : ''}${s.agency_postcode} ${s.agency_city}</div>
  <div>${s.agency_phone ? html`<a href="tel:${s.agency_phone}">${s.agency_phone}</a><br>` : ''}${s.agency_email ? html`<a href="mailto:${s.agency_email}">${s.agency_email}</a>` : ''}</div>
  <div><a href="/agentur/impressum">Impressum</a> · <a href="/agentur/datenschutz">Datenschutz</a></div></footer>`;
}

function previewNote(ctx) {
  return landingEnabled()
    ? ''
    : html`<div class="preview-bar">Vorschau – nur du siehst diese Seite. Freischalten unter <a href="/admin/einstellungen#landing">Einstellungen → Agentur-Website</a>.</div>`;
}

const PACK_POINTS = {
  buchung: ['Buchung rund um die Uhr', 'Erinnerungen per E-Mail', 'Assistent beantwortet Fragen'],
  automation: ['Anfragen automatisch sortiert', 'Eingangsbestätigung sofort', 'Antwortentwurf für Sie'],
  website: ['Modernes Design, mobil', 'Kontaktformular & Karte', 'SEO-Grundlagen, Impressum'],
  social: ['Content-Planung', 'Reels, TikToks & Beiträge', 'Veröffentlichung & Auswertung'],
  it: ['Microsoft 365 & E-Mail', 'Backups & Cloud', 'Ansprechpartner vor Ort'],
};

function landing(ctx) {
  if (!landingAllowed(ctx)) return sendNotFound(ctx.res);
  const s = getSettings();
  const usps = splitList(s.landing_usps);
  const clientsCount = get("SELECT COUNT(*) AS n FROM clients WHERE status IN ('aktiv','ueberfaellig')").n;
  const byArea = {};
  for (const p of products({ onlyActive: true })) (byArea[p.area] ||= []).push(p);
  const claim = s.landing_claim || 'Wir bringen lokale Betriebe online – mit Website, Online-Buchung und KI-Automatisierung.';
  const body = html`${previewNote(ctx)}${agencyNav(s)}
<header class="shero" id="top"><div class="shero-text">
  ${clientsCount >= 3 ? html`<span class="strust">Schon ${clientsCount} Betriebe sind dabei</span>` : ''}
  <p class="seyebrow">Digitalagentur${s.agency_city ? ` aus ${s.agency_city}` : ''}</p>
  <h1>${claim}</h1>
  <p class="slead">Für Friseure, Restaurants, Werkstätten, Elektriker, Installateure, Reinigungsfirmen und Handwerksbetriebe. Monatlich kündbar – ohne hohe Einmalkosten.</p>
  <div class="sactions"><a class="sbtn" href="/check">Kostenlosen Website-Check starten →</a>${s.agency_phone ? html`<a class="sbtn ghost" href="tel:${s.agency_phone}">📞 ${s.agency_phone}</a>` : ''}</div>
</div>
<div class="shero-card"><strong>In 60 Sekunden wissen Sie:</strong><ul class="checks"><li><span>✔</span><span>Wie gut ist meine Website?</span></li><li><span>✔</span><span>Können Kunden online buchen?</span></li><li><span>✔</span><span>Was kann ich verbessern?</span></li></ul>
<a class="sbtn small" href="/check">Jetzt prüfen</a></div></header>
${usps.length ? html`<div class="sticker"><div class="sticker-track">${[...usps, ...usps, ...usps].map((u) => html`<span>${u}</span><b>✳</b>`)}</div></div>` : ''}
<main>
  <section class="ssec" id="leistungen"><h2>Leistungen & Pakete</h2>
    ${Object.entries(byArea).map(
      ([area, list]) => html`<h3>${AREAS[area] || area}</h3>${PACK_POINTS[area] ? html`<p class="lp-points">✔ ${PACK_POINTS[area].join(' · ✔ ')}</p>` : ''}<div class="lp-pack">${list.map(
        (p) => html`<article class="scard"><h3>${p.name}</h3><p>${p.description || ''}</p>
        <div class="smeta"><span>${BILLING[p.billing]}</span><strong class="lp-price">${p.price_cents ? `ab ${money(p.price_cents)}` : 'auf Anfrage'}</strong></div></article>`,
      )}</div>`,
    )}
    <p class="muted small">Alle Preise ${s.small_business === '1' ? 'ohne Umsatzsteuer (Kleinunternehmer)' : 'zzgl. USt.'}. Monatliche Leistungen sind monatlich kündbar.</p>
  </section>
  <section class="ssec salt" id="ablauf"><h2>So läuft's ab</h2>
    <div class="scards">
      <article class="scard"><h3>1. Kostenloser Check</h3><p>Wir prüfen Ihre Website und Ihre Online-Buchung – kostenlos und unverbindlich.</p></article>
      <article class="scard"><h3>2. Vorschlag & Demo</h3><p>Sie sehen vorab, wie Ihre neue Seite aussieht. Erst wenn sie gefällt, geht es los.</p></article>
      <article class="scard"><h3>3. Läuft automatisch</h3><p>Wir kümmern uns um Technik, Hosting und Änderungen. Sie kümmern sich um Ihre Kunden.</p></article>
    </div>
  </section>
  <section class="ssec" id="kontakt"><h2>Kontakt</h2>
    <p>${s.owner_name ? html`${s.owner_name}<br>` : ''}${s.agency_phone ? html`📞 <a href="tel:${s.agency_phone}">${s.agency_phone}</a><br>` : ''}${s.agency_email ? html`✉️ <a href="mailto:${s.agency_email}">${s.agency_email}</a>` : ''}</p>
    <p><a class="sbtn" href="/check">Kostenlosen Website-Check starten</a></p>
  </section>
</main>${agencyFooter(s)}`;
  sendHtml(
    ctx.res,
    shell(`${s.agency_name} – Websites, Online-Buchung & KI-Automatisierung`, body, {
      theme: 't-kraftvoll',
      robots: landingEnabled() ? 'index, follow' : 'noindex, nofollow',
      head: html`<meta name="description" content="${claim}">`,
    }),
  );
}

function checkPage(ctx, { error = '', result = null, values = {} } = {}) {
  const s = getSettings();
  const cats = Object.entries(CATEGORIES).map(([k, c]) => [k, c.label.replace(/\s*\(.*\)$/, '')]);
  const body = html`${previewNote(ctx)}${agencyNav(s)}<main class="ssec lp-check">
  ${result
    ? html`<h1>Ihr Website-Check</h1>
      <p class="muted">${result.url}</p>
      <p class="lp-score" style="color:${result.score >= 70 ? '#16a34a' : result.score >= 40 ? '#d97706' : '#dc2626'}">${result.score ?? '–'}<small style="font-size:1rem">/100</small></p>
      <p><strong>Online-Buchung:</strong> ${result.booking ? `vorhanden (${result.booking})` : 'nicht gefunden'}</p>
      ${result.findings.length
        ? html`<h2>Was wir verbessern würden</h2><ul class="lp-findings">${result.findings.map((f) => html`<li><strong>${f.title}</strong> – ${f.detail}<br><small>➜ ${f.pitch}</small></li>`)}</ul>`
        : html`<p>Sehr gut – wir haben keine großen Schwachstellen gefunden.</p>`}
      <p>Wir melden uns in Kürze mit einem konkreten Vorschlag${s.agency_phone ? html` – oder rufen Sie direkt an: <a href="tel:${s.agency_phone}">${s.agency_phone}</a>` : ''}.</p>
      <p><a class="sbtn" href="/agentur#leistungen">Pakete ansehen</a></p>`
    : html`<h1>Kostenloser Website-Check</h1>
      <p class="slead">Wir prüfen Ladezeit, Handy-Ansicht, Google-Grundlagen, Kontaktmöglichkeiten und Online-Buchung. Das Ergebnis sehen Sie sofort.</p>
      <form class="sform" method="post" action="/check">
        ${error ? html`<p class="serr">${error}</p>` : ''}
        <label>Name des Betriebs *<input name="name" required maxlength="160" value="${values.name || ''}"></label>
        <label>Website-Adresse *<input name="url" required maxlength="300" placeholder="www.ihr-betrieb.at" value="${values.url || ''}"></label>
        <div class="srow"><label>Branche<select name="category"><option value="">bitte wählen</option>${cats.map(([k, l]) => html`<option value="${k}" ${values.category === k ? raw('selected') : ''}>${l}</option>`)}</select></label>
          <label>Ort<input name="city" maxlength="120" value="${values.city || ''}"></label></div>
        <div class="srow"><label>E-Mail<input type="email" name="email" maxlength="200" value="${values.email || ''}"></label><label>Telefon<input name="phone" maxlength="60" value="${values.phone || ''}"></label></div>
        <label class="shp">Website<input name="website" tabindex="-1" autocomplete="off"></label>
        <label class="scheck"><input type="checkbox" name="consent" value="1" required><span>Ich bin einverstanden, dass ${s.agency_name} meine Angaben speichert und mich zum Ergebnis kontaktiert (<a href="/agentur/datenschutz">Datenschutz</a>).</span></label>
        <button class="sbtn">Website jetzt prüfen</button>
      </form>`}
</main>${agencyFooter(s)}`;
  return shell(`Kostenloser Website-Check – ${s.agency_name}`, body, { theme: 't-kraftvoll' });
}

function checkForm(ctx) {
  if (!landingAllowed(ctx)) return sendNotFound(ctx.res);
  sendHtml(ctx.res, checkPage(ctx));
}

async function checkRun(ctx) {
  if (!landingAllowed(ctx)) return sendNotFound(ctx.res);
  const b = ctx.body || {};
  const values = { name: str(b.name, 160), url: str(b.url, 300), category: str(b.category, 40), city: str(b.city, 120), email: str(b.email, 200), phone: str(b.phone, 60) };
  const fail = (error, status = 400) => sendHtml(ctx.res, checkPage(ctx, { error, values }), status);
  if (b.website) return fail('Bitte erneut versuchen.');
  if (!rateLimit(`check:${clientIp(ctx.req)}`, 5, 60 * 60_000)) return fail('Zu viele Prüfungen – bitte in einer Stunde erneut versuchen.', 429);
  if (b.consent !== '1') return fail('Bitte der Datenspeicherung zustimmen.');
  if (!values.name || !values.url) return fail('Bitte Name und Website angeben.');
  let url = values.url;
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) throw new Error();
    url = u.toString();
  } catch {
    return fail('Die Website-Adresse sieht ungültig aus.');
  }
  if (values.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(values.email)) return fail('E-Mail-Adresse ungültig.');
  const leadId = insertRow('leads', {
    source: 'website-check',
    name: values.name,
    category: CATEGORIES[values.category] ? values.category : null,
    city: values.city || null,
    email: values.email || null,
    phone: values.phone || null,
    website: url,
    source_note: 'Gratis-Website-Check (Landingpage)',
  });
  let analysis = null;
  try {
    analysis = await track('analyse', 'website-check', () => analyzeLead(leadId));
  } catch {
    analysis = null;
  }
  run("UPDATE leads SET status = 'interessiert', updated_at = datetime('now') WHERE id = ?", leadId);
  logEvent('lead', `Website-Check angefragt: ${values.name}`, { leadId });
  publish('interessent', { leadId, name: values.name, category: values.category || '', city: values.city, topic: labels('Gratis-Website-Check') });
  notifyAdmin(`🔎 Gratis-Website-Check: ${values.name} (${url})${values.phone ? ` · ${values.phone}` : ''}`).catch(() => {});
  const findings = analysis ? buildFindings(analysis) : [];
  sendHtml(
    ctx.res,
    checkPage(ctx, {
      result: {
        url,
        score: analysis?.hasWebsite && analysis.reachable !== false ? analysis.webScore : null,
        booking: analysis?.booking?.detected ? analysis.booking.provider || 'ja' : '',
        findings: findings.slice(0, 8),
      },
    }),
  );
}

function agencyImprint(ctx) {
  const s = getSettings();
  const body = html`${agencyNav(s)}<main class="ssec sprose"><h1>Impressum</h1>
  <p><strong>${s.agency_name}</strong><br>${s.owner_name ? html`${s.owner_name}<br>` : ''}${s.agency_street}<br>${s.agency_postcode} ${s.agency_city}</p>
  <p>${s.agency_phone ? html`Telefon: ${s.agency_phone}<br>` : ''}${s.agency_email ? html`E-Mail: ${s.agency_email}` : ''}</p>
  ${s.vat_id ? html`<p>USt-IdNr.: ${s.vat_id}</p>` : ''}
  ${s.agency_imprint ? textToHtml(s.agency_imprint) : html`<p class="muted small">Ergänze Rechtsform, Gewerbe, Behörde/Kammer (in Österreich z. B. Mitglied der WKO, Gewerbebehörde) unter Einstellungen → Agentur-Website.</p>`}
  </main>${agencyFooter(s)}`;
  sendHtml(ctx.res, shell(`Impressum – ${s.agency_name}`, body, { theme: 't-hell' }));
}

function agencyPrivacy(ctx) {
  const s = getSettings();
  const body = html`${agencyNav(s)}<main class="ssec sprose"><h1>Datenschutz</h1>
  <h2>Verantwortlicher</h2><p>${s.agency_name}, ${s.agency_street}, ${s.agency_postcode} ${s.agency_city}${s.agency_email ? `, ${s.agency_email}` : ''}</p>
  <h2>Website-Check und Kontakt</h2><p>Wenn Sie den kostenlosen Website-Check nutzen, speichern wir den Namen Ihres Betriebs, die Website-Adresse und – falls angegeben – Ort, E-Mail und Telefonnummer, um Ihnen das Ergebnis zu zeigen und Sie dazu zu kontaktieren (Art. 6 Abs. 1 lit. b DSGVO, vorvertragliche Maßnahmen). Dafür wird Ihre öffentliche Website automatisch abgerufen.</p>
  ${aiKind() === 'gemini' ? html`<p>Für Zusammenfassungen kann der Inhalt Ihrer öffentlichen Website an einen KI-Dienst (Google Gemini) übermittelt werden. Ihre Kontaktdaten werden dabei nicht übermittelt.</p>` : ''}
  <h2>Speicherdauer</h2><p>Kommt keine Zusammenarbeit zustande, löschen wir Ihre Angaben spätestens nach ${s.retention_days} Tagen, auf Wunsch auch früher.</p>
  <h2>Cookies</h2><p>Diese Seite verwendet keine Tracking- oder Werbe-Cookies.</p>
  <h2>Ihre Rechte</h2><p>Auskunft, Berichtigung, Löschung, Einschränkung, Datenübertragbarkeit, Widerspruch sowie Beschwerde bei der Datenschutzbehörde (in Österreich: dsb.gv.at).</p>
  </main>${agencyFooter(s)}`;
  sendHtml(ctx.res, shell(`Datenschutz – ${s.agency_name}`, body, { theme: 't-hell' }));
}

