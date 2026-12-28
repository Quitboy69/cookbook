// Kunden-App (/app): EINE App fuer alle Firmen. Jede Firma meldet sich mit den Zugangsdaten an,
// die das Cockpit fuer sie erzeugt, und verwaltet dort ihre freien Zeiten, Leistungen, Termine
// und Anfragen. Ist keine Zahlung bestaetigt (Kill-Switch), ist die App automatisch gesperrt.
import { SUBMIT_GUARD, langPicker } from '../views/layout.js';
import { all, get, insertRow, run, updateRow } from '../db.js';
import { WEEKDAY_LABELS, WEEKDAY_ORDER, addDays, formatDateDE, formatTimestampDE, fromMinutes, isDateString, nowInTz } from '../lib/dates.js';
import { html, money, parseMoney, raw } from '../lib/html.js';
import { clientIp, int, rateLimit, redirect, sendErrorPage, sendHtml, str } from '../lib/http.js';
import { t } from '../lib/i18n.js';
import { linkBase } from '../lib/lan.js';
import { serviceState } from '../services/billing.js';
import { BookingError, ONLINE_SOURCES, cancelBooking, createBooking } from '../services/bookings.js';
import { clientMeta } from '../services/catalog.js';
import {
  APP_MIN_PASSWORD, appCsrf, appCsrfValid, appSession, authenticate, changePassword, createAppSession, destroyAppSession, loginInfo, peekAppStart, useAppStart,
} from '../services/client-auth.js';
import { INQUIRY_CATEGORIES, INQUIRY_STATUS } from '../services/inquiries.js';
import { mailConfigured, sendMail } from '../services/notify.js';
import { closedDateSet, normalizeHoursText, parseHoursJson, parseIntervals } from '../services/slots.js';
import { retterConfig } from '../services/retter.js';
import { getSettings } from '../settings.js';
import { registerClientAppRetter, retterTile } from './client-app-retter.js';

export function registerClientApp(r) {
  r.get('/app', entry);
  r.post('/app/login', login);
  r.get('/app/start/:token', startPage);
  r.post('/app/start/:token', startUse);
  r.post('/app/logout', logout);
  r.get('/app/termine', secure(bookingsPage));
  r.post('/app/termine', secure(bookingAdd));
  r.post('/app/termine/:id/stornieren', secure(bookingCancel));
  r.get('/app/zeiten', secure(hoursPage));
  r.post('/app/zeiten', secure(hoursSave));
  r.post('/app/zeiten/frei', secure(closedAdd));
  r.post('/app/zeiten/frei/entfernen', secure(closedRemove));
  r.get('/app/leistungen', secure(servicesPage));
  r.post('/app/leistungen', secure(serviceAdd));
  r.post('/app/leistungen/:sid', secure(serviceUpdate));
  r.get('/app/anfragen', secure(inquiriesPage));
  r.post('/app/anfragen/:id', secure(inquiryStatus));
  r.post('/app/anfragen/:id/antwort', secure(inquiryReply));
  r.get('/app/konto', secure(accountPage));
  r.post('/app/konto/passwort', secure(passwordSave));
  registerClientAppRetter(r, { secure, shell, csrf, back });
}

const NAV = [['/app', 'Start'], ['/app/termine', 'Termine'], ['/app/luecken', 'Lücken füllen'], ['/app/zeiten', 'Freie Zeiten'], ['/app/leistungen', 'Leistungen'], ['/app/anfragen', 'Anfragen'], ['/app/konto', 'Konto']];

function headers(res) {
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
}

function shell(ctx, title, body, { active = '', status = 200 } = {}) {
  const a = ctx.app;
  const ok = ctx.query.get('ok');
  const err = ctx.query.get('err');
  sendHtml(
    ctx.res,
    html`<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>${title}</title><link rel="stylesheet" href="/assets/site.css"></head>
<body class="site t-hell ap">${a
      ? html`<nav class="snav ap-nav"><span class="slogo">${a.client.name}</span>
  <div class="slinks">${NAV.map(([href, label]) => html`<a href="${href}" class="${active === href ? 'on' : ''}">${label}</a>`)}</div>
  <form method="post" action="/app/logout">${csrf(ctx)}<button class="sbtn small ghost">Abmelden</button></form></nav>`
      : ''}
<main class="ap-wrap">${ok ? html`<p class="pt-flash">${ok}</p>` : ''}${err ? html`<p class="pt-flash ap-err">${err}</p>` : ''}${body}</main>${SUBMIT_GUARD}</body></html>`,
    status,
  );
}

const csrf = (ctx) => html`<input type="hidden" name="_csrf" value="${ctx.app.csrf}">`;
const back = (ctx, path, msg, kind = 'ok') => redirect(ctx.res, `${path}${path.includes('?') ? '&' : '?'}${kind}=${encodeURIComponent(msg)}`);

function agencyContact() {
  const s = getSettings();
  return html`<strong>${s.agency_name}</strong>${s.agency_phone ? html` · <a href="tel:${s.agency_phone}">${s.agency_phone}</a>` : ''}${s.agency_email ? html` · <a href="mailto:${s.agency_email}">${s.agency_email}</a>` : ''}`;
}

/** Anmeldung + Sicherheits-Token + Kill-Switch fuer alle Seiten der App. */
function secure(handler) {
  return async (ctx) => {
    headers(ctx.res);
    if (!rateLimit(`app:${clientIp(ctx.req)}`, 240, 60_000)) return sendErrorPage(ctx.res, 429, 'Zu viele Anfragen', 'Es gab zu viele Anfragen in kurzer Zeit. Bitte warten Sie einen Moment und laden Sie die Seite dann neu.');
    const session = appSession(ctx.req);
    const client = session && get('SELECT * FROM clients WHERE id = ?', session.clientId);
    if (!client) return redirect(ctx.res, '/app');
    if (ctx.req.method === 'POST' && !appCsrfValid(session.id, ctx.body._csrf)) {
      return sendErrorPage(ctx.res, 403, 'Sitzung abgelaufen', 'Bitte laden Sie die Seite neu und versuchen Sie es noch einmal.');
    }
    ctx.app = { client, session, csrf: appCsrf(session.id), retter: retterConfig(client).on };
    if (!serviceState(client).running) return locked(ctx);
    return handler(ctx, client);
  };
}

function locked(ctx) {
  shell(
    ctx,
    `Zugang pausiert – ${ctx.app.client.name}`,
    html`<section class="ap-card ap-lock"><h1>Zugang pausiert</h1>
    <p>Ihr Zugang ist derzeit abgeschaltet, weil keine Zahlung bestätigt ist. Online-Buchung und Anfrageformular sind für Ihre Kundschaft in dieser Zeit nicht erreichbar.</p>
    <p>Sobald die Zahlung bestätigt ist, läuft alles automatisch wieder – Ihre Zeiten, Leistungen und Termine bleiben gespeichert.</p>
    <p>Bitte melden Sie sich bei ${agencyContact()}.</p></section>`,
    { status: 403 },
  );
}

function loginForm(ctx, error = '', status = 200) {
  shell(
    ctx,
    'Anmelden',
    html`<section class="ap-card ap-login"><h1>Anmelden</h1><p class="muted">Mit den Zugangsdaten, die Sie von ${getSettings().agency_name} bekommen haben.</p>
    ${error ? html`<p class="pt-flash ap-err">${error}</p>` : ''}
    <form method="post" action="/app/login" class="sform">
      <label>Benutzername<input name="benutzer" required autocomplete="username" autocapitalize="none" value="${str(ctx.body?.benutzer || '', 60)}"></label>
      <label>Passwort<input name="passwort" type="password" required autocomplete="current-password"></label>
      <button class="sbtn">Anmelden</button></form>${langPicker('/app')}</section>`,
    { status },
  );
}

function entry(ctx) {
  headers(ctx.res);
  if (!appSession(ctx.req)) return loginForm(ctx);
  return secure(home)(ctx);
}

function login(ctx) {
  headers(ctx.res);
  const user = str(ctx.body.benutzer, 60).toLowerCase();
  if (!rateLimit(`app-login:${clientIp(ctx.req)}`, 10, 15 * 60_000) || !rateLimit(`app-login-user:${user}`, 10, 15 * 60_000)) {
    return loginForm(ctx, 'Zu viele Versuche. Bitte 15 Minuten warten.', 429);
  }
  const client = authenticate(user, String(ctx.body.passwort || ''));
  if (!client) return loginForm(ctx, 'Benutzername oder Passwort stimmt nicht.', 401);
  createAppSession(ctx.res, ctx.req, client.id);
  redirect(ctx.res, '/app');
}

// Anmeldung per QR-Code nach der Unterschrift. Erst der Knopf loest den Code ein, damit eine Linkvorschau ihn nicht verbraucht.
function startPage(ctx) {
  headers(ctx.res);
  const client = peekAppStart(ctx.params.token);
  shell(ctx, 'Anmelden', client
    ? html`<section class="ap-card ap-login"><h1>${client.name}</h1><p class="muted">Willkommen. Hier sehen Sie Ihre Termine, pflegen Zeiten und Preise und beantworten Anfragen.</p>
      <form method="post" class="sform"><button class="sbtn">Zu meiner App</button></form></section>`
    : html`<section class="ap-card ap-login"><h1>Dieser Code ist abgelaufen</h1><p class="muted">Bitte melden Sie sich mit Benutzername und Passwort an.</p><p><a class="sbtn" href="/app">Zur Anmeldung</a></p></section>`, { status: client ? 200 : 410 });
}

function startUse(ctx) {
  headers(ctx.res);
  if (!rateLimit(`app-login:${clientIp(ctx.req)}`, 10, 15 * 60_000)) return loginForm(ctx, 'Zu viele Versuche. Bitte 15 Minuten warten.', 429);
  const client = useAppStart(ctx.params.token);
  if (!client) return startPage(ctx);
  createAppSession(ctx.res, ctx.req, client.id);
  redirect(ctx.res, '/app');
}

function logout(ctx) {
  headers(ctx.res);
  const session = appSession(ctx.req);
  if (session && !appCsrfValid(session.id, ctx.body._csrf)) return redirect(ctx.res, '/app');
  destroyAppSession(ctx.req, ctx.res);
  redirect(ctx.res, '/app');
}

// ---------------------------------------------------------------- Start
function bookingRow(ctx, b, { cancel = true } = {}) {
  return html`<tr><td><strong>${b.start}–${b.end}</strong></td><td>${b.service_name}</td>
    <td>${b.customer_name}${b.note ? html`<br><small class="muted">${b.note}</small>` : ''}</td>
    <td>${b.customer_phone ? html`<a href="tel:${b.customer_phone}">${b.customer_phone}</a>` : ''}${b.customer_email ? html`<br><small>${b.customer_email}</small>` : ''}</td>
    ${cancel
      ? html`<td><form method="post" action="/app/termine/${b.id}/stornieren" onsubmit="return confirm(event.submitter?.name === 'retten' ? 'Termin absagen und Ersatz suchen?' : 'Termin wirklich absagen?')">${csrf(ctx)}<div class="pt-actions">${ctx.app.retter ? html`<button class="sbtn small" name="retten" value="1">Absagen, Ersatz suchen</button>` : ''}<button class="sbtn small ghost">${ctx.app.retter ? 'Nur absagen' : 'Absagen'}</button></div></form></td>`
      : ''}</tr>`;
}

function home(ctx, client) {
  const now = nowInTz(client.timezone);
  const st = serviceState(client);
  const todays = all("SELECT * FROM bookings WHERE client_id = ? AND status = 'bestaetigt' AND anonymized = 0 AND date = ? ORDER BY start", client.id, now.date);
  const stats = get(
    `SELECT (SELECT COUNT(*) FROM bookings WHERE client_id = ?1 AND status = 'bestaetigt' AND date BETWEEN ?2 AND ?3) AS woche,
            (SELECT COUNT(*) FROM bookings WHERE client_id = ?1 AND status = 'bestaetigt' AND substr(date,1,7) = ?4 AND source IN ${ONLINE_SOURCES}) AS online,
            (SELECT COUNT(*) FROM inquiries WHERE client_id = ?1 AND status != 'erledigt' AND anonymized = 0) AS offen`,
    client.id, now.date, addDays(now.date, 7), now.date.slice(0, 7),
  );
  const hours = parseHoursJson(client.opening_hours_json);
  const noHours = WEEKDAY_ORDER.every((k) => !hours[k]);
  const noServices = !get('SELECT 1 AS x FROM services WHERE client_id = ? AND active = 1', client.id);
  const link = `${linkBase(ctx.req)}/b/${client.slug}`;
  shell(
    ctx,
    client.name,
    html`<h1>Guten Tag!</h1>
    ${st.status === 'ueberfaellig' ? html`<p class="pt-flash ap-err">Ihre Zahlung ist offen. Ohne bestätigte Zahlung wird Ihr Zugang samt Online-Buchung in Kürze automatisch pausiert.</p>` : ''}
    ${st.status === 'test' && client.paid_until ? html`<p class="pt-flash">Probezeit bis ${formatDateDE(client.paid_until)}.</p>` : ''}
    ${noHours ? html`<p class="pt-flash ap-err">Sie haben noch keine freien Zeiten eingetragen – so kann niemand online buchen. <a href="/app/zeiten">Jetzt eintragen</a></p>` : ''}
    ${noServices ? html`<p class="pt-flash ap-err">Es ist noch keine Leistung aktiv. <a href="/app/leistungen">Leistungen eintragen</a></p>` : ''}
    <section class="pt-kpis">
      <div><span>Termine heute</span><strong>${todays.length}</strong></div>
      <div><span>Nächste 7 Tage</span><strong>${stats.woche}</strong></div>
      <div><span>Online gebucht (Monat)</span><strong>${stats.online}</strong></div>
      <div><span>Offene Anfragen</span><strong>${stats.offen}</strong><small><a href="/app/anfragen">ansehen</a></small></div>
      ${retterTile(client, now.date.slice(0, 7))}
    </section>
    <section class="ap-card"><h2>Heute, ${formatDateDE(now.date, { weekday: true })}</h2>
      ${todays.length ? html`<table class="pt-table"><tbody>${todays.map((b) => bookingRow(ctx, b))}</tbody></table>` : html`<p class="muted">Heute sind keine Termine eingetragen.</p>`}
      <p><a class="sbtn small" href="/app/termine">Alle Termine / Termin eintragen</a></p></section>
    <section class="ap-card"><h2>Ihr Buchungslink</h2>
      <p class="muted">Diesen Link geben Sie Ihrer Kundschaft (WhatsApp, Instagram, Google-Profil, Visitenkarte). Dort wählt man Leistung und freie Zeit – oder schreibt mit dem Assistenten.</p>
      <input class="ap-copy" readonly value="${link}" onclick="this.select()"> <a class="sbtn small ghost" href="${link}" target="_blank" rel="noopener">Öffnen</a></section>`,
    { active: '/app' },
  );
}

// ---------------------------------------------------------------- Termine
function bookingsPage(ctx, client) {
  const now = nowInTz(client.timezone);
  const rows = all(
    "SELECT * FROM bookings WHERE client_id = ? AND status = 'bestaetigt' AND anonymized = 0 AND date BETWEEN ? AND ? ORDER BY date, start LIMIT 400",
    client.id, now.date, addDays(now.date, 90),
  );
  const services = all('SELECT * FROM services WHERE client_id = ? AND active = 1 ORDER BY sort, id', client.id);
  const byDate = new Map();
  for (const b of rows) byDate.set(b.date, [...(byDate.get(b.date) || []), b]);
  shell(
    ctx,
    'Termine',
    html`<h1>Termine</h1>
    <section class="ap-card"><h2>Termin selbst eintragen</h2>
      ${services.length
        ? html`<form method="post" action="/app/termine" class="sform ap-grid">${csrf(ctx)}
        <label>Leistung<select name="service_id">${services.map((s) => html`<option value="${s.id}">${s.name} (${s.duration_min} Min)</option>`)}</select></label>
        <label>Datum<input type="date" name="date" required min="${now.date}" value="${now.date}"></label>
        <label>Uhrzeit<input type="time" name="start" required step="300"></label>
        <label>Name<input name="customer_name" required maxlength="100"></label>
        <label>Telefon<input name="customer_phone" maxlength="40"></label>
        <label>Notiz<input name="note" maxlength="300"></label>
        <label class="ap-check"><input type="checkbox" name="force" value="1"> auch außerhalb der freien Zeiten eintragen (z. B. Stammkundschaft, privat blockieren)</label>
        <button class="sbtn">Eintragen</button></form>`
        : html`<p class="muted">Bitte zuerst eine <a href="/app/leistungen">Leistung</a> anlegen.</p>`}</section>
    <section class="ap-card"><h2>Kommende Termine</h2>
      ${rows.length
        ? [...byDate].map(([date, list]) => html`<h3>${formatDateDE(date, { weekday: true })}</h3><table class="pt-table"><tbody>${list.map((b) => bookingRow(ctx, b))}</tbody></table>`)
        : html`<p class="muted">Keine kommenden Termine.</p>`}</section>`,
    { active: '/app/termine' },
  );
}

function bookingAdd(ctx, client) {
  const b = ctx.body;
  try {
    createBooking(
      client,
      { service_id: b.service_id, date: str(b.date, 10), start: str(b.start, 5), customer_name: b.customer_name, customer_phone: b.customer_phone, note: b.note },
      { source: 'betrieb', force: b.force === '1' },
    );
    back(ctx, '/app/termine', 'Termin eingetragen');
  } catch (err) {
    if (!(err instanceof BookingError)) throw err;
    back(ctx, '/app/termine', err.message, 'err');
  }
}

function bookingCancel(ctx, client) {
  const row = get('SELECT id FROM bookings WHERE id = ? AND client_id = ?', int(ctx.params.id, 0), client.id);
  const refill = ctx.body.retten === '1';
  if (!row || !cancelBooking(row.id, { by: 'betrieb', refill })) return back(ctx, '/app/termine', 'Termin nicht gefunden', 'err');
  back(ctx, refill ? '/app/luecken' : '/app/termine', refill ? 'Termin abgesagt. Der Lücken-Retter sucht jetzt Ersatz.' : 'Termin abgesagt. Der Platz ist wieder frei.');
}

// ---------------------------------------------------------------- Freie Zeiten
const timeValue = (m) => (m === undefined ? '' : fromMinutes(m === 1440 ? 0 : m));

function dayRow(k, text) {
  const iv = parseIntervals(text);
  if (iv.length > 2) {
    return html`<div class="ap-day"><strong>${WEEKDAY_LABELS[k]}</strong><input name="txt_${k}" value="${text}" placeholder="09:00-12:00, 13:00-18:00"></div>`;
  }
  const [a, b] = iv;
  return html`<div class="ap-day"><label class="ap-check"><input type="checkbox" name="open_${k}" value="1" ${a ? raw('checked') : ''}> <strong>${WEEKDAY_LABELS[k]}</strong></label>
    <span><input type="time" name="a1_${k}" value="${timeValue(a?.[0])}" aria-label="von"> – <input type="time" name="e1_${k}" value="${timeValue(a?.[1])}" aria-label="bis"></span>
    <span class="muted">und <input type="time" name="a2_${k}" value="${timeValue(b?.[0])}" aria-label="von"> – <input type="time" name="e2_${k}" value="${timeValue(b?.[1])}" aria-label="bis"></span></div>`;
}

function hoursPage(ctx, client) {
  const hours = parseHoursJson(client.opening_hours_json);
  const today = nowInTz(client.timezone).date;
  const closed = [...closedDateSet(client)].filter((d) => d >= today).sort();
  const opt = (name, values, current, label = String) => html`<select name="${name}">${values.map((v) => html`<option value="${v}" ${Number(current) === v ? raw('selected') : ''}>${label(v)}</option>`)}</select>`;
  shell(
    ctx,
    'Freie Zeiten',
    html`<h1>Freie Zeiten</h1>
    <section class="ap-card"><h2>Wann kann man bei Ihnen buchen?</h2>
      <p class="muted">Haken setzen und Zeiten eintragen. Das zweite Zeitfeld ist für die Zeit nach der Mittagspause. Belegte Termine werden automatisch abgezogen – Doppelbuchungen gibt es nicht.</p>
      <form method="post" action="/app/zeiten">${csrf(ctx)}
        ${WEEKDAY_ORDER.map((k) => dayRow(k, hours[k]))}
        <div class="sform ap-grid ap-top">
          <label>Buchbar frühestens in${opt('min_notice_hours', [0, 1, 2, 3, 6, 12, 24, 48], client.min_notice_hours, (n) => t`${n} Std.`)}</label>
          <label>Buchbar höchstens im Voraus${opt('max_days_ahead', [7, 14, 30, 60, 90, 180], client.max_days_ahead, (n) => t`${n} Tage`)}</label>
          <label>Termine starten alle${opt('slot_interval', [10, 15, 20, 30, 60], client.slot_interval, (n) => t`${n} Min.`)}</label>
          <label>Gleichzeitige Termine (Plätze / Mitarbeitende)${opt('capacity', [1, 2, 3, 4, 5, 6, 8, 10], client.capacity)}</label>
        </div>
        <button class="sbtn">Zeiten speichern</button></form></section>
    <section class="ap-card"><h2>Urlaub und geschlossene Tage</h2>
      <form method="post" action="/app/zeiten/frei" class="sform ap-grid">${csrf(ctx)}
        <label>Von<input type="date" name="von" required min="${today}"></label><label>Bis (leer = nur ein Tag)<input type="date" name="bis" min="${today}"></label>
        <button class="sbtn">Als geschlossen eintragen</button></form>
      ${closed.length
        ? html`<div class="ap-chips">${closed.map((d) => html`<form method="post" action="/app/zeiten/frei/entfernen">${csrf(ctx)}<input type="hidden" name="tag" value="${d}">
            <button class="ap-chip" title="Wieder öffnen">${formatDateDE(d, { weekday: true })} ✕</button></form>`)}</div>`
        : html`<p class="muted">Keine geschlossenen Tage eingetragen.</p>`}</section>`,
    { active: '/app/zeiten' },
  );
}

function hoursSave(ctx, client) {
  const b = ctx.body;
  const hours = {};
  const bad = [];
  for (const k of WEEKDAY_ORDER) {
    let text = '';
    if (b[`txt_${k}`] !== undefined) text = str(b[`txt_${k}`], 100);
    else if (b[`open_${k}`]) {
      const pair = (a, e) => (str(b[a], 5) && str(b[e], 5) ? `${str(b[a], 5)}-${str(b[e], 5)}` : '');
      text = [pair(`a1_${k}`, `e1_${k}`), pair(`a2_${k}`, `e2_${k}`)].filter(Boolean).join(', ');
      if (!text) bad.push(WEEKDAY_LABELS[k]);
    }
    const v = normalizeHoursText(text);
    if (v === null) bad.push(WEEKDAY_LABELS[k]);
    hours[k] = v || '';
  }
  if (bad.length) return back(ctx, '/app/zeiten', `Bitte die Zeiten prüfen bei: ${[...new Set(bad)].map((x) => t(x)).join(', ')} (Ende muss nach dem Anfang liegen).`, 'err');
  updateRow('clients', client.id, {
    opening_hours_json: JSON.stringify(hours),
    min_notice_hours: int(b.min_notice_hours, client.min_notice_hours, { min: 0, max: 168 }),
    max_days_ahead: int(b.max_days_ahead, client.max_days_ahead, { min: 1, max: 365 }),
    slot_interval: int(b.slot_interval, client.slot_interval, { min: 5, max: 120 }),
    capacity: int(b.capacity, client.capacity, { min: 1, max: 50 }),
  }, ['opening_hours_json', 'min_notice_hours', 'max_days_ahead', 'slot_interval', 'capacity']);
  back(ctx, '/app/zeiten', 'Zeiten gespeichert – die Online-Buchung zeigt ab sofort diese freien Zeiten.');
}

function saveClosed(client, dates) {
  const today = nowInTz(client.timezone).date;
  const list = [...new Set(dates)].filter((d) => isDateString(d) && d >= today).sort().slice(0, 400);
  updateRow('clients', client.id, { closed_dates: list.join(', ') }, ['closed_dates']);
}

function closedAdd(ctx, client) {
  const from = str(ctx.body.von, 10);
  const to = str(ctx.body.bis, 10) || from;
  if (!isDateString(from) || !isDateString(to) || to < from) return back(ctx, '/app/zeiten', 'Bitte ein gültiges Datum wählen.', 'err');
  const days = [];
  for (let d = from; d <= to && days.length < 62; d = addDays(d, 1)) days.push(d);
  saveClosed(client, [...closedDateSet(client), ...days]);
  back(ctx, '/app/zeiten', days.length === 1 ? 'Tag als geschlossen eingetragen' : `${days.length} Tage als geschlossen eingetragen`);
}

function closedRemove(ctx, client) {
  const day = str(ctx.body.tag, 10);
  saveClosed(client, [...closedDateSet(client)].filter((d) => d !== day));
  back(ctx, '/app/zeiten', 'Tag ist wieder buchbar');
}

// ---------------------------------------------------------------- Leistungen
function serviceData(b) {
  const price = str(b.price, 20);
  return { name: str(b.name, 120), duration_min: int(b.duration_min, 30, { min: 5, max: 600 }), price_cents: price ? parseMoney(price) : null, description: str(b.description, 300) };
}

function servicesPage(ctx, client) {
  const services = all('SELECT * FROM services WHERE client_id = ? ORDER BY sort, id', client.id);
  const fields = (s) => html`<label>Leistung<input name="name" required maxlength="120" value="${s?.name || ''}"></label>
    <label>Dauer (Minuten)<input type="number" name="duration_min" min="5" max="600" step="5" value="${s?.duration_min || 30}"></label>
    <label>Preis in € (leer = ohne Preis)<input name="price" inputmode="decimal" value="${s?.price_cents != null ? money(s.price_cents, { withSymbol: false }) : ''}"></label>
    <label>Hinweis<input name="description" maxlength="300" value="${s?.description || ''}"></label>`;
  shell(
    ctx,
    'Leistungen',
    html`<h1>Leistungen</h1><p class="muted">Diese Leistungen kann Ihre Kundschaft online buchen. Die Dauer bestimmt, wie lange der Platz belegt ist.</p>
    ${services.map((s) => html`<section class="ap-card ${s.active ? '' : 'ap-off'}"><form method="post" action="/app/leistungen/${s.id}" class="sform ap-grid">${csrf(ctx)}${fields(s)}
      <label class="ap-check"><input type="checkbox" name="active" value="1" ${s.active ? raw('checked') : ''}> online buchbar</label>
      <div class="pt-actions"><button class="sbtn small">Speichern</button><button class="sbtn small ghost" name="loeschen" value="1" onclick="return confirm('Leistung wirklich löschen?')">Löschen</button></div></form></section>`)}
    <section class="ap-card"><h2>Neue Leistung</h2><form method="post" action="/app/leistungen" class="sform ap-grid">${csrf(ctx)}${fields(null)}<button class="sbtn">Hinzufügen</button></form></section>`,
    { active: '/app/leistungen' },
  );
}

function serviceAdd(ctx, client) {
  const d = serviceData(ctx.body);
  if (!d.name) return back(ctx, '/app/leistungen', 'Bitte einen Namen eintragen.', 'err');
  if (get('SELECT COUNT(*) AS n FROM services WHERE client_id = ?', client.id).n >= 100) return back(ctx, '/app/leistungen', 'Höchstens 100 Leistungen.', 'err');
  const sort = get('SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM services WHERE client_id = ?', client.id).n;
  insertRow('services', { client_id: client.id, ...d, sort });
  back(ctx, '/app/leistungen', 'Leistung hinzugefügt');
}

function serviceUpdate(ctx, client) {
  const sid = int(ctx.params.sid, 0);
  if (!get('SELECT id FROM services WHERE id = ? AND client_id = ?', sid, client.id)) return back(ctx, '/app/leistungen', 'Leistung nicht gefunden', 'err');
  if (ctx.body.loeschen) {
    run('DELETE FROM services WHERE id = ? AND client_id = ?', sid, client.id);
    return back(ctx, '/app/leistungen', 'Leistung gelöscht');
  }
  const d = serviceData(ctx.body);
  if (!d.name) return back(ctx, '/app/leistungen', 'Bitte einen Namen eintragen.', 'err');
  updateRow('services', sid, { ...d, active: ctx.body.active ? 1 : 0 }, ['name', 'duration_min', 'price_cents', 'description', 'active']);
  back(ctx, '/app/leistungen', 'Leistung gespeichert');
}

// ---------------------------------------------------------------- Anfragen
function inquiriesPage(ctx, client) {
  const list = all("SELECT * FROM inquiries WHERE client_id = ? AND anonymized = 0 ORDER BY (status = 'erledigt'), urgent DESC, id DESC LIMIT 80", client.id);
  shell(
    ctx,
    'Anfragen',
    html`<h1>Anfragen</h1><p class="muted">Nachrichten aus dem Kontaktformular und vom Assistenten auf Ihrer Buchungsseite.</p>
    ${list.length
      ? list.map((i) => html`<article class="pt-inq ${i.status === 'erledigt' ? 'done' : ''} ${i.urgent ? 'urgent' : ''}">
        <header><strong>${i.name}</strong> · <span class="pt-tag">${INQUIRY_CATEGORIES[i.category]?.label || i.category || 'Anfrage'}</span>${i.urgent && i.category !== 'notfall' ? html` <span class="pt-tag red">dringend</span>` : ''}
          <small>${formatTimestampDE(i.created_at, client.timezone)} · ${INQUIRY_STATUS[i.status]}</small></header>
        <p>${i.message}</p>
        <p class="small">${i.phone ? html`📞 <a href="tel:${i.phone}">${i.phone}</a> ` : ''}${i.email ? html`✉️ <a href="mailto:${i.email}">${i.email}</a>` : ''}</p>
        ${i.email && i.status !== 'erledigt'
          ? html`<details><summary>Antworten</summary><form method="post" action="/app/anfragen/${i.id}/antwort" class="sform">${csrf(ctx)}
            <label>Ihre Antwort an ${i.email}<textarea name="text" rows="5" required maxlength="4000">${i.reply_draft || ''}</textarea></label>
            <button class="sbtn small">Antwort senden</button></form></details>`
          : ''}
        <form method="post" action="/app/anfragen/${i.id}" class="pt-actions">${csrf(ctx)}
          ${i.status !== 'erledigt' ? html`<button class="sbtn small" name="status" value="erledigt">✓ Erledigt</button>` : html`<button class="sbtn small ghost" name="status" value="neu">Wieder öffnen</button>`}
          ${i.status === 'neu' ? html`<button class="sbtn small ghost" name="status" value="in_arbeit">In Bearbeitung</button>` : ''}</form></article>`)
      : html`<p class="muted">Noch keine Anfragen.</p>`}`,
    { active: '/app/anfragen' },
  );
}

function inquiryStatus(ctx, client) {
  const status = str(ctx.body.status, 20);
  if (INQUIRY_STATUS[status]) run('UPDATE inquiries SET status = ? WHERE id = ? AND client_id = ?', status, int(ctx.params.id, 0), client.id);
  back(ctx, '/app/anfragen', 'Gespeichert');
}

async function inquiryReply(ctx, client) {
  const i = get('SELECT * FROM inquiries WHERE id = ? AND client_id = ? AND anonymized = 0', int(ctx.params.id, 0), client.id);
  const text = str(ctx.body.text, 4000);
  if (!i || !i.email || text.length < 2) return back(ctx, '/app/anfragen', 'Antwort konnte nicht gesendet werden.', 'err');
  if (!rateLimit(`app-reply:${client.id}`, 60, 60 * 60_000)) return back(ctx, '/app/anfragen', 'Zu viele Antworten in kurzer Zeit – bitte später erneut.', 'err');
  const sent = await sendMail({ to: i.email, subject: `Ihre Anfrage bei ${client.name}`, text, replyTo: client.notify_email || client.email || undefined });
  if (!sent) {
    const why = mailConfigured() ? 'Die E-Mail konnte nicht gesendet werden.' : 'Der E-Mail-Versand ist noch nicht eingerichtet.';
    return back(ctx, '/app/anfragen', `${why} Bitte antworten Sie direkt per Telefon oder aus Ihrem eigenen E-Mail-Programm.`, 'err');
  }
  run("UPDATE inquiries SET status = 'erledigt' WHERE id = ?", i.id);
  back(ctx, '/app/anfragen', `Antwort an ${i.email} gesendet`);
}

// ---------------------------------------------------------------- Konto
function accountPage(ctx, client) {
  const info = loginInfo(client.id);
  const st = serviceState(client);
  const meta = clientMeta(client.id);
  shell(
    ctx,
    'Konto',
    html`<h1>Konto</h1>
    <section class="ap-card"><h2>${client.name}</h2>
      <p>Benutzername: <strong>${info?.username || ''}</strong><br>
      Status: <strong>${st.status === 'ueberfaellig' ? 'Zahlung offen' : st.status === 'test' ? 'Probezeit' : 'Aktiv'}</strong>${client.paid_until ? html` · läuft bis ${formatDateDE(client.paid_until)}` : ''}</p>
      <p class="small">Buchungsseite: <a href="/b/${client.slug}" target="_blank" rel="noopener">${linkBase(ctx.req)}/b/${client.slug}</a>${meta.site_enabled === '1' ? html`<br>Website: <a href="/w/${client.slug}" target="_blank" rel="noopener">${linkBase(ctx.req)}/w/${client.slug}</a>` : ''}</p>
      <p class="muted small">Fragen zu Vertrag, Rechnung oder Technik: ${agencyContact()}</p></section>
    <section class="ap-card" id="sprache"><h2>Sprache</h2>${langPicker('/app/konto')}</section>
    <section class="ap-card"><h2>Passwort ändern</h2>
      <form method="post" action="/app/konto/passwort" class="sform">${csrf(ctx)}
        <label>Aktuelles Passwort<input type="password" name="alt" required autocomplete="current-password"></label>
        <label>Neues Passwort (mindestens ${APP_MIN_PASSWORD} Zeichen)<input type="password" name="neu" required minlength="${APP_MIN_PASSWORD}" autocomplete="new-password"></label>
        <label>Neues Passwort wiederholen<input type="password" name="neu2" required autocomplete="new-password"></label>
        <button class="sbtn">Passwort ändern</button></form></section>`,
    { active: '/app/konto' },
  );
}

function passwordSave(ctx, client) {
  if (!rateLimit(`app-pw:${client.id}`, 10, 15 * 60_000)) return back(ctx, '/app/konto', 'Zu viele Versuche. Bitte 15 Minuten warten.', 'err');
  if (String(ctx.body.neu || '') !== String(ctx.body.neu2 || '')) return back(ctx, '/app/konto', 'Die neuen Passwörter stimmen nicht überein.', 'err');
  try {
    changePassword(client.id, String(ctx.body.alt || ''), String(ctx.body.neu || ''), ctx.app.session.id);
    back(ctx, '/app/konto', 'Passwort geändert');
  } catch (err) {
    back(ctx, '/app/konto', err.message, 'err');
  }
}
