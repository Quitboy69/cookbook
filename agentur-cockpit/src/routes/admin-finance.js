import { all, get } from '../db.js';
import { addDays, formatDateDE, today } from '../lib/dates.js';
import { html, money, parseMoney } from '../lib/html.js';
import { redirectMsg, sendHtml, str } from '../lib/http.js';
import { STATUS_LABELS, financeSummary, serviceState } from '../services/billing.js';
import { SETTING_DEFAULTS, SMALL_BUSINESS_NOTES, getSettings, saveSettings, smallBusinessNote } from '../settings.js';
import { csrfField, empty, input, page, select, statusBadge, textarea } from '../views/layout.js';

export function registerFinance(r) {
  r.get('/admin/finanzen', finance);
  r.get('/admin/rechnung/:id', invoice);
  r.get('/admin/einstellungen', settingsPage);
  r.post('/admin/einstellungen', saveSettingsHandler);
}

function finance(ctx) {
  const fin = financeSummary();
  const clients = all('SELECT * FROM clients ORDER BY name COLLATE NOCASE');
  const payments = all('SELECT p.*, c.name AS client_name FROM payments p JOIN clients c ON c.id = p.client_id ORDER BY p.paid_at DESC, p.id DESC LIMIT 200');
  const months = all("SELECT substr(paid_at,1,7) AS m, SUM(amount_cents) AS s, COUNT(*) AS n FROM payments GROUP BY m ORDER BY m DESC LIMIT 12");
  const maxMonth = Math.max(1, ...months.map((m) => m.s));
  const body = html`
  <section class="kpis">
    <div class="kpi"><span>MRR (monatlich wiederkehrend)</span><strong>${money(fin.mrr)}</strong><small>Jahreswert ${money(fin.mrr * 12)}</small></div>
    <div class="kpi"><span>Eingenommen ${today().slice(0, 4)}</span><strong>${money(fin.year)}</strong><small>diesen Monat ${money(fin.thisMonth)}</small></div>
    <div class="kpi"><span>Testphasen-Potenzial</span><strong>${money(fin.potential)}</strong><small>${fin.byStatus.test} Kunden im Test</small></div>
    <div class="kpi ${fin.overdue.length ? 'warn' : ''}"><span>Überfällig</span><strong>${fin.overdue.length}</strong><small>${money(fin.overdue.reduce((s, c) => s + c.monthly_price_cents, 0))} offen</small></div>
  </section>
  <div class="grid2">
    <section class="card">
      <h2>Abos</h2>
      ${clients.length
        ? html`<table class="table compact"><thead><tr><th>Kunde</th><th>Status</th><th>Preis</th><th>Bezahlt bis</th></tr></thead><tbody>
          ${clients.map((c) => html`<tr><td><a href="/admin/kunden/${c.id}#abo">${c.name}</a></td><td>${statusBadge(serviceState(c).status)}</td><td>${money(c.monthly_price_cents)}</td><td>${formatDateDE(c.paid_until)}</td></tr>`)}
        </tbody></table>`
        : empty('Noch keine Kunden.')}
    </section>
    <section class="card">
      <h2>Einnahmen pro Monat</h2>
      ${months.length
        ? html`<div class="bars">${months.map((m) => html`<div class="bar-row"><span>${m.m.slice(5)}/${m.m.slice(0, 4)}</span><div class="bar"><i style="width:${Math.round((m.s / maxMonth) * 100)}%"></i></div><strong>${money(m.s)}</strong></div>`)}</div>`
        : empty('Noch keine Zahlungen.')}
    </section>
  </div>
  <section class="card">
    <h2>Zahlungen & Rechnungen</h2>
    ${payments.length
      ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Datum</th><th>Kunde</th><th>Zeitraum</th><th>Art</th><th>Betrag</th><th>Rechnung</th></tr></thead><tbody>
        ${payments.map((p) => html`<tr><td>${formatDateDE(p.paid_at)}</td><td><a href="/admin/kunden/${p.client_id}#abo">${p.client_name}</a></td><td><small>${formatDateDE(p.period_from)} – ${formatDateDE(p.period_to)}</small></td><td><small>${p.method}</small></td><td>${money(p.amount_cents)}</td>
          <td>${p.invoice_no ? html`<a href="/admin/rechnung/${p.id}" target="_blank">${p.invoice_no}</a>` : '–'}</td></tr>`)}
      </tbody></table></div>`
      : empty('Noch keine Zahlungen erfasst.')}
    <p class="muted small">Status-Legende: ${Object.values(STATUS_LABELS).join(' · ')}. Der Bot läuft nur bei Testphase, Aktiv oder Überfällig (Kulanzfrist).</p>
  </section>`;
  sendHtml(ctx.res, page(ctx, { title: 'Finanzen', active: 'finanzen', body }));
}

function invoice(ctx) {
  const p = get('SELECT * FROM payments WHERE id = ?', Number(ctx.params.id));
  if (!p) return redirectMsg(ctx.res, '/admin/finanzen', 'Rechnung nicht gefunden', 'err');
  const c = get('SELECT * FROM clients WHERE id = ?', p.client_id);
  const s = getSettings();
  const small = s.small_business === '1';
  const rate = Number(s.vat_rate) || 0;
  const gross = p.amount_cents;
  const net = small ? gross : Math.round(gross / (1 + rate / 100));
  const vat = gross - net;
  const due = addDays(p.paid_at, Number(s.payment_terms_days) || 14);
  const out = html`<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>Rechnung ${p.invoice_no}</title>
<link rel="stylesheet" href="/assets/report.css"></head><body>
<div class="noprint bar"><button onclick="window.print()">Drucken / als PDF speichern</button> <a href="/admin/kunden/${c.id}#abo">← zurück</a></div>
<article class="invoice">
  <header class="inv-head">
    <div class="sender">${s.agency_name} · ${s.agency_street} · ${s.agency_postcode} ${s.agency_city}</div>
    <div class="from"><strong>${s.agency_name}</strong><br>${s.owner_name}<br>${s.agency_street}<br>${s.agency_postcode} ${s.agency_city}<br>${s.agency_phone}<br>${s.agency_email}</div>
  </header>
  <div class="to">${c.name}<br>${c.contact_person ? html`${c.contact_person}<br>` : ''}${c.street}<br>${c.postcode} ${c.city}</div>
  <table class="meta">
    <tr><td>Rechnungsnummer</td><td><strong>${p.invoice_no}</strong></td></tr>
    <tr><td>Rechnungsdatum</td><td>${formatDateDE(p.paid_at)}</td></tr>
    <tr><td>Leistungszeitraum</td><td>${formatDateDE(p.period_from)} – ${formatDateDE(p.period_to)}</td></tr>
  </table>
  <h1>Rechnung</h1>
  <table class="items">
    <thead><tr><th>Beschreibung</th><th class="right">Betrag</th></tr></thead>
    <tbody>
      <tr><td>${c.plan_name}: Online-Buchungsassistent inkl. Betrieb, Hosting & Betreuung<br><small>${formatDateDE(p.period_from)} – ${formatDateDE(p.period_to)}${p.note ? ` · ${p.note}` : ''}</small></td><td class="right">${money(net)}</td></tr>
    </tbody>
    <tfoot>
      ${small ? '' : html`<tr><td>Nettobetrag</td><td class="right">${money(net)}</td></tr><tr><td>USt. ${rate} %</td><td class="right">${money(vat)}</td></tr>`}
      <tr class="total"><td>Gesamtbetrag</td><td class="right">${money(gross)}</td></tr>
    </tfoot>
  </table>
  ${small ? html`<p>${smallBusinessNote(s)}</p>` : ''}
  <p>${p.method === 'ueberweisung' ? html`Bitte überweisen Sie den Betrag bis zum ${formatDateDE(due)} unter Angabe der Rechnungsnummer.` : html`Betrag bereits erhalten (${p.method}). Vielen Dank!`}</p>
  <footer class="inv-foot">
    <div>${s.agency_name}<br>${s.owner_name}</div>
    <div>${s.tax_number ? html`Steuernr.: ${s.tax_number}<br>` : ''}${s.vat_id ? html`USt-IdNr.: ${s.vat_id}` : ''}</div>
    <div>${s.bank_name}<br>IBAN: ${s.iban}<br>${s.bic ? html`BIC: ${s.bic}` : ''}</div>
  </footer>
</article></body></html>`;
  sendHtml(ctx.res, out);
}

function settingsPage(ctx) {
  const s = getSettings();
  const body = html`<form method="post" action="/admin/einstellungen" class="form">
  ${csrfField(ctx)}
  <div class="grid2">
    <section class="card">
      <h2>Deine Agentur</h2>
      ${input('Name der Agentur', 'agency_name', s.agency_name, { required: true, help: 'Erscheint im Cockpit, im Website-Check und auf Rechnungen.' })}
      ${input('Dein Name', 'owner_name', s.owner_name)}
      ${input('Straße & Nr.', 'agency_street', s.agency_street)}
      <div class="row">${input('PLZ', 'agency_postcode', s.agency_postcode)}${input('Ort', 'agency_city', s.agency_city)}</div>
      <div class="row">${input('Telefon', 'agency_phone', s.agency_phone)}${input('E-Mail', 'agency_email', s.agency_email, { type: 'email' })}</div>
      ${input('Website', 'agency_website', s.agency_website)}
      ${select('„Buchung via …“ im Assistenten anzeigen', 'widget_branding', { 1: 'Ja (gratis Werbung für dich)', 0: 'Nein' }, s.widget_branding)}
    </section>
    <section class="card">
      <h2>Rechnungen & Steuern</h2>
      ${select('Land', 'country', { DE: 'Deutschland', AT: 'Österreich', CH: 'Schweiz' }, s.country)}
      ${select('Kleinunternehmer (keine USt.)', 'small_business', { 1: 'Ja – Kleinunternehmerregelung', 0: 'Nein – Umsatzsteuer ausweisen' }, s.small_business)}
      <div class="row">${input('USt.-Satz (%)', 'vat_rate', s.vat_rate, { type: 'number' })}${input('Zahlungsziel (Tage)', 'payment_terms_days', s.payment_terms_days, { type: 'number' })}</div>
      ${textarea('Hinweis Kleinunternehmer', 'small_business_note', s.small_business_note, { rows: 2, placeholder: SMALL_BUSINESS_NOTES[s.country] || SMALL_BUSINESS_NOTES.DE, help: 'Leer = Standardtext für dein Land.' })}
      <div class="row">${input('Steuernummer', 'tax_number', s.tax_number)}${input('USt-IdNr. / UID', 'vat_id', s.vat_id)}</div>
      ${input('Bank', 'bank_name', s.bank_name)}
      <div class="row">${input('IBAN', 'iban', s.iban)}${input('BIC', 'bic', s.bic)}</div>
      <div class="row">${input('Rechnungs-Präfix', 'invoice_prefix', s.invoice_prefix)}${input('Nächste Rechnungsnummer', 'invoice_next', s.invoice_next, { type: 'number' })}</div>
    </section>
    <section class="card">
      <h2>Abo-Standards</h2>
      <div class="row">${input('Standard-Paket', 'default_plan_name', s.default_plan_name)}${input('Standard-Monatspreis (€)', 'default_price', money(s.default_price_cents, { withSymbol: false }))}</div>
      <div class="row">${input('Testphase (Tage)', 'trial_days', s.trial_days, { type: 'number' })}${input('Kulanzfrist bei Zahlungsverzug (Tage)', 'grace_days', s.grace_days, { type: 'number', help: 'Danach pausiert der Bot automatisch.' })}</div>
    </section>
    <section class="card">
      <h2>Sonstiges</h2>
      ${select('Standard-Zeitzone für neue Kunden', 'default_timezone', { 'Europe/Berlin': 'Deutschland', 'Europe/Vienna': 'Österreich', 'Europe/Zurich': 'Schweiz' }, s.default_timezone)}
      ${input('Kundendaten in Buchungen anonymisieren nach (Tagen)', 'retention_days', s.retention_days, { type: 'number', help: 'DSGVO: alte Termine werden automatisch anonymisiert (min. 30).' })}
      <p class="muted small">Zugangsdaten (Passwort, KI-Schlüssel, E-Mail-Server, Stripe, Telegram) stehen aus Sicherheitsgründen in der Datei <code>.env</code> auf dem Server.</p>
    </section>
  </div>
  <button class="btn primary">Einstellungen speichern</button>
  </form>`;
  sendHtml(ctx.res, page(ctx, { title: 'Einstellungen', active: 'einstellungen', body }));
}

function saveSettingsHandler(ctx) {
  const values = {};
  for (const key of Object.keys(SETTING_DEFAULTS)) {
    if (key in ctx.body) values[key] = str(ctx.body[key], 1000);
  }
  if ('default_price' in ctx.body) {
    const cents = parseMoney(ctx.body.default_price);
    if (cents !== null) values.default_price_cents = String(cents);
  }
  for (const k of ['trial_days', 'grace_days', 'retention_days', 'payment_terms_days', 'invoice_next', 'vat_rate']) {
    if (k in values && !/^\d+(\.\d+)?$/.test(values[k])) delete values[k];
  }
  if (!values.agency_name) delete values.agency_name;
  saveSettings(values);
  redirectMsg(ctx.res, '/admin/einstellungen', 'Einstellungen gespeichert');
}
