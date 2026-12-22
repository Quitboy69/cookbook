import { baseIsLive } from '../config.js';
import { escapeHtml, html, raw } from '../lib/html.js';
import { lang, LANGS, t, tr } from '../lib/i18n.js';
import { SHELL, shellCan } from '../lib/shell.js';
import { STATUS_LABELS } from '../services/billing.js';
import { LEAD_STATUS } from '../services/leads.js';
import { getSettings } from '../settings.js';

const UI_LANGS = Object.entries(LANGS).filter(([, l]) => l.ui);

const ICONS = {
  scan: '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M7 12h10"/>',
  mikro: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  leads: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  angebote: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  kunden: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>',
  kalender: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  buchungen: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  anfragen: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  social: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  aufgaben: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m8 12 3 3 5-6"/>',
  automationen: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  finanzen: '<path d="M2 20h20M5 20V10M11 20V4M17 20v-7"/>',
  leistungen: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="8" cy="8" r="1.5"/>',
  protokoll: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  mehr: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  live: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  tour: '<circle cx="6" cy="19" r="2.2"/><circle cx="18" cy="5" r="2.2"/><path d="M8.2 19H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.8"/>',
  show: '<path d="M4 4h16v11H4zM12 15v5M8 20h8"/><path d="m10.5 7.2 4 2.3-4 2.3z"/>',
  online: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.7 3.9 5.7 3.9 9s-1.3 6.3-3.9 9c-2.6-2.7-3.9-5.7-3.9-9S9.4 5.7 12 3z"/>',
  suche: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  einstellungen: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
};

const NAV = [
  ['Vertrieb'],
  ['/admin', 'Übersicht', 'dashboard'],
  ['/admin/leads', 'Leads', 'leads'],
  ['/admin/tour', 'Besuchstour', 'tour'],
  ['/admin/show', 'Vorführung', 'show'],
  ['/admin/angebote', 'Angebote', 'angebote'],
  ['/admin/kunden', 'Kunden', 'kunden'],
  ['Betrieb'],
  ['/admin/kalender', 'Kalender', 'kalender'],
  ['/admin/buchungen', 'Buchungen', 'buchungen'],
  ['/admin/anfragen', 'Anfragen', 'anfragen'],
  ['/admin/social', 'Social Media', 'social'],
  ['/admin/aufgaben', 'Aufgaben & IT', 'aufgaben'],
  ['/admin/automationen', 'Automationen', 'automationen'],
  ['Geschäft'],
  ['/admin/finanzen', 'Finanzen', 'finanzen'],
  ['/admin/leistungen', 'Leistungen & Preise', 'leistungen'],
  ['System'],
  ['/admin/online', 'Online-Zugang', 'online'],
  ['/admin/protokoll', 'Protokoll', 'protokoll'],
  ['/admin/einstellungen', 'Einstellungen', 'einstellungen'],
];

// Kopfzeilen fuer das installierbare Cockpit (iPhone 14/15: Home-Bildschirm, Vollbild, Statusleiste).
export function appHead() {
  return raw(`<link rel="manifest" href="/manifest.webmanifest">
<link rel="apple-touch-icon" href="/icons/cockpit-180.png">
<link rel="icon" type="image/png" sizes="192x192" href="/icons/cockpit-192.png">
<meta name="theme-color" content="#150c2b">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Cockpit">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="format-detection" content="telephone=no">`);
}

// Nach dem Absenden: Button sperren (kein Doppel-Absenden) und bei langsamen Aktionen „laeuft …" zeigen.
export const SUBMIT_GUARD = raw(`<script>document.addEventListener('submit',function(e){var f=e.target,b=e.submitter;if(f.target||e.defaultPrevented)return;setTimeout(function(){if(!b)return;b.disabled=true;b.dataset.guard='1';var t=b.dataset.busy||f.dataset.busy;if(t){b.dataset.label=b.textContent;b.textContent=t;b.classList.add('busy')}},0)});window.addEventListener('pageshow',function(){document.querySelectorAll('button[data-guard]').forEach(function(b){if(b.dataset.label)b.textContent=b.dataset.label;b.disabled=false;b.classList.remove('busy');delete b.dataset.guard})})</script>`);

/** Gewaehltes Design (dunkel/hell) und Diskret-Modus vor dem ersten Zeichnen setzen – kein Aufblitzen. */
export const THEME_INIT = raw("<script>try{var h=document.documentElement;h.dataset.theme=localStorage.getItem('theme')||'dark';var g=window.cockpitGeraet;if(g){h.dataset.geraet=g.name;if(g.randlos)h.dataset.randlos='1';if(g.glas)h.dataset.glas='1'}if(localStorage.getItem('diskret')==='1')h.dataset.diskret='1'}catch(e){document.documentElement.dataset.theme='dark'}</script>");

const svg = (key) => raw(`<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[key]}</svg>`);

/** Bereiche und Aktionen fuer die Schnellsuche, dazu das Skript fuer Live-Hinweise. */
export function cockpitData(ctx) {
  const data = {
    csrf: ctx.csrf,
    lesen: shellCan('lesen'),
    pages: [
      ...NAV.filter(([, , key]) => key).map(([url, title]) => ({ group: t('Bereiche'), title: t(title), url })),
      { group: t('Bereiche'), title: t('Stadtpuls'), sub: t('Live-Ansicht im Vollbild'), url: '/admin/live' },
      { group: t('Aktionen'), title: t('Leads suchen'), sub: t('Betriebe in einer Stadt finden'), url: '/admin/leads/suche' },
      { group: t('Aktionen'), title: t('Lead anlegen'), url: '/admin/leads/neu' },
      { group: t('Aktionen'), title: t('Kunde anlegen'), url: '/admin/kunden/neu' },
      { group: t('Aktionen'), title: t('Angebot schreiben'), url: '/admin/angebote/neu' },
      ...UI_LANGS.filter(([code]) => code !== lang()).map(([code, l]) => ({ group: t('Sprache'), title: l.name, url: `/sprache/${code}?zurueck=/admin` })),
    ],
  };
  return html`${raw(`<script type="application/json" id="cockpit">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`)}<script type="module" src="/assets/live.js"></script>`;
}

/** Sprachauswahl: jede Sprache mit ihrem eigenen Namen, die Wahl gilt fuer dieses Geraet. */
export function langPicker(back, list = UI_LANGS) {
  return raw(`<nav class="sprachen" aria-label="${t('Sprache')}">${list
    .map(([code, l]) => `<a href="/sprache/${code}?zurueck=${encodeURIComponent(back)}" lang="${code}" title="${l.name}"${code === lang() ? ' aria-current="true"' : ''}>${l.short || l.name}</a>`)
    .join('')}</nav>`);
}

export function csrfField(ctx) {
  return html`<input type="hidden" name="_csrf" value="${ctx.csrf}">`;
}

/** Knopf fuer Preisliste, Schild oder Visitenkarte. scan: was gebraucht wird (leistungen zeiten kontakt); url: dort speichern, sonst ins Formular eintragen. */
export function scanButton(label, { scan, url, category, name, replace, form, title, cls = 'btn' }) {
  const data = { scan, url, branche: category, name, ersetzen: replace ? '1' : null, form, titel: title && t(title) };
  return html`<button type="button" class="${cls}" ${raw(Object.entries(data).filter(([, v]) => v).map(([k, v]) => `data-${k}="${escapeHtml(v)}"`).join(' '))}>${svg('scan')}${label}</button><link rel="stylesheet" href="/assets/scan.css"><script type="module" src="/assets/scan.js"></script>`;
}

/** Diktieren in ein Textfeld – nur im Mac- und Windows-Programm sichtbar */
export function micButton(field, { cls = 'btn' } = {}) {
  return html`<button type="button" class="${cls} mikro" data-braucht="diktat" data-diktat="${field}" data-fertig="${t('Fertig')}" data-fehler="${t('Diktat nicht möglich')}" hidden>${svg('mikro')}<span>Sprechen</span></button>`;
}

/** Teilen ueber das Betriebssystem: AirDrop, Nachrichten, WhatsApp … */
export function shareButton(url, title, { cls = 'btn small' } = {}) {
  return html`<button type="button" class="${cls}" data-braucht="teilen" data-teilen="${url}" data-titel="${title}" hidden>Teilen</button>`;
}

/** Kleines POST-Formular mit nur einem Knopf. */
export function postButton(ctx, action, label, { cls = 'btn', confirm = '', fields = {}, busy = '' } = {}) {
  return html`<form method="post" action="${action}" class="inline"${confirm ? raw(` onsubmit="return confirm(${escapeHtml(JSON.stringify(tr(confirm)))})"`) : ''}>
    ${csrfField(ctx)}${Object.entries(fields).map(([k, v]) => html`<input type="hidden" name="${k}" value="${v}">`)}
    <button class="${cls}"${busy ? raw(` data-busy="${escapeHtml(tr(busy))}"`) : ''}>${label}</button></form>`;
}

export function flash(ctx) {
  const ok = ctx.query.get('ok');
  const err = ctx.query.get('err');
  return html`${ok ? html`<div class="flash ok">${ok}</div>` : ''}${err ? html`<div class="flash err">${err}</div>` : ''}`;
}

// Tab-Leiste unten auf dem iPhone (14/15): die vier wichtigsten Bereiche + „Mehr“ mit allem anderen.
const TABS = [
  ['/admin', 'Start', 'dashboard'],
  ['/admin/kunden', 'Kunden', 'kunden'],
  ['/admin/leads', 'Leads', 'leads'],
  ['/admin/automationen', 'Workflows', 'automationen'],
  ['/admin/mehr', 'Mehr', 'mehr'],
];
const THEME_TOGGLE = "var r=document.documentElement,t=r.dataset.theme==='dark'?'light':'dark';r.dataset.theme=t;try{localStorage.setItem('theme',t)}catch(e){}";

/** hero ersetzt die Kopfzeile (eigene Ueberschrift), head ergaenzt Stylesheets. */
export function page(ctx, { title, active, body, actions = '', hero = '', head = '' }) {
  const s = getSettings();
  const tab = TABS.some(([, , key]) => key === active) ? active : 'mehr';
  return html`<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<title>${title} · ${s.agency_name}</title>
${appHead()}
<link rel="stylesheet" href="/assets/admin.css">${head}${THEME_INIT}
</head>
<body>
<div class="shell">
  <nav class="side">
    <div class="brand"><span class="logo">◆</span> ${s.agency_name}</div>
    <button type="button" class="suche" data-suche aria-label="Suchen">${svg('suche')}<span>Suchen</span><kbd data-taste></kbd></button>
    <div class="nav-links">
      ${NAV.map(([href, label, key]) =>
        key
          ? html`<a href="${href}" class="${key === active ? 'active' : ''}">${svg(key)}${label}${key === 'online' && baseIsLive() ? raw(`<i class="nav-live" title="${t('Online')}"></i>`) : ''}</a>`
          : html`<span class="grp">${href}</span>`,
      )}
    </div>
    <div class="side-foot">
      <form method="post" action="/logout" class="logout">${csrfField(ctx)}<button class="link">Abmelden</button></form>
      <button type="button" class="link" title="Helles / dunkles Design" aria-label="Helles / dunkles Design" onclick="${THEME_TOGGLE}">◐</button>
    </div>
  </nav>
  <main>
    ${hero ? html`${flash(ctx)}${hero}` : html`<header class="top"><h1>${title}</h1><div class="actions">${actions}</div></header>${flash(ctx)}`}
    ${body}
  </main>
</div>
<nav class="tabbar" aria-label="Schnellzugriff">${TABS.map(([href, label, key]) => html`<a href="${href}" class="${key === tab ? 'active' : ''}"${key === tab ? raw(' aria-current="page"') : ''}>${svg(key)}<span>${label}</span></a>`)}</nav>
${cockpitData(ctx)}${SUBMIT_GUARD}
</body>
</html>`;
}

/** „Mehr“-Seite fuer das iPhone: alle Bereiche als grosse Kacheln, dazu Design und Abmelden. */
export function morePage(ctx) {
  const groups = [];
  for (const [href, label, key] of NAV) {
    if (!key) groups.push({ name: href, items: [] });
    else groups[groups.length - 1].items.push([href, label, key]);
  }
  const body = html`${groups.map((g) => html`<section class="more-group"><h2>${g.name}</h2><div class="more-grid">
    ${g.items.map(([href, label, key]) => html`<a class="more-tile" href="${href}">${svg(key)}<span>${label}</span></a>`)}
  </div></section>`)}
  <section class="more-group" id="sprache"><h2>Sprache</h2>${langPicker('/admin/mehr')}</section>
  <section class="more-group"><h2>Konto</h2><div class="more-actions">
    <button type="button" class="btn" onclick="${THEME_TOGGLE}">◐ Hell / Dunkel</button>
    <form method="post" action="/logout">${csrfField(ctx)}<button class="btn danger">Abmelden</button></form>
  </div></section>`;
  return page(ctx, { title: 'Mehr', active: 'mehr', body });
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
export function select(label, name, options, selected, { help = '', required = false } = {}) {
  return html`<label class="field"><span>${label}</span>
    <select name="${name}" ${required ? raw('required') : ''}>${(Array.isArray(options) ? options : Object.entries(options)).map(([v, l]) => html`<option value="${v}" ${String(v) === String(selected ?? '') ? raw('selected') : ''}>${l}</option>`)}</select>
    ${help ? html`<small>${help}</small>` : ''}</label>`;
}

export function empty(text) {
  return html`<div class="empty">${text}</div>`;
}

/** Hinter der Anmeldung liegt die eigene Stadt bei Nacht (sobald sie einmal geladen wurde). */
const LOGIN_CITY = html`<div class="login-stadt"><canvas id="stadt" aria-hidden="true"></canvas></div><script type="module" src="/assets/login.js"></script>`;

/** Erster Start ohne Passwort: Passwort festlegen. */
export function setupPage(error = '') {
  const s = getSettings();
  return html`<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<title>Einrichtung · Agentur-Cockpit</title>${appHead()}<link rel="stylesheet" href="/assets/admin.css">${THEME_INIT}</head>
<body class="login-body">${LOGIN_CITY}
<form method="post" action="/einrichtung" class="login card">
  <div class="brand big"><span class="logo">◆</span> Willkommen!</div>
  <p class="muted">Erster Start: Lege dein Passwort für das Cockpit fest. Es schützt deine Leads, Kunden und Rechnungen.</p>
  ${error ? html`<div class="flash err">${error}</div>` : ''}
  <label class="field"><span>Name deiner Agentur</span><input name="agency_name" value="${s.agency_name}" required></label>
  <label class="field"><span>Neues Passwort (mind. 8 Zeichen)</span><input type="password" name="password" minlength="8" autofocus required autocomplete="new-password"></label>
  <label class="field"><span>Passwort wiederholen</span><input type="password" name="password2" minlength="8" required autocomplete="new-password"></label>
  <button class="btn primary wide">Cockpit einrichten</button>
  <p class="muted small">Tipp: Bewahre das Passwort sicher auf. Ohne Passwort ist kein Zugang zum Cockpit möglich.</p>
  ${langPicker('/einrichtung')}
</form>
</body></html>`;
}

export function loginPage(ctx, error = '', next = '') {
  const s = getSettings();
  return html`<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<title>Anmelden · ${s.agency_name}</title>${appHead()}<link rel="stylesheet" href="/assets/admin.css">${THEME_INIT}</head>
<body class="login-body">${LOGIN_CITY}
<form method="post" action="/login${next ? `?next=${encodeURIComponent(next)}` : ''}" class="login card">
  <div class="brand big"><span class="logo">◆</span> ${s.agency_name}</div>
  <p class="muted">Anmeldung für das Team</p>
  ${error ? html`<div class="flash err">${error}</div>` : ''}
  <label class="field"><span>Passwort</span><input type="password" name="password" autofocus required autocomplete="current-password"></label>
  <button class="btn primary wide">Anmelden</button>
  ${SHELL ? html`<button type="button" class="btn wide" data-braucht="touchid" data-anmelden="${next || '/admin'}" hidden>${SHELL === 'mac' ? 'Mit Touch ID anmelden' : 'Mit Windows Hello anmelden'}</button><script type="module" src="/assets/geraet.js"></script>` : ''}
  ${langPicker(`/login${next ? `?next=${encodeURIComponent(next)}` : ''}`)}
</form>
</body></html>`;
}
