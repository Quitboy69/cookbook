// Online-Zugang: ein Schalter, und Handys erreichen Buchungsseiten, Kunden-App und Vorfuehrung von ueberall.
import { baseIsLive, config, isLocalUrl, setByEnv } from '../config.js';
import { REAL_CLIENTS, all, logEvent } from '../db.js';
import { html, raw } from '../lib/html.js';
import { redirect, redirectMsg, sendHtml, sendJson, str } from '../lib/http.js';
import { t } from '../lib/i18n.js';
import { qrSvg } from '../lib/qr.js';
import { heuteEnabled } from '../services/network.js';
import { TunnelError, cancelLogin, claimAddress, cleanHost, connectAccount, releaseAddress, startTunnel, stopTunnel, tunnelState } from '../services/tunnel.js';
import { getSettings, saveInternalSettings } from '../settings.js';
import { csrfField, input, page, postButton, shareButton } from '../views/layout.js';
import { landingEnabled } from './public-site.js';

export function registerOnline(r) {
  r.get('/admin/online', onlinePage);
  r.get('/admin/online/stand', (ctx) => {
    const state = tunnelState();
    sendJson(ctx.res, { phase: state.phase, live: baseIsLive(), busy: busy(state), teile: { status: String(statusCard(ctx, state)), eigene: String(ownCard(ctx, state)) } });
  });
  r.post('/admin/online/start', (ctx) => attempt(ctx, () => {
    startTunnel(ctx.body.art === 'probe' || !tunnelState().domain.ready ? 'probe' : 'domain');
    logEvent('online', 'Online-Zugang eingeschaltet');
  }));
  r.post('/admin/online/stopp', (ctx) => attempt(ctx, () => {
    stopTunnel();
    logEvent('online', 'Online-Zugang ausgeschaltet');
  }));
  r.post('/admin/online/verbinden', (ctx) => attempt(ctx, connectAccount, '#eigene'));
  r.post('/admin/online/abbrechen', (ctx) => attempt(ctx, cancelLogin, '#eigene'));
  r.post('/admin/online/adresse', claim);
  r.post('/admin/online/trennen', (ctx) => attempt(ctx, async () => {
    await releaseAddress();
    logEvent('online', 'Eigene Adresse getrennt');
  }, '#eigene'));
  r.post('/admin/online/cockpit', (ctx) => attempt(ctx, () => {
    const on = ctx.body.frei === '1';
    saveInternalSettings({ online_cockpit: on ? '1' : null });
    logEvent('online', on ? 'Cockpit für unterwegs freigegeben' : 'Cockpit für unterwegs gesperrt');
  }, '#unterwegs'));
}

const back = (ctx) => (/^\/admin\/(?![/\\])/.test(ctx.body.zurueck || '') ? ctx.body.zurueck : '/admin/online');

async function attempt(ctx, action, anchor = '') {
  try {
    await action();
    redirect(ctx.res, back(ctx) + anchor);
  } catch (err) {
    if (!(err instanceof TunnelError)) throw err;
    redirectMsg(ctx.res, back(ctx) + anchor, err.message, 'err');
  }
}

async function claim(ctx) {
  const value = str(ctx.body.adresse, 260);
  try {
    const host = await claimAddress(value, { overwrite: ctx.body.ersetzen === '1' });
    logEvent('online', `Eigene Adresse eingerichtet: ${host}`);
    redirectMsg(ctx.res, '/admin/online', t`Deine Adresse ${host} ist eingerichtet.`);
  } catch (err) {
    if (!(err instanceof TunnelError)) throw err;
    const host = cleanHost(value);
    if (err.code === 'belegt' && host) return redirect(ctx.res, `/admin/online?belegt=${encodeURIComponent(host)}#eigene`);
    redirectMsg(ctx.res, '/admin/online#eigene', err.message, 'err');
  }
}

const busy = (s) => ['laedt', 'verbindet'].includes(s.phase) || (s.phase === 'online' && s.checked === false) || ['laedt', 'wartet'].includes(s.login.phase);

/** Feste Adresse aus den Einstellungen oder der .env: Dann laeuft das Cockpit auf einem Server und braucht keinen Schalter. */
function fixedAddress() {
  const url = String((setByEnv('base_url') ? process.env.BASE_URL : getSettings().base_url) || '').trim().replace(/\/+$/, '');
  return url && !isLocalUrl(url) ? url : null;
}

const sign = (word) => html`<span class="schild-faden" aria-hidden="true"></span><span class="schild-karte">${word}</span>`;
const copy = (text) => html`<button type="button" class="btn small" data-kopieren="${text}">Kopieren</button>${/^https?:/.test(text) ? shareButton(text, getSettings().agency_name) : ''}`;

/** Der Schalter: ein Ladenschild, das sich beim Klick umdreht. */
function statusCard(ctx, s) {
  const fixed = fixedAddress();
  const shell = (phase, left, right, extra = '') => html`<section class="card on-karte" data-phase="${phase}"><div class="schild">${left}</div><div class="on-text">${right}</div>${extra}</section>`;
  if (fixed) {
    return shell('online', html`<div class="schild-halt">${sign('Online')}</div>`, html`<h2>Dein Cockpit hat eine feste Adresse</h2>
      <p class="on-adresse"><a href="${fixed}" target="_blank" rel="noopener">${fixed.replace(/^https?:\/\//, '')}</a> ${copy(fixed)}</p>
      <p class="muted">Links und QR-Codes verwenden diese Adresse. Ändern kannst du sie in den <a href="/admin/einstellungen#verbindungen">Einstellungen</a>.</p>`);
  }
  const button = (action, label, word) => html`<form method="post" action="/admin/online/${action}">${csrfField(ctx)}<button class="schild-halt" aria-label="${label}" title="${label}">${sign(word)}</button></form>`;
  const own = s.domain.ready ? s.domain.host : null;
  if (s.phase === 'online') {
    const name = s.url.replace(/^https:\/\//, '');
    return shell('online', button('stopp', 'Offline gehen', 'Online'), html`<h2>Handys erreichen dich von überall</h2>
      <p class="on-adresse"><a href="${s.url}" target="_blank" rel="noopener">${name}</a> ${copy(s.url)}</p>
      <p class="muted">${s.checked ? 'Von außen geprüft.' : s.checked === null ? 'Von diesem Computer aus ließ sich die Adresse noch nicht prüfen. Teste sie am besten kurz am Handy mit mobilen Daten.' : 'Die Adresse ist ganz neu. In wenigen Sekunden funktioniert sie überall.'} ${s.mode === 'probe' ? 'Sie gilt, bis du ausschaltest. Beim nächsten Mal bekommst du eine andere.' : 'Sie bleibt immer gleich.'}</p>
      <div class="actions">${postButton(ctx, '/admin/online/stopp', 'Offline gehen', { cls: 'btn' })}</div>`,
    html`<div class="on-qr">${raw(qrSvg(s.url, { label: t('Adresse am Handy öffnen') }))}</div>`);
  }
  if (s.phase === 'laedt' || s.phase === 'verbindet') {
    const percent = Math.round((s.progress || 0) * 100);
    return shell(s.phase, button('stopp', 'Abbrechen', 'Moment'), html`<h2>${s.phase === 'laedt' ? 'Das Werkzeug von Cloudflare wird geladen' : 'Die Verbindung wird aufgebaut'}</h2>
      ${s.phase === 'laedt' ? html`<div class="on-balken" role="progressbar" aria-valuenow="${percent}" aria-valuemin="0" aria-valuemax="100"><i style="width:${percent}%"></i></div><p class="muted">Das passiert nur beim ersten Mal.</p>` : html`<p class="muted">${s.error || 'Das dauert meist unter zehn Sekunden.'}</p>`}
      <div class="actions">${postButton(ctx, '/admin/online/stopp', 'Abbrechen', { cls: 'btn' })}</div>`);
  }
  if (!s.supported) {
    return shell('aus', html`<div class="schild-halt">${sign('Offline')}</div>`, html`<h2>Auf diesem Computer geht es nicht mit einem Klick</h2><p>Cloudflare bietet das nötige Werkzeug für dieses System nicht an. Trage stattdessen eine feste Adresse in den <a href="/admin/einstellungen#verbindungen">Einstellungen</a> ein.</p>`);
  }
  const start = (art, label, cls) => postButton(ctx, '/admin/online/start', label, { cls, fields: { art } });
  return shell(s.phase, button('start', 'Online gehen', 'Offline'), html`<h2>${s.phase === 'fehler' ? 'Das hat noch nicht geklappt' : 'Im Moment sieht dich nur dieser Computer'}</h2>
    <p>${s.phase === 'fehler' ? s.error : own ? html`Dreh das Schild um, und deine Seiten sind unter <strong>${own}</strong> erreichbar.` : 'Dreh das Schild um, und jedes Handy kann deine Buchungsseiten öffnen, egal in welchem Netz. Ohne Server und ohne Kosten.'}</p>
    <div class="actions">${own ? html`${start('domain', 'Online gehen', 'btn primary')}${start('probe', 'Nur mit Probe-Adresse', 'btn')}` : start('probe', s.phase === 'fehler' ? 'Noch einmal versuchen' : 'Online gehen', 'btn primary')}</div>`);
}

const FREEMAIL = /^(gmail|googlemail|gmx|outlook|hotmail|live|icloud|me|yahoo|web|aon|proton|protonmail|a1|chello|liwest)\./;

/** termine.<Domain der Agentur>, falls eine eigene Domain bekannt ist */
function suggestHost() {
  const s = getSettings();
  const site = cleanHost(s.agency_website)?.replace(/^www\./, '');
  const mail = cleanHost(String(s.agency_email || '').split('@')[1]);
  const domain = site || (mail && !FREEMAIL.test(mail) ? mail : null);
  return domain ? `termine.${domain}` : '';
}

function ownCard(ctx, s) {
  if (fixedAddress() || !s.supported) return '';
  const { host, ready, account } = s.domain;
  const taken = cleanHost(ctx.query.get('belegt'));
  const example = suggestHost() || 'termine.deine-domain.at';
  let body;
  if (ready) {
    body = html`<p><strong>${host}</strong> gehört zu diesem Cockpit. Diese Adresse darf auf Karten, Aufsteller und Websites.</p>
      <p class="muted">${s.domain.auto ? 'Beim nächsten Start des Programms geht sie von selbst wieder online.' : 'Sie ist gerade ausgeschaltet.'}</p>
      ${postButton(ctx, '/admin/online/trennen', 'Adresse trennen', { cls: 'btn danger small', confirm: 'Adresse wirklich trennen? Alle Links und QR-Codes mit dieser Adresse funktionieren dann nicht mehr.', busy: 'Wird getrennt …' })}`;
  } else if (s.login.phase === 'wartet' || s.login.phase === 'laedt') {
    body = html`<p>${s.login.phase === 'laedt' ? 'Das Werkzeug von Cloudflare wird geladen …' : 'Im Browser ist die Anmeldung bei Cloudflare offen. Wähle dort deine Domain und bestätige.'}</p>
      <div class="actions">${s.login.url ? html`<a class="btn primary" href="${s.login.url}" target="_blank" rel="noopener">Anmeldung bei Cloudflare öffnen</a>` : ''}${postButton(ctx, '/admin/online/abbrechen', 'Abbrechen', { cls: 'btn' })}</div>`;
  } else if (account && taken) {
    body = html`<p>Unter <strong>${taken}</strong> ist bei Cloudflare schon etwas eingetragen. Wenn du den Eintrag ersetzt, ist nicht mehr erreichbar, was dort bisher lief.</p>
      <div class="actions">${postButton(ctx, '/admin/online/adresse', 'Eintrag ersetzen', { cls: 'btn danger', fields: { adresse: taken, ersetzen: '1' }, busy: 'Wird eingerichtet …' })}<a class="btn" href="/admin/online#eigene">Andere Adresse wählen</a></div>`;
  } else if (account) {
    body = html`<p>Dein Konto ist verbunden. Unter welcher Adresse sollen deine Seiten stehen?</p>
      <form method="post" action="/admin/online/adresse" class="form">${csrfField(ctx)}${input('Adresse', 'adresse', suggestHost(), { required: true, placeholder: example, help: 'Eine Unterseite deiner Domain. Deine Website unter der Hauptadresse bleibt davon unberührt.', attrs: 'autocapitalize="none" spellcheck="false"' })}<button class="btn primary" data-busy="Wird eingerichtet …">Adresse einrichten</button></form>`;
  } else {
    body = html`${s.login.phase === 'fehler' ? html`<div class="flash err">${s.login.error}</div>` : ''}<p>Für den echten Betrieb brauchst du eine Adresse, die immer gleich bleibt, zum Beispiel <strong>${example}</strong>. Außer deiner Domain kostet das nichts.</p>
      <ol class="on-schritte"><li><span>Lege bei <a href="https://dash.cloudflare.com/sign-up" target="_blank" rel="noopener">Cloudflare</a> ein kostenloses Konto an und füge deine Domain hinzu. Cloudflare nennt dir zwei Nameserver.</span></li>
      <li><span>Trage diese zwei Nameserver dort ein, wo du die Domain gekauft hast. Die Umstellung kann einige Stunden dauern.</span></li>
      <li><span>Klicke hier auf Verbinden, wähle deine Domain und bestätige.</span></li></ol>
      <p class="muted small">Gibt es zu dieser Domain schon E-Mail-Adressen oder eine Website? Dann prüfe vor Schritt 2, ob Cloudflare alle Einträge übernommen hat.</p>
      ${postButton(ctx, '/admin/online/verbinden', 'Mit Cloudflare verbinden', { cls: 'btn primary', busy: 'Wird vorbereitet …' })}`;
  }
  return html`<section class="card" id="eigene"><h2>Eigene Adresse</h2>${body}</section>`;
}

/** Was von aussen erreichbar ist, mit fertigen Links zum Weitergeben. */
function pagesCard() {
  if (!baseIsLive()) return '';
  const base = config.baseUrl;
  const shops = all(`SELECT name, slug FROM clients WHERE id IN ${REAL_CLIENTS} AND status NOT IN ('gekuendigt') ORDER BY name LIMIT 8`);
  const list = [
    ...(heuteEnabled() ? [['Heute frei', '/heute']] : []),
    ...(landingEnabled() ? [['Website der Agentur', '/agentur']] : []),
    ['Kunden-App', '/app'],
    ...shops.map((c) => [c.name, `/b/${c.slug}`]),
  ];
  return html`<section class="card"><h2>Links zum Weitergeben</h2><ul class="on-links">${list.map(([name, url]) => html`<li><a href="${base}${url}" target="_blank" rel="noopener">${name}</a>${copy(base + url)}</li>`)}</ul></section>`;
}

function onlinePage(ctx) {
  const s = tunnelState();
  const open = s.cockpit;
  const fixed = fixedAddress();
  const body = html`<div data-online="status">${statusCard(ctx, s)}</div>
  <div class="grid2"><div>
    ${fixed ? '' : html`<div data-online="eigene">${ownCard(ctx, s)}</div>`}
    <div id="on-links">${pagesCard()}</div></div>
  <div>${fixed ? '' : html`<section class="card" id="unterwegs"><h2>Cockpit unterwegs</h2>
      <p>${open ? 'Dein Cockpit ist über die Adresse erreichbar. Du kannst dich am Handy von überall mit deinem Passwort anmelden.' : 'Buchungsseiten, Kunden-App und Vorführung sind über die Adresse erreichbar. Dein Cockpit nicht: Es öffnet sich nur an diesem Computer.'}</p>
      ${open ? '' : html`<p class="muted small">Gib es nur frei, wenn dein Passwort lang ist und du es nirgends sonst verwendest.</p>`}
      ${postButton(ctx, '/admin/online/cockpit', open ? 'Wieder sperren' : 'Für unterwegs freigeben', { cls: 'btn', fields: { frei: open ? '0' : '1' } })}</section>`}
    <section class="card"><h2>Gut zu wissen</h2><ul class="on-wissen">
      ${fixed ? '' : html`<li>Erreichbar sind deine Seiten, solange dieser Computer an ist und das Cockpit läuft. Im Ruhezustand sind sie es nicht.</li>
      <li>Für zahlende Kunden gehört das Cockpit auf einen Computer, der immer an ist.</li>
      <li>Die Probe-Adresse ist für Vorführungen gedacht. Drucke sie nicht, denn sie wechselt.</li>`}
      <li>Die Verbindung ist verschlüsselt und läuft über Cloudflare. An deinem Router wird nichts geöffnet.</li></ul></section></div></div>`;
  sendHtml(ctx.res, page(ctx, { title: 'Online-Zugang', active: 'online', body, head: raw('<link rel="stylesheet" href="/assets/online.css"><script type="module" src="/assets/online.js"></script>') }));
}

/** Fuer andere Seiten: einschalten und dort warten, bis es laeuft. */
export function onlineStart(ctx, backTo) {
  const s = tunnelState();
  if (!s.supported || fixedAddress()) return html`<a href="/admin/online">Online-Zugang einschalten</a>`;
  if (['laedt', 'verbindet'].includes(s.phase)) return html`<span data-online-warten>Der Online-Zugang wird eingeschaltet …</span><script type="module" src="/assets/online.js"></script>`;
  return html`${s.phase === 'fehler' ? html`<span class="bad">${s.error}</span> ` : ''}${postButton(ctx, '/admin/online/start', 'Online-Zugang einschalten', { cls: 'btn small', fields: { zurueck: backTo } })}`;
}
