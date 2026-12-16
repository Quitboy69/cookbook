import { html, raw } from '../lib/html.js';
import { STATUS_LABELS } from '../services/billing.js';
import { LEAD_STATUS } from '../services/leads.js';
import { getSettings } from '../settings.js';

const NAV = [
  ['/admin', 'Übersicht', 'dashboard'],
  ['/admin/leads', 'Leads', 'leads'],
  ['/admin/angebote', 'Angebote', 'angebote'],
  ['/admin/kunden', 'Kunden', 'kunden'],
  ['/admin/kalender', 'Kalender', 'kalender'],
  ['/admin/buchungen', 'Buchungen', 'buchungen'],
  ['/admin/anfragen', 'Anfragen', 'anfragen'],
  ['/admin/social', 'Social Media', 'social'],
  ['/admin/aufgaben', 'Aufgaben & IT', 'aufgaben'],
  ['/admin/automationen', 'Automationen', 'automationen'],
  ['/admin/finanzen', 'Finanzen', 'finanzen'],
  ['/admin/leistungen', 'Leistungen & Preise', 'leistungen'],
  ['/admin/protokoll', 'Protokoll', 'protokoll'],
  ['/admin/einstellungen', 'Einstellungen', 'einstellungen'],
];

export function csrfField(ctx) {
  return html`<input type="hidden" name="_csrf" value="${ctx.csrf}">`;
}

/** Kleines POST-Formular mit nur einem Knopf. */
export function postButton(ctx, action, label, { cls = 'btn', confirm = '', fields = {} } = {}) {
  return html`<form method="post" action="${action}" class="inline"${confirm ? raw(` onsubmit="return confirm(${html`${JSON.stringify(confirm)}`})"`) : ''}>
    ${csrfField(ctx)}${Object.entries(fields).map(([k, v]) => html`<input type="hidden" name="${k}" value="${v}">`)}
    <button class="${cls}">${label}</button></form>`;
}

export function flash(ctx) {
  const ok = ctx.query.get('ok');
  const err = ctx.query.get('err');
  return html`${ok ? html`<div class="flash ok">${ok}</div>` : ''}${err ? html`<div class="flash err">${err}</div>` : ''}`;
}

export function page(ctx, { title, active, body, actions = '' }) {
  const s = getSettings();
  return html`<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${title} · ${s.agency_name}</title>
<link rel="stylesheet" href="/assets/admin.css">
</head>
<body>
<div class="shell">
  <nav class="side">
    <div class="brand"><span class="logo">◆</span> ${s.agency_name}</div>
    <div class="nav-links">
      ${NAV.map(([href, label, key]) => html`<a href="${href}" class="${key === active ? 'active' : ''}">${label}</a>`)}
    </div>
    <form method="post" action="/logout" class="logout">${csrfField(ctx)}<button class="link">Abmelden</button></form>
  </nav>
  <main>
    <header class="top"><h1>${title}</h1><div class="actions">${actions}</div></header>
    ${flash(ctx)}
    ${body}
  </main>
</div>
</body>
</html>`;
}

export function statusBadge(status) {
  return html`<span class="badge s-${status}">${STATUS_LABELS[status] || status}</span>`;
}

export function leadBadge(status) {
  return html`<span class="badge l-${status}">${LEAD_STATUS[status] || status}</span>`;
}

export function scorePill(score, { invert = false } = {}) {
  if (score === null || score === undefined) return html`<span class="muted">–</span>`;
  const good = invert ? score < 40 : score >= 70;
  const mid = invert ? score < 70 : score >= 40;
  return html`<span class="score ${good ? 'good' : mid ? 'mid' : 'bad'}">${score}</span>`;
}

export function input(label, name, value = '', { type = 'text', required = false, placeholder = '', help = '', attrs = '' } = {}) {
  return html`<label class="field"><span>${label}${required ? ' *' : ''}</span>
    <input type="${type}" name="${name}" value="${value ?? ''}" ${required ? raw('required') : ''} placeholder="${placeholder}" ${raw(attrs)}>
    ${help ? html`<small>${help}</small>` : ''}</label>`;
}

export function textarea(label, name, value = '', { rows = 4, help = '', placeholder = '' } = {}) {
  return html`<label class="field"><span>${label}</span>
    <textarea name="${name}" rows="${rows}" placeholder="${placeholder}">${value ?? ''}</textarea>
    ${help ? html`<small>${help}</small>` : ''}</label>`;
}

/** options: Objekt {wert: label} oder Array [[wert, label], ...] – Array behaelt die Reihenfolge (z. B. Kunden nach Name). */
export function select(label, name, options, selected, { help = '' } = {}) {
  return html`<label class="field"><span>${label}</span>
    <select name="${name}">${(Array.isArray(options) ? options : Object.entries(options)).map(([v, l]) => html`<option value="${v}" ${String(v) === String(selected ?? '') ? raw('selected') : ''}>${l}</option>`)}</select>
    ${help ? html`<small>${help}</small>` : ''}</label>`;
}

export function empty(text) {
  return html`<div class="empty">${text}</div>`;
}

/** Erster Start ohne Passwort: Passwort festlegen. */
export function setupPage(error = '') {
  const s = getSettings();
  return html`<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Einrichtung · Agentur-Cockpit</title><link rel="stylesheet" href="/assets/admin.css"></head>
<body class="login-body">
<form method="post" action="/einrichtung" class="login card">
  <div class="brand big"><span class="logo">◆</span> Willkommen!</div>
  <p class="muted">Erster Start: Lege dein Passwort für das Cockpit fest. Es schützt deine Leads, Kunden und Rechnungen.</p>
  ${error ? html`<div class="flash err">${error}</div>` : ''}
  <label class="field"><span>Name deiner Agentur</span><input name="agency_name" value="${s.agency_name}" required></label>
  <label class="field"><span>Neues Passwort (mind. 8 Zeichen)</span><input type="password" name="password" minlength="8" autofocus required autocomplete="new-password"></label>
  <label class="field"><span>Passwort wiederholen</span><input type="password" name="password2" minlength="8" required autocomplete="new-password"></label>
  <button class="btn primary wide">Los geht's</button>
  <p class="muted small">Tipp: Schreib dir das Passwort auf. Ohne Passwort kommst du nicht mehr in das Cockpit.</p>
</form>
</body></html>`;
}

export function loginPage(error = '', next = '') {
  const s = getSettings();
  return html`<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Anmelden · ${s.agency_name}</title><link rel="stylesheet" href="/assets/admin.css"></head>
<body class="login-body">
<form method="post" action="/login${next ? `?next=${encodeURIComponent(next)}` : ''}" class="login card">
  <div class="brand big"><span class="logo">◆</span> ${s.agency_name}</div>
  <p class="muted">Agentur-Cockpit – nur für dich.</p>
  ${error ? html`<div class="flash err">${error}</div>` : ''}
  <label class="field"><span>Passwort</span><input type="password" name="password" autofocus required autocomplete="current-password"></label>
  <button class="btn primary wide">Anmelden</button>
</form>
</body></html>`;
}
