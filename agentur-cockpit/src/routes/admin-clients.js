import { config } from '../config.js';
import { REAL_CLIENTS, all, get, insertRow, isDemoClient, run, updateRow } from '../db.js';
import { randomToken } from '../lib/auth.js';
import { WEEKDAY_LABELS, WEEKDAY_ORDER, addDays, formatDateDE, isDateString, isTimeString, today } from '../lib/dates.js';
import { html, money, parseMoney, raw } from '../lib/html.js';
import { int, redirectMsg, sendHtml, str } from '../lib/http.js';
import { t as say } from '../lib/i18n.js';
import { PAYMENT_METHODS, STATUS_LABELS, recordPayment, serviceState, setClientStatus } from '../services/billing.js';
import { BookingError, createBooking } from '../services/bookings.js';
import { SERVICE_TEMPLATES, clientServices, createClient } from '../services/clients.js';
import { CATEGORIES } from '../services/leadfinder.js';
import { normalizeHoursText, parseHoursJson } from '../services/slots.js';
import { getSettings } from '../settings.js';
import { csrfField, empty, input, page, postButton, scanButton, select, shareButton, statusBadge, textarea } from '../views/layout.js';
import { clientExtras } from './admin-client-extras.js';
import { cancelButtons, retterSection } from './admin-retter.js';

const CAT_OPTIONS = { '': '–', ...Object.fromEntries(Object.entries(CATEGORIES).map(([k, v]) => [k, v.label])) };
const METHODS = PAYMENT_METHODS;
const TIMEZONES = { 'Europe/Berlin': 'Deutschland (Europe/Berlin)', 'Europe/Vienna': 'Österreich (Europe/Vienna)', 'Europe/Zurich': 'Schweiz (Europe/Zurich)' };

export function registerClients(r) {
  r.get('/admin/kunden', list);
  r.get('/admin/kunden/neu', newForm);
  r.post('/admin/kunden/neu', create);
  r.get('/admin/kunden/:id', detail);
  r.post('/admin/kunden/:id', update);
  r.post('/admin/kunden/:id/leistungen', addService);
  r.post('/admin/kunden/:id/leistungen/:sid', updateService);
  r.post('/admin/kunden/:id/zahlung', payment);
  r.post('/admin/kunden/:id/status', changeStatus);
  r.post('/admin/kunden/:id/token-neu', newToken);
  r.post('/admin/kunden/:id/buchung', manualBooking);
  r.post('/admin/kunden/:id/loeschen', remove);
}

function loadClient(ctx) {
  return get('SELECT * FROM clients WHERE id = ?', Number(ctx.params.id));
}

function list(ctx) {
  const clients = all(
    `SELECT c.*, (SELECT COUNT(*) FROM bookings b WHERE b.client_id = c.id AND b.status = 'bestaetigt' AND b.created_at >= datetime('now','-30 days')) AS bookings30
     FROM clients c WHERE c.id IN ${REAL_CLIENTS} ORDER BY CASE c.status WHEN 'ueberfaellig' THEN 0 WHEN 'test' THEN 1 WHEN 'aktiv' THEN 2 WHEN 'pausiert' THEN 3 ELSE 4 END, c.name COLLATE NOCASE`,
  );
  const actions = html`<a class="btn primary" href="/admin/kunden/neu">+ Kunde anlegen</a> <a class="btn" href="/admin/export/kunden.csv" title="Für Excel / Google Sheets">CSV</a>`;
  const body = html`<section class="card">
    ${clients.length
      ? html`<div class="table-wrap"><table class="table">
        <thead><tr><th>Kunde</th><th>Status</th><th>Paket</th><th>Bezahlt bis</th><th title="Buchungen der letzten 30 Tage">Buchungen 30 T.</th><th></th></tr></thead>
        <tbody>${clients.map((c) => {
          const st = serviceState(c);
          return html`<tr>
            <td><a href="/admin/kunden/${c.id}"><strong>${c.name}</strong></a><br><small class="muted">${CATEGORIES[c.category]?.label || ''} ${c.city ? `· ${c.city}` : ''}</small></td>
            <td>${statusBadge(st.status)}</td>
            <td>${c.plan_name}<br><small class="muted">${money(c.monthly_price_cents)}/Monat</small></td>
            <td>${formatDateDE(c.paid_until)}</td>
            <td>${c.bookings30}</td>
            <td class="right"><a class="btn small" href="/b/${c.slug}" target="_blank">Seite ↗</a></td>
          </tr>`;
        })}</tbody></table></div>`
      : empty(html`Noch keine Kunden. Wandle einen <a href="/admin/leads">Lead</a> um oder lege einen Kunden direkt an.`)}
  </section>`;
  sendHtml(ctx.res, page(ctx, { title: 'Kunden', active: 'kunden', body, actions }));
}

function newForm(ctx) {
  const body = html`<section class="card narrow"><form method="post" action="/admin/kunden/neu" class="form">
    ${csrfField(ctx)}
    <p>${scanButton('Visitenkarte oder Schild einlesen', { scan: 'kontakt' })}</p>
    ${input('Firmenname', 'name', '', { required: true })}
    ${select('Branche', 'category', CAT_OPTIONS, 'friseur', { help: 'Bestimmt die Start-Leistungen (Preise danach anpassen).' })}
    <div class="row">${input('Telefon', 'phone', '', { type: 'tel' })}${input('E-Mail (für Buchungs-Benachrichtigungen)', 'email', '', { type: 'email' })}</div>
    ${input('Straße & Nr.', 'street')}
    <div class="row">${input('PLZ', 'postcode')}${input('Ort', 'city')}</div>
    <button class="btn primary">Anlegen (startet mit ${getSettings().trial_days} Tagen Probezeit)</button>
  </form></section>`;
  sendHtml(ctx.res, page(ctx, { title: 'Kunde anlegen', active: 'kunden', body }));
}

function create(ctx) {
  const name = str(ctx.body.name, 150);
  if (!name) return redirectMsg(ctx.res, '/admin/kunden/neu', 'Name fehlt', 'err');
  const id = createClient({
    name,
    category: CATEGORIES[str(ctx.body.category)] ? str(ctx.body.category) : '',
    phone: str(ctx.body.phone, 50),
    email: str(ctx.body.email, 150),
    street: str(ctx.body.street, 150),
    postcode: str(ctx.body.postcode, 20),
    city: str(ctx.body.city, 100),
  });
  redirectMsg(ctx.res, `/admin/kunden/${id}`, 'Kunde angelegt. Prüfe Leistungen und Öffnungszeiten.');
}

function codeBox(text) {
  return html`<textarea class="code" rows="${String(text).split('\n').length + 1}" readonly onclick="this.select()">${text}</textarea>`;
}

function detail(ctx) {
  const c = loadClient(ctx);
  if (!c) return redirectMsg(ctx.res, '/admin/kunden', 'Kunde nicht gefunden', 'err');
  const s = getSettings();
  const st = serviceState(c);
  const t = today(c.timezone);
  const services = clientServices(c.id);
  const hours = parseHoursJson(c.opening_hours_json);
  const payments = all('SELECT * FROM payments WHERE client_id = ? ORDER BY paid_at DESC, id DESC', c.id);
  const bookings = all("SELECT * FROM bookings WHERE client_id = ? AND date >= ? ORDER BY date, start LIMIT 100", c.id, addDays(t, -1));
  const pageUrl = `${config.baseUrl}/b/${c.slug}`;
  const calUrl = `${config.baseUrl}/kalender/${c.calendar_token}.ics`;
  const webcalUrl = calUrl.replace(/^https?:/, 'webcal:');
  const snippet = `<script src="${config.baseUrl}/widget.js" data-key="${c.bot_key}" async></script>`;
  const back = `/admin/kunden/${c.id}`;

  const demo = isDemoClient(c.id);
  const actions = html`<a class="btn" href="/b/${c.slug}" target="_blank">Buchungsseite ansehen ↗</a> <a class="btn" href="/admin/kunden/${c.id}/aufsteller" target="_blank">Aufsteller drucken</a>
    <a class="btn primary" href="/admin/automationen?kunde=${c.id}">⚡ Automationen</a><a class="btn" href="/admin/kalender?kunde=${c.id}">Kalender</a><a class="btn" href="/admin/social?kunde=${c.id}">Social Media</a>`;

  const body = html`${demo ? html`<div class="flash info">Dieser Betrieb gehört zu einer Vorführung und zählt nirgends mit. <a href="/admin/show/${c.id}/bereit">Zur Vorführung</a></div>` : ''}
  <section class="card status-card ${st.running ? 'running' : 'stopped'}">
    <div>
      <h2>${c.name} ${statusBadge(st.status)}</h2>
      <p>${st.running
        ? html`✅ Bot & Buchungsseite <strong>laufen</strong>. Bezahlt/Test bis <strong>${formatDateDE(c.paid_until)}</strong>${st.status === 'ueberfaellig' ? html` – <strong>Zahlung überfällig</strong>, Pause nach ${s.grace_days} Tagen Kulanz.` : ''}`
        : html`⛔ Bot ist <strong>pausiert</strong> – Online-Buchung ist für die Kund:innen deaktiviert. Zahlung erfassen, um ihn wieder einzuschalten.`}</p>
    </div>
  </section>

  <div class="tabs">
    <a href="#abo">Abo & Zahlungen</a><a href="#einbindung">Einbindung</a><a href="#leistungen">Leistungen</a><a href="#retter">Lücken-Retter</a><a href="#pakete">Pakete</a><a href="#website">Website</a><a href="#automation">Portal & Automation</a><a href="#anfragen">Anfragen & Aufgaben</a><a href="#zeiten">Zeiten & Bot</a><a href="#stamm">Stammdaten</a><a href="#termine">Termine</a>
  </div>

  <div class="grid2">
    <section class="card" id="abo">
      <h2>Abo & Zahlungen</h2>
      <p><strong>${c.plan_name}</strong> · ${money(c.monthly_price_cents)} pro Monat${c.started_at ? html` · Kunde seit ${formatDateDE(c.started_at)}` : ''}</p>
      <form method="post" action="/admin/kunden/${c.id}/zahlung" class="form box">
        ${csrfField(ctx)}
        <h3>Zahlung erfassen</h3>
        <div class="row">
          ${select('Zeitraum', 'monate', { 1: '1 Monat', 3: '3 Monate', 6: '6 Monate', 12: '12 Monate' }, 1)}
          ${input('Betrag (€)', 'betrag', '', { placeholder: `leer = ${money(c.monthly_price_cents, { withSymbol: false })} × Monate` })}
        </div>
        <div class="row">
          ${select('Zahlungsart', 'methode', METHODS, 'ueberweisung')}
          ${input('Bezahlt am', 'datum', t, { type: 'date' })}
        </div>
        ${input('Notiz', 'notiz', '')}
        <button class="btn primary">Zahlung buchen & verlängern</button>
      </form>
      <div class="btn-row">
        ${st.status !== 'pausiert' && st.status !== 'gekuendigt' ? postButton(ctx, `/admin/kunden/${c.id}/status`, 'Pausieren', { cls: 'btn small', fields: { status: 'pausiert' }, confirm: 'Bot pausieren? Online-Buchung wird sofort deaktiviert.' }) : ''}
        ${postButton(ctx, `/admin/kunden/${c.id}/status`, st.status === 'test' ? 'Probezeit +' + s.trial_days + ' Tage' : 'Probezeit starten', { cls: 'btn small', fields: { status: 'test', verlaengern: '1' } })}
        ${st.status !== 'gekuendigt' ? postButton(ctx, `/admin/kunden/${c.id}/status`, 'Gekündigt', { cls: 'btn small danger', fields: { status: 'gekuendigt' }, confirm: 'Kunde als gekündigt markieren? Der Bot wird abgeschaltet.' }) : ''}
      </div>
      <h3>Zahlungsverlauf</h3>
      ${payments.length
        ? html`<table class="table compact"><thead><tr><th>Datum</th><th>Zeitraum</th><th>Betrag</th><th>Rechnung</th></tr></thead><tbody>
          ${payments.map((p) => html`<tr><td>${formatDateDE(p.paid_at)}<br><small class="muted">${METHODS[p.method] || p.method}</small></td><td><small>${formatDateDE(p.period_from)} – ${formatDateDE(p.period_to)}</small></td><td>${money(p.amount_cents)}</td>
            <td>${p.invoice_no ? html`<a href="/admin/rechnung/${p.id}" target="_blank">${p.invoice_no}</a>` : html`<small class="muted">–</small>`}</td></tr>`)}
        </tbody></table>`
        : empty('Noch keine Zahlungen.')}
      <form method="post" action="/admin/kunden/${c.id}" class="form box">
        ${csrfField(ctx)}<input type="hidden" name="section" value="abo">
        <h3>Paket</h3>
        <div class="row">${input('Paketname', 'plan_name', c.plan_name)}${input('Monatspreis (€)', 'monthly_price', money(c.monthly_price_cents, { withSymbol: false }))}</div>
        <div class="row">${input('Bezahlt bis (manuell)', 'paid_until', c.paid_until, { type: 'date' })}${input('Stripe-Kunden-ID', 'stripe_customer_id', c.stripe_customer_id, { placeholder: 'cus_… (optional)' })}</div>
        <button class="btn">Paket speichern</button>
      </form>
    </section>

    <section class="card" id="einbindung">
      <h2>Einbindung</h2>
      <h3>1. Buchungsseite (ohne eigene Website nutzbar)</h3>
      <p>Link für Google-Profil, Instagram-Bio, WhatsApp-Status:</p>
      ${codeBox(pageUrl)}${shareButton(pageUrl, c.name)}
      <h3>2. Chat-Assistent auf der Kunden-Website</h3>
      <p class="muted small">Diesen Code vor <code>&lt;/body&gt;</code> einfügen (WordPress: Plugin „WPCode“, Wix/Jimdo: „Eigener Code“).</p>
      ${codeBox(snippet)}
      <h3>3. Kalender für den Kunden</h3>
      <p class="muted small">Der Kunde abonniert diesen Link einmalig im Handy-Kalender und sieht dort alle Online-Buchungen. iPhone: Link antippen → „Abonnieren“. Google Kalender: „Weitere Kalender +“ → „Per URL“.</p>
      ${codeBox(calUrl)}
      <p><a class="btn small" href="${webcalUrl}">Kalender-Abo öffnen</a> ${postButton(ctx, `/admin/kunden/${c.id}/token-neu`, 'Kalender-Link neu erzeugen', { cls: 'btn small', confirm: 'Alter Kalender-Link funktioniert danach nicht mehr. Fortfahren?' })}</p>
      <p class="muted small">Die Buchungen gehören dem Kunden – der Kalender-Link funktioniert deshalb auch nach einer Pause weiter. Neue Online-Buchungen sind nur bei aktivem Abo möglich.</p>
    </section>
  </div>

  <section class="card" id="leistungen">
    <h2>Leistungen & Preise</h2>
    <p>${scanButton('Preisliste einlesen', { scan: 'leistungen zeiten', url: `/admin/kunden/${c.id}/einlesen`, category: c.category || '', name: c.name, replace: isTemplate(c, services) })}</p>
    <div class="table-wrap"><table class="table services">
      <thead><tr><th>Leistung</th><th>Dauer (Min)</th><th>Preis (€)</th><th>Beschreibung</th><th>Aktiv</th><th></th></tr></thead>
      <tbody>
        ${services.map((sv) => html`<tr><td colspan="6"><form method="post" action="/admin/kunden/${c.id}/leistungen/${sv.id}" class="svc-row">
          ${csrfField(ctx)}
          <input name="name" value="${sv.name}" required>
          <input name="duration_min" type="number" min="5" max="600" step="5" value="${sv.duration_min}">
          <input name="price" value="${sv.price_cents === null ? '' : money(sv.price_cents, { withSymbol: false })}" placeholder="auf Anfrage">
          <input name="description" value="${sv.description || ''}" placeholder="optional">
          <input type="checkbox" name="active" value="1" ${sv.active ? raw('checked') : ''} title="In der Buchung anzeigen">
          <span class="btn-row"><button class="btn small">Speichern</button><button class="btn small danger" name="loeschen" value="1" onclick="return confirm('Leistung löschen?')">✕</button></span>
        </form></td></tr>`)}
        <tr><td colspan="6"><form method="post" action="/admin/kunden/${c.id}/leistungen" class="svc-row new">
          ${csrfField(ctx)}
          <input name="name" placeholder="Neue Leistung" required>
          <input name="duration_min" type="number" min="5" max="600" step="5" value="30">
          <input name="price" placeholder="Preis">
          <input name="description" placeholder="Beschreibung (optional)">
          <span></span>
          <button class="btn small primary">+ Hinzufügen</button>
        </form></td></tr>
      </tbody>
    </table></div>
  </section>

  ${retterSection(ctx, c)}
  ${clientExtras(ctx, c)}

  <section class="card" id="zeiten">
    <h2>Öffnungszeiten & Bot-Einstellungen</h2>
    <form method="post" action="/admin/kunden/${c.id}" class="form">
      ${csrfField(ctx)}<input type="hidden" name="section" value="bot">
      <div class="hours">
        ${WEEKDAY_ORDER.map((k) => input(WEEKDAY_LABELS[k], `h_${k}`, hours[k], { placeholder: 'geschlossen', help: k === 'mo' ? 'z.B. 09:00-12:00, 13:00-18:00' : '' }))}
      </div>
      ${input('Geschlossene Tage (Urlaub, Feiertage)', 'closed_dates', c.closed_dates, { placeholder: '2026-12-24, 2026-12-25, 2026-12-31', help: 'Datumsangaben im Format JJJJ-MM-TT, durch Komma getrennt.' })}
      <div class="row4">
        ${input('Parallele Termine', 'capacity', c.capacity, { type: 'number', attrs: 'min="1" max="50"', help: 'z.B. Anzahl Stühle/Mitarbeiter' })}
        ${input('Zeitraster (Min)', 'slot_interval', c.slot_interval, { type: 'number', attrs: 'min="5" max="120" step="5"' })}
        ${input('Vorlauf (Std.)', 'min_notice_hours', c.min_notice_hours, { type: 'number', attrs: 'min="0" max="168"' })}
        ${input('Max. Tage im Voraus', 'max_days_ahead', c.max_days_ahead, { type: 'number', attrs: 'min="1" max="365"' })}
      </div>
      ${textarea('Begrüßung im Chat', 'greeting', c.greeting, { rows: 2 })}
      ${textarea('Über uns (Buchungsseite)', 'about', c.about, { rows: 3 })}
      ${textarea('Wissen für den Assistenten (FAQ)', 'faq', c.faq, { rows: 6, placeholder: 'Parken: Kostenlose Parkplätze im Hof.\nZahlung: Bar und Karte.\nTermin absagen: bitte 24 h vorher.', help: 'Daraus beantwortet der Assistent Fragen. Eine Info pro Absatz.' })}
      <div class="row">
        ${input('Markenfarbe', 'brand_color', c.brand_color, { type: 'color' })}
        ${select('Zeitzone', 'timezone', TIMEZONES, c.timezone)}
      </div>
      ${input('Link zur Datenschutzerklärung des Kunden', 'privacy_url', c.privacy_url, { placeholder: 'https://… (leer = Muster-Seite unter /b/…/datenschutz)' })}
      ${textarea('Impressum des Kunden (für die Buchungsseite)', 'imprint_text', c.imprint_text, { rows: 4, help: 'Pflicht, wenn der Kunde keine eigene Website mit Impressum hat.' })}
      <button class="btn primary">Speichern</button>
    </form>
  </section>

  <div class="grid2">
    <section class="card" id="stamm">
      <h2>Stammdaten</h2>
      <form method="post" action="/admin/kunden/${c.id}" class="form">
        ${csrfField(ctx)}<input type="hidden" name="section" value="stamm">
        ${input('Firmenname', 'name', c.name, { required: true })}
        <div class="row">${select('Branche', 'category', CAT_OPTIONS, c.category)}${input('Ansprechpartner', 'contact_person', c.contact_person)}</div>
        <div class="row">${input('Telefon', 'phone', c.phone, { type: 'tel' })}${input('E-Mail', 'email', c.email, { type: 'email' })}</div>
        ${input('E-Mail für Buchungs-Benachrichtigungen', 'notify_email', c.notify_email, { type: 'email' })}
        ${input('Website', 'website', c.website)}
        ${input('Straße & Nr.', 'street', c.street)}
        <div class="row">${input('PLZ', 'postcode', c.postcode)}${input('Ort', 'city', c.city)}</div>
        ${input('Adresse der Buchungsseite', 'slug', c.slug, { help: `${config.baseUrl}/b/…` })}
        ${textarea('Interne Notizen', 'notes', c.notes, { rows: 3 })}
        <button class="btn primary">Speichern</button>
      </form>
      <hr>
      ${postButton(ctx, `/admin/kunden/${c.id}/loeschen`, 'Kunde endgültig löschen', { cls: 'btn small danger', confirm: 'Kunde inkl. aller Buchungen und Zahlungen löschen? Das kann nicht rückgängig gemacht werden.' })}
    </section>

    <section class="card" id="termine">
      <h2>Kommende Termine</h2>
      ${bookings.length
        ? html`<table class="table compact"><tbody>${bookings.map((b) => html`<tr class="${b.status === 'storniert' ? 'cancelled' : ''}">
            <td>${formatDateDE(b.date, { weekday: true })}<br><strong>${b.start}</strong></td>
            <td>${b.service_name}<br><small class="muted">${b.customer_name} ${b.customer_phone || ''}</small></td>
            <td class="right">${b.status === 'bestaetigt' ? cancelButtons(ctx, b, back + '#termine') : html`<small>storniert</small>`}</td>
          </tr>`)}</tbody></table>`
        : empty('Keine kommenden Termine.')}
      <form method="post" action="/admin/kunden/${c.id}/buchung" class="form box">
        ${csrfField(ctx)}
        <h3>Termin manuell eintragen</h3>
        ${select('Leistung', 'service_id', services.map((sv) => [sv.id, say`${sv.name} (${sv.duration_min} Min)`]), services[0]?.id)}
        <div class="row">${input('Datum', 'date', t, { type: 'date', required: true })}${input('Uhrzeit', 'start', '10:00', { type: 'time', required: true })}</div>
        <div class="row">${input('Name', 'customer_name', '', { required: true })}${input('Telefon', 'customer_phone', '', { type: 'tel' })}</div>
        ${input('E-Mail (für Bestätigung/Erinnerung)', 'customer_email', '', { type: 'email' })}
        <label class="check"><input type="checkbox" name="force" value="1"> Auch außerhalb freier Zeiten eintragen</label>
        <button class="btn">Termin eintragen</button>
      </form>
    </section>
  </div>`;
  sendHtml(ctx.res, page(ctx, { title: c.name, active: 'kunden', body, actions }));
}

function update(ctx) {
  const c = loadClient(ctx);
  if (!c) return redirectMsg(ctx.res, '/admin/kunden', 'Kunde nicht gefunden', 'err');
  const b = ctx.body;
  const section = str(b.section);
  const back = `/admin/kunden/${c.id}`;
  if (section === 'stamm') {
    const name = str(b.name, 150);
    if (!name) return redirectMsg(ctx.res, back, 'Name fehlt', 'err');
    let slug = str(b.slug, 60).toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || c.slug;
    if (slug !== c.slug && get('SELECT id FROM clients WHERE slug = ? AND id <> ?', slug, c.id)) {
      return redirectMsg(ctx.res, back + '#stamm', 'Diese Seitenadresse ist schon vergeben', 'err');
    }
    updateRow('clients', c.id, {
      name, slug,
      category: CATEGORIES[str(b.category)] ? str(b.category) : '',
      contact_person: str(b.contact_person, 100),
      phone: str(b.phone, 50),
      email: str(b.email, 150),
      notify_email: str(b.notify_email, 150),
      website: str(b.website, 300),
      street: str(b.street, 150),
      postcode: str(b.postcode, 20),
      city: str(b.city, 100),
      notes: str(b.notes, 5000),
    }, ['name', 'slug', 'category', 'contact_person', 'phone', 'email', 'notify_email', 'website', 'street', 'postcode', 'city', 'notes']);
    if (['street', 'postcode', 'city'].some((k) => str(b[k], 150) !== (c[k] || ''))) run('UPDATE clients SET lat = NULL, lon = NULL WHERE id = ?', c.id);
    return redirectMsg(ctx.res, back + '#stamm', 'Stammdaten gespeichert');
  }
  if (section === 'bot') {
    const hours = {};
    const bad = [];
    for (const k of WEEKDAY_ORDER) {
      const v = normalizeHoursText(str(b[`h_${k}`], 100));
      if (v === null) bad.push(WEEKDAY_LABELS[k]);
      hours[k] = v || '';
    }
    if (bad.length) return redirectMsg(ctx.res, back + '#zeiten', `Öffnungszeiten unklar bei: ${bad.map((x) => say(x)).join(', ')}. Format z.B. 09:00-18:00`, 'err');
    const closed = str(b.closed_dates, 2000).split(/[\s,;]+/).filter(isDateString).join(', ');
    const color = /^#[0-9a-f]{6}$/i.test(str(b.brand_color)) ? str(b.brand_color) : c.brand_color;
    const privacy = str(b.privacy_url, 300);
    updateRow('clients', c.id, {
      opening_hours_json: JSON.stringify(hours),
      closed_dates: closed,
      capacity: int(b.capacity, 1, { min: 1, max: 50 }),
      slot_interval: int(b.slot_interval, 15, { min: 5, max: 120 }),
      min_notice_hours: int(b.min_notice_hours, 2, { min: 0, max: 168 }),
      max_days_ahead: int(b.max_days_ahead, 30, { min: 1, max: 365 }),
      greeting: str(b.greeting, 500),
      about: str(b.about, 2000),
      faq: str(b.faq, 8000),
      brand_color: color,
      timezone: TIMEZONES[str(b.timezone)] ? str(b.timezone) : c.timezone,
      privacy_url: /^https?:\/\//i.test(privacy) ? privacy : '',
      imprint_text: str(b.imprint_text, 3000),
    }, ['opening_hours_json', 'closed_dates', 'capacity', 'slot_interval', 'min_notice_hours', 'max_days_ahead', 'greeting', 'about', 'faq', 'brand_color', 'timezone', 'privacy_url', 'imprint_text']);
    return redirectMsg(ctx.res, back + '#zeiten', 'Einstellungen gespeichert');
  }
  if (section === 'abo') {
    const price = parseMoney(b.monthly_price);
    const paidUntil = str(b.paid_until, 10);
    updateRow('clients', c.id, {
      plan_name: str(b.plan_name, 60) || c.plan_name,
      monthly_price_cents: price ?? c.monthly_price_cents,
      paid_until: isDateString(paidUntil) ? paidUntil : c.paid_until,
      stripe_customer_id: str(b.stripe_customer_id, 60) || null,
    }, ['plan_name', 'monthly_price_cents', 'paid_until', 'stripe_customer_id']);
    return redirectMsg(ctx.res, back + '#abo', 'Paket gespeichert');
  }
  redirectMsg(ctx.res, back, 'Nichts geändert', 'err');
}

/** Stehen noch die Vorschlaege der Branche da? Dann ersetzt eine eingelesene Preisliste sie. */
const isTemplate = (c, services) => services.every((s) => (SERVICE_TEMPLATES[c.category] || SERVICE_TEMPLATES.friseur).some(([name]) => name === s.name));

function serviceData(b) {
  const price = str(b.price, 20);
  return {
    name: str(b.name, 120),
    duration_min: int(b.duration_min, 30, { min: 5, max: 600 }),
    price_cents: price ? parseMoney(price) : null,
    description: str(b.description, 300),
  };
}

function addService(ctx) {
  const c = loadClient(ctx);
  if (!c) return redirectMsg(ctx.res, '/admin/kunden', 'Kunde nicht gefunden', 'err');
  const d = serviceData(ctx.body);
  if (!d.name) return redirectMsg(ctx.res, `/admin/kunden/${c.id}#leistungen`, 'Name fehlt', 'err');
  const sort = get('SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM services WHERE client_id = ?', c.id).n;
  insertRow('services', { client_id: c.id, ...d, sort });
  redirectMsg(ctx.res, `/admin/kunden/${c.id}#leistungen`, 'Leistung hinzugefügt');
}

function updateService(ctx) {
  const c = loadClient(ctx);
  const sid = Number(ctx.params.sid);
  if (!c || !get('SELECT id FROM services WHERE id = ? AND client_id = ?', sid, c.id)) {
    return redirectMsg(ctx.res, '/admin/kunden', 'Nicht gefunden', 'err');
  }
  if (ctx.body.loeschen) {
    run('DELETE FROM services WHERE id = ?', sid);
    return redirectMsg(ctx.res, `/admin/kunden/${c.id}#leistungen`, 'Leistung gelöscht');
  }
  const d = serviceData(ctx.body);
  updateRow('services', sid, { ...d, active: ctx.body.active ? 1 : 0 }, ['name', 'duration_min', 'price_cents', 'description', 'active']);
  redirectMsg(ctx.res, `/admin/kunden/${c.id}#leistungen`, 'Leistung gespeichert');
}

function payment(ctx) {
  const c = loadClient(ctx);
  if (!c) return redirectMsg(ctx.res, '/admin/kunden', 'Kunde nicht gefunden', 'err');
  const months = [1, 3, 6, 12].includes(Number(ctx.body.monate)) ? Number(ctx.body.monate) : 1;
  const method = METHODS[str(ctx.body.methode)] ? str(ctx.body.methode) : 'ueberweisung';
  const amount = method === 'kulanz' ? 0 : parseMoney(ctx.body.betrag);
  const paidAt = isDateString(str(ctx.body.datum)) ? str(ctx.body.datum) : undefined;
  recordPayment(c.id, { amountCents: amount ?? undefined, months, method, paidAt, note: str(ctx.body.notiz, 200) });
  const updated = loadClient(ctx);
  redirectMsg(ctx.res, `/admin/kunden/${c.id}#abo`, `Zahlung gebucht – bezahlt bis ${formatDateDE(updated.paid_until)}. Bot läuft.`);
}

function changeStatus(ctx) {
  const c = loadClient(ctx);
  if (!c) return redirectMsg(ctx.res, '/admin/kunden', 'Kunde nicht gefunden', 'err');
  const status = str(ctx.body.status);
  if (!STATUS_LABELS[status]) return redirectMsg(ctx.res, `/admin/kunden/${c.id}`, 'Ungültiger Status', 'err');
  if (status === 'test' && ctx.body.verlaengern) {
    const days = Number(getSettings().trial_days) || 14;
    const t = today(c.timezone);
    const base = c.status === 'test' && c.paid_until && c.paid_until > t ? c.paid_until : t;
    run("UPDATE clients SET status = 'test', paid_until = ?, auto_paused = 0, updated_at = datetime('now') WHERE id = ?", addDays(base, days), c.id);
    return redirectMsg(ctx.res, `/admin/kunden/${c.id}#abo`, `Probezeit bis ${formatDateDE(addDays(base, days))}`);
  }
  setClientStatus(c.id, status);
  redirectMsg(ctx.res, `/admin/kunden/${c.id}#abo`, say`Status: ${STATUS_LABELS[status]}`);
}

function newToken(ctx) {
  const c = loadClient(ctx);
  if (!c) return redirectMsg(ctx.res, '/admin/kunden', 'Kunde nicht gefunden', 'err');
  run('UPDATE clients SET calendar_token = ? WHERE id = ?', randomToken(24), c.id);
  redirectMsg(ctx.res, `/admin/kunden/${c.id}#einbindung`, 'Neuer Kalender-Link erzeugt – dem Kunden schicken.');
}

function manualBooking(ctx) {
  const c = loadClient(ctx);
  if (!c) return redirectMsg(ctx.res, '/admin/kunden', 'Kunde nicht gefunden', 'err');
  const b = ctx.body;
  if (!isTimeString(str(b.start))) return redirectMsg(ctx.res, `/admin/kunden/${c.id}#termine`, 'Uhrzeit ungültig', 'err');
  try {
    createBooking(c, b, { source: 'admin', force: Boolean(b.force) });
    redirectMsg(ctx.res, `/admin/kunden/${c.id}#termine`, 'Termin eingetragen');
  } catch (err) {
    if (!(err instanceof BookingError)) throw err;
    redirectMsg(ctx.res, `/admin/kunden/${c.id}#termine`, err.message, 'err');
  }
}

function remove(ctx) {
  const c = loadClient(ctx);
  if (!c) return redirectMsg(ctx.res, '/admin/kunden', 'Kunde nicht gefunden', 'err');
  run('UPDATE leads SET client_id = NULL WHERE client_id = ?', c.id);
  run('DELETE FROM clients WHERE id = ?', c.id);
  redirectMsg(ctx.res, '/admin/kunden', `Kunde "${c.name}" gelöscht`);
}
