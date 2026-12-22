// Kundenseite: gebuchte Pakete, Kunden-Website, Kunden-Portal, Automationen, IT-Inventar, Einmal-Rechnungen.
import { baseIsLive, config } from '../config.js';
import { all, get } from '../db.js';
import { randomToken } from '../lib/auth.js';
import { formatDateDE, formatTimestampDE, today } from '../lib/dates.js';
import { html, money, parseMoney } from '../lib/html.js';
import { int, redirectMsg, sendHtml, str } from '../lib/http.js';
import { german, t } from '../lib/i18n.js';
import { assertPublicUrl } from '../lib/safe-fetch.js';
import { AREAS, BILLING, QUOTE_STATUS, addMonthlyItem, clientItems, clientMeta, createOneTimeInvoice, products, publicText, removeMonthlyItem, setClientMeta } from '../services/catalog.js';
import { INQUIRY_CATEGORIES, INQUIRY_STATUS } from '../services/inquiries.js';
import { createLogin, loginInfo, removeLogin } from '../services/client-auth.js';
import { clientSiteData } from '../services/sites.js';
import { TASK_AREAS, TASK_STATUS } from '../services/tasks.js';
import { csrfField, empty, input, page, postButton, select, textarea } from '../views/layout.js';
import { SITE_THEMES, renderSite } from '../views/site.js';
import { ASSET_KINDS } from './admin-business.js';

export function registerClientExtras(r) {
  r.post('/admin/kunden/:id/pakete', addPackage);
  r.post('/admin/kunden/:id/pakete/:item/entfernen', removePackage);
  r.post('/admin/kunden/:id/einmal-rechnung', oneTimeInvoice);
  r.get('/admin/kunden/:id/website', sitePreview);
  r.post('/admin/kunden/:id/website', siteSave);
  r.post('/admin/kunden/:id/portal', portalToken);
  r.post('/admin/kunden/:id/app-zugang', appAccess);
  r.post('/admin/kunden/:id/app-zugang/loeschen', appAccessRemove);
  r.post('/admin/kunden/:id/automation', automationSave);
}

const load = (ctx) => get('SELECT * FROM clients WHERE id = ?', Number(ctx.params.id));

/** HTML-Abschnitte fuer die Kundenseite. */
export function clientExtras(ctx, c) {
  const meta = clientMeta(c.id);
  const items = clientItems(c.id);
  const catalog = products({ onlyActive: true });
  const monthly = catalog.filter((p) => p.billing === 'monatlich');
  const once = catalog.filter((p) => p.billing !== 'monatlich');
  const inquiries = all('SELECT * FROM inquiries WHERE client_id = ? AND anonymized = 0 ORDER BY id DESC LIMIT 8', c.id);
  const tasks = all("SELECT * FROM tasks WHERE client_id = ? AND status != 'erledigt' ORDER BY due_date IS NULL, due_date LIMIT 10", c.id);
  const assets = all('SELECT * FROM it_assets WHERE client_id = ? ORDER BY expires_on IS NULL, expires_on', c.id);
  const quotes = all('SELECT id, number, title, status FROM quotes WHERE client_id = ? ORDER BY id DESC LIMIT 5', c.id);
  const portalUrl = meta.portal_token ? `${config.baseUrl}/portal/${meta.portal_token}` : '';
  const app = loginInfo(c.id);
  const siteUrl = `${config.baseUrl}/w/${c.slug}`;
  const base = items.length ? c.monthly_price_cents - items.reduce((n, i) => n + i.price_cents, 0) : c.monthly_price_cents;

  return html`
  <div class="grid2">
    <section class="card" id="pakete"><h2>Gebuchte Pakete</h2>
      <table class="table compact"><tbody>
        <tr><td>${c.plan_name} (Grundpaket Buchung)</td><td class="right">${money(Math.max(0, base))}</td><td></td></tr>
        ${items.map((i) => html`<tr><td>${i.name}<br><small class="muted">${AREAS[i.area] || i.area}${i.quota ? ` · ${i.quota} Beiträge/Monat` : ''} · seit ${formatDateDE(i.started_at)}</small></td><td class="right">${money(i.price_cents)}</td>
          <td>${postButton(ctx, `/admin/kunden/${c.id}/pakete/${i.id}/entfernen`, '✕', { cls: 'btn small danger', confirm: `"${i.name}" aus dem Abo entfernen? Der Monatspreis sinkt entsprechend.` })}</td></tr>`)}
        <tr class="total"><td><strong>Monatlich gesamt</strong></td><td class="right"><strong>${money(c.monthly_price_cents)}</strong></td><td></td></tr>
      </tbody></table>
      <form method="post" action="/admin/kunden/${c.id}/pakete" class="form box">${csrfField(ctx)}
        <div class="row">${select('Monatliches Paket hinzufügen', 'product_id', monthly.map((p) => [p.id, `${p.name} – ${money(p.price_cents)}`]), monthly[0]?.id)}${input('Preis (€, leer = Katalog)', 'price', '')}</div>
        <button class="btn">Ins Abo aufnehmen</button></form>
      <form method="post" action="/admin/kunden/${c.id}/einmal-rechnung" class="form box">${csrfField(ctx)}
        <h3>Einmal-Leistung abrechnen</h3>
        <div class="row">${select('Leistung', 'product_id', [['', '– freie Position –'], ...once.map((p) => [p.id, `${p.name} – ${money(p.price_cents)} ${t(BILLING[p.billing])}`])], once[0]?.id)}${input('Menge', 'qty', '1', { type: 'number' })}</div>
        <div class="row">${input('Bezeichnung (bei freier Position)', 'name', '')}${input('Preis (€, leer = Katalog)', 'price', '')}</div>
        ${select('Status', 'paid', { 0: 'Offen (Rechnung schicken)', 1: 'Bereits bezahlt' }, 0)}
        <button class="btn">Rechnung erstellen</button></form>
      ${quotes.length ? html`<h3>Angebote</h3><ul>${quotes.map((q) => html`<li><a href="/admin/angebote/${q.id}">${q.number}</a> ${q.title} <small>(${QUOTE_STATUS[q.status]})</small></li>`)}</ul>` : ''}
      <p><a class="btn small" href="/admin/angebote/neu?kunde=${c.id}">+ Angebot erstellen</a></p>
    </section>

    <section class="card" id="website"><h2>Website ${meta.site_enabled === '1' ? html`<span class="badge s-aktiv">online</span>` : html`<span class="badge s-pausiert">aus</span>`}</h2>
      <p class="muted small">Fertige Website mit Leistungen, Öffnungszeiten, Karte, Kontaktformular, SEO, Impressum & Datenschutz – Daten kommen aus diesem Kunden.</p>
      <p><a class="btn small" href="/admin/kunden/${c.id}/website" target="_blank">Vorschau ↗</a>${meta.site_enabled === '1' ? html` <a class="btn small" href="${siteUrl}" target="_blank">${siteUrl.replace(/^https?:\/\//, '')} ↗</a>` : ''}</p>
      <form method="post" action="/admin/kunden/${c.id}/website" class="form">${csrfField(ctx)}
        <div class="row">${select('Website online', 'site_enabled', { 0: 'Nein', 1: 'Ja – öffentlich erreichbar' }, meta.site_enabled || '0')}${select('Design', 'site_theme', SITE_THEMES, meta.site_theme || 'hell')}</div>
        ${input('Slogan (Überschrift)', 'site_tagline', meta.site_tagline, { placeholder: 'Ihr Friseur in Graz – jetzt online Termin buchen' })}
        ${input('Titelbild (https-Link)', 'site_hero_url', meta.site_hero_url, { placeholder: 'https://…/bild.jpg' })}
        ${input('Vorteile im Laufband (mit * trennen)', 'site_usps', meta.site_usps, { placeholder: 'Online-Termin 24/7 * Kostenlose Parkplätze * Seit 1998' })}
        <div class="row">${input('Vertrauens-Zeile', 'site_trust', meta.site_trust, { placeholder: '4,9 bei Google (120 Bewertungen)' })}${input('Knopf-Text', 'site_cta', meta.site_cta, { placeholder: 'Termin buchen' })}</div>
        ${textarea('Beschreibung für Google (SEO)', 'site_seo', meta.site_seo, { rows: 2 })}
        <p class="muted small">„Über uns“, Farbe, Öffnungszeiten und Impressum stellst du weiter unten beim Kunden ein. Eigene Domain: beim Domain-Anbieter auf <code>${siteUrl}</code> weiterleiten.</p>
        <button class="btn primary">Speichern</button></form>
    </section>
  </div>

  <div class="grid2">
    <section class="card" id="automation"><h2>Kunden-App, Portal & Automationen</h2>
      <h3 id="app">Kunden-App (Login für den Betrieb)</h3>
      <p>Der Betrieb meldet sich unter <strong>${config.baseUrl}/app</strong> an und stellt dort selbst seine freien Zeiten, Leistungen und Termine ein und beantwortet Anfragen. Ohne bestätigte Zahlung sperrt sich die App von selbst.</p>
      ${app
        ? html`<p>Benutzername: <strong>${app.username}</strong> · erzeugt ${formatTimestampDE(app.created_at)} · letzte Anmeldung: ${app.last_login ? formatTimestampDE(app.last_login) : 'noch nie'}</p>`
        : html`<p class="muted">Noch keine Zugangsdaten.</p>`}
      <div class="actions">${postButton(ctx, `/admin/kunden/${c.id}/app-zugang`, app ? 'Neues Passwort erzeugen' : 'Zugangsdaten erzeugen', { cls: app ? 'btn small' : 'btn primary small', confirm: app ? 'Das alte Passwort funktioniert danach nicht mehr. Fortfahren?' : '' })}
        ${app ? postButton(ctx, `/admin/kunden/${c.id}/app-zugang/loeschen`, 'Zugang löschen', { cls: 'btn small danger', confirm: 'Der Betrieb kann sich danach nicht mehr anmelden. Fortfahren?' }) : ''}</div>
      <h3>Kunden-Portal (nur ansehen, per Link)</h3>
      ${portalUrl
        ? html`<p>Der Betrieb sieht dort Termine, Anfragen mit Antwortvorschlag und den Social-Media-Plan – ohne Zugang zu deinem Cockpit.</p><input class="copy" readonly value="${portalUrl}" onclick="this.select()">`
        : html`<p class="muted">Noch kein Portal-Link.</p>`}
      ${postButton(ctx, `/admin/kunden/${c.id}/portal`, portalUrl ? 'Neuen Link erzeugen (alter wird ungültig)' : 'Portal-Link erzeugen', { cls: 'btn small', confirm: portalUrl ? 'Alter Link funktioniert danach nicht mehr. Fortfahren?' : '' })}
      <form method="post" action="/admin/kunden/${c.id}/automation" class="form box">${csrfField(ctx)}
        <h3>Anfragen-Automation</h3>
        ${select('Eingangsbestätigung an Absender', 'auto_reply', { bestaetigung: 'Nur Bestätigung', antwort: 'Bestätigung + automatische Antwort des Assistenten (aus FAQ)' }, meta.auto_reply || 'bestaetigung')}
        ${input('Weiterleitung an anderes Tool (Webhook-URL)', 'forward_url', meta.forward_url, { placeholder: 'https://hooks.slack.com/… oder https://hook.eu1.make.com/…', help: 'Neue Anfragen und Buchungen werden zusätzlich als JSON dorthin geschickt (Slack, Google Sheets via Make/Zapier, n8n).' })}
        <button class="btn">Speichern</button></form>
      <p class="muted small">Formular auf einer fremden Website einbinden: per POST an <code>${config.baseUrl}/api/w/${c.bot_key}/anfrage</code> (Felder name, email, phone, message).</p>
    </section>

    <section class="card" id="anfragen"><h2>Anfragen <a class="btn small" href="/admin/anfragen?kunde=${c.id}">alle</a></h2>
      ${inquiries.length
        ? html`<table class="table compact"><tbody>${inquiries.map((i) => html`<tr><td><small>${formatTimestampDE(i.created_at, c.timezone)}</small><br>${i.name}</td><td>${INQUIRY_CATEGORIES[i.category]?.label || i.category}${i.urgent ? ' ‼' : ''}<br><small class="muted">${i.message.slice(0, 80)}</small></td><td><small>${INQUIRY_STATUS[i.status]}</small></td></tr>`)}</tbody></table>`
        : empty('Noch keine Anfragen.')}
      <h2>Offene Aufgaben <a class="btn small" href="/admin/aufgaben?kunde=${c.id}">alle</a></h2>
      ${tasks.length
        ? html`<ul class="tasklist">${tasks.map((t) => html`<li>${t.due_date && t.due_date < today() ? '⚠ ' : ''}${t.title} <small class="muted">${TASK_AREAS[t.area]} · ${TASK_STATUS[t.status]}${t.due_date ? ` · ${formatDateDE(t.due_date)}` : ''}</small></li>`)}</ul>`
        : empty('Keine offenen Aufgaben.')}
      <h2>IT-Inventar</h2>
      ${assets.length ? html`<ul class="tasklist">${assets.map((a) => html`<li>${ASSET_KINDS[a.kind] || a.kind}: ${a.name}${a.expires_on ? html` <small>· läuft ab ${formatDateDE(a.expires_on)}</small>` : ''}</li>`)}</ul>` : ''}
      <p><a class="btn small" href="/admin/aufgaben?kunde=${c.id}#inventar">Inventar & Checklisten</a></p>
    </section>
  </div>`;
}

function addPackage(ctx) {
  const c = load(ctx);
  if (!c) return redirectMsg(ctx.res, '/admin/kunden', 'Kunde nicht gefunden', 'err');
  const p = get("SELECT * FROM products WHERE id = ? AND billing = 'monatlich'", int(ctx.body.product_id, 0));
  if (!p) return redirectMsg(ctx.res, `/admin/kunden/${c.id}#pakete`, 'Paket nicht gefunden', 'err');
  const price = parseMoney(ctx.body.price);
  addMonthlyItem(c.id, { productId: p.id, area: p.area, name: p.name, priceCents: price ?? p.price_cents, quota: p.quota });
  redirectMsg(ctx.res, `/admin/kunden/${c.id}#pakete`, `${p.name} gebucht – neuer Monatspreis wird ab der nächsten Zahlung berechnet.`);
}

function removePackage(ctx) {
  const c = load(ctx);
  if (!c) return redirectMsg(ctx.res, '/admin/kunden', 'Kunde nicht gefunden', 'err');
  const item = removeMonthlyItem(c.id, Number(ctx.params.item));
  redirectMsg(ctx.res, `/admin/kunden/${c.id}#pakete`, item ? `${item.name} entfernt` : 'Nicht gefunden', item ? 'ok' : 'err');
}

function oneTimeInvoice(ctx) {
  const c = load(ctx);
  if (!c) return redirectMsg(ctx.res, '/admin/kunden', 'Kunde nicht gefunden', 'err');
  const b = ctx.body;
  const p = b.product_id ? get('SELECT * FROM products WHERE id = ?', int(b.product_id, 0)) : null;
  const name = p ? p.name : str(b.name, 200);
  const price = parseMoney(b.price) ?? p?.price_cents ?? null;
  if (!name || price === null || price <= 0) return redirectMsg(ctx.res, `/admin/kunden/${c.id}#pakete`, 'Bezeichnung und Preis angeben', 'err');
  const id = createOneTimeInvoice(c.id, [{ name, description: publicText(p?.description), billing: p?.billing || 'einmalig', price_cents: price, qty: int(b.qty, 1, { min: 1, max: 999 }) }], {
    open: b.paid !== '1',
  });
  redirectMsg(ctx.res, `/admin/rechnung/${id}`, 'Rechnung erstellt');
}

function sitePreview(ctx) {
  const c = load(ctx);
  if (!c) return redirectMsg(ctx.res, '/admin/kunden', 'Kunde nicht gefunden', 'err');
  sendHtml(ctx.res, renderSite(clientSiteData(c, { preview: true, theme: ctx.query.get('theme'), back: `/admin/kunden/${c.id}` })));
}

function siteSave(ctx) {
  const c = load(ctx);
  if (!c) return redirectMsg(ctx.res, '/admin/kunden', 'Kunde nicht gefunden', 'err');
  const b = ctx.body;
  let hero = str(b.site_hero_url, 500);
  if (hero && !/^https:\/\/[^\s"'<>]+$/i.test(hero)) return redirectMsg(ctx.res, `/admin/kunden/${c.id}#website`, 'Titelbild bitte als https-Link', 'err');
  setClientMeta(c.id, {
    site_enabled: b.site_enabled === '1' ? '1' : '0',
    site_theme: SITE_THEMES[b.site_theme] ? b.site_theme : 'hell',
    site_tagline: str(b.site_tagline, 160),
    site_hero_url: hero,
    site_usps: str(b.site_usps, 500),
    site_trust: str(b.site_trust, 120),
    site_cta: str(b.site_cta, 40),
    site_seo: str(b.site_seo, 300),
  });
  redirectMsg(ctx.res, `/admin/kunden/${c.id}#website`, 'Website gespeichert');
}

/** Zugangsdaten erzeugen und EINMAL anzeigen (druckbares Zugangsblatt) – gespeichert wird nur der Hash. */
function appAccess(ctx) {
  const c = load(ctx);
  if (!c) return redirectMsg(ctx.res, '/admin/kunden', 'Kunde nicht gefunden', 'err');
  const { username, password } = createLogin(c);
  const url = `${config.baseUrl}/app`;
  const text = german(`Ihr Zugang für ${c.name}\n\nAdresse: ${url}\nBenutzername: ${username}\nPasswort: ${password}\n\nDort tragen Sie Ihre freien Zeiten und Leistungen ein, sehen alle Termine und beantworten Anfragen. Bitte ändern Sie das Passwort nach der ersten Anmeldung unter „Konto“.`);
  const body = html`<section class="card print-sheet" style="max-width:640px"><h2>Zugang zur Kunden-App · ${c.name}</h2>
    <p class="muted">Das Passwort siehst du nur jetzt. Drucke das Blatt oder kopiere den Text und gib ihn dem Betrieb. Geht es verloren, erzeugst du einfach ein neues.</p>
    ${baseIsLive() ? '' : html`<div class="flash err">Diese Adresse funktioniert im Moment nur an diesem Computer. Damit sich der Betrieb anmelden kann, schalte zuerst den <a href="/admin/online">Online-Zugang</a> ein, am besten mit eigener Adresse.</div>`}
    <table class="table"><tbody><tr><th>Adresse</th><td><strong>${url}</strong></td></tr><tr><th>Benutzername</th><td><strong>${username}</strong></td></tr><tr><th>Passwort</th><td><strong style="font-size:1.2rem;letter-spacing:.04em">${password}</strong></td></tr></tbody></table>
    <label class="field"><span>Text zum Kopieren (E-Mail, WhatsApp)</span><textarea rows="9" readonly onclick="this.select()">${text}</textarea></label>
    <div class="actions"><button class="btn primary" onclick="window.print()">Drucken</button> <a class="btn" href="/admin/kunden/${c.id}#app">Fertig</a></div></section>`;
  ctx.res.setHeader('Cache-Control', 'no-store');
  sendHtml(ctx.res, page(ctx, { title: `${t('App-Zugang')} · ${c.name}`, active: 'kunden', body }));
}

function appAccessRemove(ctx) {
  const c = load(ctx);
  if (!c) return redirectMsg(ctx.res, '/admin/kunden', 'Kunde nicht gefunden', 'err');
  removeLogin(c.id);
  redirectMsg(ctx.res, `/admin/kunden/${c.id}#app`, 'App-Zugang gelöscht');
}

function portalToken(ctx) {
  const c = load(ctx);
  if (!c) return redirectMsg(ctx.res, '/admin/kunden', 'Kunde nicht gefunden', 'err');
  setClientMeta(c.id, { portal_token: randomToken(24) });
  redirectMsg(ctx.res, `/admin/kunden/${c.id}#automation`, 'Portal-Link erstellt – schick ihn dem Betrieb.');
}

async function automationSave(ctx) {
  const c = load(ctx);
  if (!c) return redirectMsg(ctx.res, '/admin/kunden', 'Kunde nicht gefunden', 'err');
  const url = str(ctx.body.forward_url, 500);
  if (url) {
    try {
      if (!/^https:\/\//i.test(url)) throw new Error('Bitte eine https-Adresse angeben');
      await assertPublicUrl(url);
    } catch (err) {
      return redirectMsg(ctx.res, `/admin/kunden/${c.id}#automation`, `Weiterleitung: ${err.message}`, 'err');
    }
  }
  setClientMeta(c.id, { auto_reply: ctx.body.auto_reply === 'antwort' ? 'antwort' : 'bestaetigung', forward_url: url || null });
  redirectMsg(ctx.res, `/admin/kunden/${c.id}#automation`, 'Gespeichert');
}
