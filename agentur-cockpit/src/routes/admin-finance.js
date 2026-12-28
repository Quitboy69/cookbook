import { DESKTOP, SETTING_ENV, baseIsLive, baseUrlIsLocal, config, setByEnv } from '../config.js';
import { REAL_CLIENTS, all, get, insertRow, run } from '../db.js';
import { MIN_PASSWORD_LENGTH, endOtherSessions, passwordFromEnv, passwordMatches, setAdminPassword } from '../lib/auth.js';
import { addDays, formatDateDE, isDateString, today } from '../lib/dates.js';
import { html, money, parseMoney } from '../lib/html.js';
import { redirectMsg, sendHtml, str } from '../lib/http.js';
import { german, inGerman, t as say } from '../lib/i18n.js';
import { BUDGET_CATEGORIES, areaDistribution, budgetOverview, geoDistribution, newClientsPerMonth, planCalc, planDistribution, revenueSeries, saasKpis } from '../services/analytics.js';
import { PAYMENT_METHODS, STATUS_LABELS, serviceState } from '../services/billing.js';
import { AREAS, clientItems, quoteItems, settleInvoice } from '../services/catalog.js';
import { barChart, donut, lineChart, progress } from '../views/charts.js';
import { letterHead, recipientBlock } from '../views/letter.js';
import { aiEnabled, aiName } from '../services/ai.js';
import { mailConfigured } from '../services/notify.js';
import {
  CONNECTION_KEYS,
  SECRET_KEYS,
  SETTING_DEFAULTS,
  SMALL_BUSINESS_NOTES,
  getSettings,
  saveInternalSettings,
  saveSettings,
  smallBusinessNote,
  teamMembers,
} from '../settings.js';
import { csrfField, empty, input, langPicker, page, postButton, select, statusBadge, textarea } from '../views/layout.js';
import { lanAddresses } from '../lib/lan.js';

export function registerFinance(r) {
  r.get('/admin/finanzen', finance);
  r.get('/admin/rechnung/:id', invoice);
  r.post('/admin/rechnung/:id/bezahlt', settle);
  r.post('/admin/ausgaben', expenseCreate);
  r.post('/admin/ausgaben/:id/loeschen', expenseDelete);
  r.get('/admin/einstellungen', settingsPage);
  r.post('/admin/einstellungen', saveSettingsHandler);
  r.post('/admin/einstellungen/verbindungen', saveConnections);
  r.post('/admin/einstellungen/passwort', changePassword);
}

function finance(ctx) {
  const k = saasKpis();
  const fin = k.finance;
  const clients = all(`SELECT * FROM clients WHERE id IN ${REAL_CLIENTS} ORDER BY name COLLATE NOCASE`);
  const payments = all('SELECT p.*, c.name AS client_name FROM payments p JOIN clients c ON c.id = p.client_id ORDER BY p.paid_at DESC, p.id DESC LIMIT 200');
  const openInv = payments.filter((p) => p.open);
  const series = revenueSeries(12);
  const plans = planDistribution();
  const areas = areaDistribution();
  const geo = geoDistribution();
  const growth = newClientsPerMonth(12);
  const budget = budgetOverview();
  const expenses = all('SELECT * FROM expenses ORDER BY spent_on DESC, id DESC LIMIT 100');
  const t = today();
  const ml = (m) => `${m.slice(5)}/${m.slice(2, 4)}`;
  // Planrechner (wie im Businessplan: Anzahl Kunden x Preis)
  const q = (name, def) => Math.max(0, Math.min(100000, Number.parseInt(ctx.query.get(name) ?? def, 10) || 0));
  const calcItems = [
    { label: 'Websites (einmalig)', count: q('websites', 4), price_cents: parseMoney(ctx.query.get('website_preis') ?? '799') ?? 79900, billing: 'einmalig' },
    { label: 'Website-Wartung', count: q('wartung', 4), price_cents: parseMoney(ctx.query.get('wartung_preis') ?? '49') ?? 4900, billing: 'monatlich' },
    { label: 'Buchungsbot-Abos', count: q('bots', 10), price_cents: parseMoney(ctx.query.get('bot_preis') ?? '49') ?? 4900, billing: 'monatlich' },
    { label: 'Automatisierungen (einmalig)', count: q('autos', 1), price_cents: parseMoney(ctx.query.get('auto_preis') ?? '990') ?? 99000, billing: 'einmalig' },
    { label: 'Social-Media-Kunden', count: q('social', 0), price_cents: parseMoney(ctx.query.get('social_preis') ?? '299') ?? 29900, billing: 'monatlich' },
  ];
  const calc = planCalc(calcItems);
  const body = html`
  <section class="kpis">
    <div class="kpi"><span>MRR (monatlich wiederkehrend)</span><strong>${money(k.mrr)}</strong><small>${k.mrrGrowth === null ? 'Verlauf ab nächstem Monat' : `${k.mrrGrowth > 0 ? '+' : ''}${String(k.mrrGrowth).replace('.', ',')} % zum Vormonat`}</small></div>
    <div class="kpi"><span>ARR (Jahreswert)</span><strong>${money(k.arr)}</strong><small>Ø pro Kunde ${money(k.arpu)}</small></div>
    <div class="kpi"><span>Eingenommen ${t.slice(0, 4)}</span><strong>${money(fin.year)}</strong><small>diesen Monat ${money(fin.thisMonth)}</small></div>
    <div class="kpi ${k.openInvoices.n ? 'warn' : ''}"><span>Offene Rechnungen</span><strong>${money(k.openInvoices.s)}</strong><small>${k.openInvoices.n} Rechnung(en)</small></div>
    <div class="kpi"><span>Zahlende Kunden</span><strong>${k.paying}</strong><small>${fin.byStatus.test} im Test (${money(fin.potential)} Potenzial)</small></div>
    <div class="kpi ${k.churn > 5 ? 'warn' : ''}"><span>Kündigungsrate (30 T.)</span><strong>${String(k.churn).replace('.', ',')} %</strong><small>${k.cancelled30} Kündigung(en)</small></div>
    <div class="kpi"><span>Lead → Kunde</span><strong>${String(k.conversion).replace('.', ',')} %</strong><small>${k.won} von ${k.leadsTotal} Leads</small></div>
    <div class="kpi ${fin.overdue.length ? 'warn' : ''}"><span>Überfällig</span><strong>${fin.overdue.length}</strong><small>${money(fin.overdue.reduce((n, c) => n + c.monthly_price_cents, 0))} / Monat</small></div>
  </section>
  <div class="grid2">
    <section class="card">${barChart(series.map((r) => ({ label: ml(r.month), values: [r.abo, r.einmalig] })), ['Abo-Zahlungen', 'Einmal-Leistungen'], { title: 'Einnahmen der letzten 12 Monate' })}</section>
    <section class="card">${series.some((r) => r.mrr !== null)
      ? lineChart(series.map((r) => ({ label: ml(r.month), value: r.mrr })), { title: 'MRR-Verlauf' })
      : html`<h3>MRR-Verlauf</h3>${empty('Wird automatisch jede Stunde festgehalten – nach ein paar Monaten siehst du hier die Kurve.')}`}
      ${barChart(growth.map((g) => ({ label: ml(g.month), values: [g.n] })), ['Neue Kunden'], { isMoney: false, height: 140, title: 'Neue Kunden pro Monat' })}</section>
  </div>
  <div class="grid3">
    <section class="card">${donut(plans.map((p) => ({ label: p.name, value: p.n })), { title: 'Kunden nach Tarif' })}</section>
    <section class="card">${areas.length ? donut(areas.map((a) => ({ label: AREAS[a.area] || a.area, value: Math.round(a.mrr / 100) })), { title: 'Zusatzpakete (€/Monat)' }) : html`<h3>Zusatzpakete</h3>${empty('Noch keine Zusatzpakete gebucht.')}`}</section>
    <section class="card"><h3>Kunden nach Ort</h3>${geo.length ? html`<table class="table compact"><tbody>${geo.map((g) => html`<tr><td>${g.city}</td><td class="right">${g.n}</td></tr>`)}</tbody></table>` : empty('–')}</section>
  </div>
  ${openInv.length
    ? html`<section class="card" id="offen"><h2>Offene Rechnungen</h2><table class="table compact"><thead><tr><th>Datum</th><th>Kunde</th><th>Rechnung</th><th>Betrag</th><th>Fällig</th><th></th></tr></thead><tbody>
      ${openInv.map((p) => {
        const due = addDays(p.paid_at, Number(getSettings().payment_terms_days) || 14);
        return html`<tr class="${due < t ? 'overdue' : ''}"><td>${formatDateDE(p.paid_at)}</td><td><a href="/admin/kunden/${p.client_id}#pakete">${p.client_name}</a></td><td><a href="/admin/rechnung/${p.id}" target="_blank">${p.invoice_no}</a></td><td>${money(p.amount_cents)}</td><td>${formatDateDE(due)}</td>
          <td>${postButton(ctx, `/admin/rechnung/${p.id}/bezahlt`, '✓ Bezahlt', { cls: 'btn small' })}</td></tr>`;
      })}</tbody></table></section>`
    : ''}
  <div class="grid2">
    <section class="card">
      <h2>Abos</h2>
      ${clients.length
        ? html`<table class="table compact"><thead><tr><th>Kunde</th><th>Status</th><th>Preis</th><th>Bezahlt bis</th></tr></thead><tbody>
          ${clients.map((c) => html`<tr><td><a href="/admin/kunden/${c.id}#abo">${c.name}</a></td><td>${statusBadge(serviceState(c).status)}</td><td>${money(c.monthly_price_cents)}</td><td>${formatDateDE(c.paid_until)}</td></tr>`)}
        </tbody></table>`
        : empty('Noch keine Kunden.')}
    </section>
    <section class="card" id="budget">
      <h2>Budget & Ausgaben</h2>
      <p class="muted small">Plan-Budget aus dem Businessplan (änderbar unter Einstellungen). Ziel: so wenig wie möglich ausgeben und Ausgaben aus den ersten Einnahmen bezahlen.</p>
      <table class="table compact"><thead><tr><th>Posten</th><th class="right">Budget</th><th class="right">Ausgegeben</th><th></th></tr></thead><tbody>
        ${budget.rows.map((r) => html`<tr><td>${r.label}</td><td class="right">${money(r.budget)}</td><td class="right">${money(r.spent)}</td><td style="width:30%">${progress(r.spent, r.budget, { warn: true })}</td></tr>`)}
        <tr class="total"><td><strong>Gesamt</strong></td><td class="right">${money(budget.totalBudget)}</td><td class="right">${money(budget.totalSpent)}</td><td></td></tr>
        <tr><td>Einnahmen gesamt</td><td></td><td class="right">${money(budget.income)}</td><td></td></tr>
        <tr class="total"><td><strong>Ergebnis (Einnahmen − Ausgaben)</strong></td><td></td><td class="right"><strong class="${budget.profit < 0 ? 'neg' : 'pos'}">${money(budget.profit)}</strong></td><td></td></tr>
      </tbody></table>
      <form method="post" action="/admin/ausgaben" class="form box">${csrfField(ctx)}
        <div class="row4">${input('Datum', 'spent_on', t, { type: 'date', required: true })}${select('Posten', 'category', Object.fromEntries(Object.entries(BUDGET_CATEGORIES).map(([k2, [l]]) => [k2, l])), 'software')}${input('Beschreibung', 'description', '', { required: true, placeholder: 'Domain, Werbung, Kurs …' })}${input('Betrag (€)', 'amount', '', { required: true })}</div>
        <button class="btn">Ausgabe erfassen</button></form>
      ${expenses.length
        ? html`<details><summary>Alle Ausgaben (${expenses.length})</summary><table class="table compact"><tbody>${expenses.map((e) => html`<tr><td>${formatDateDE(e.spent_on)}</td><td>${BUDGET_CATEGORIES[e.category]?.[0] || e.category}</td><td>${e.description}</td><td class="right">${money(e.amount_cents)}</td>
          <td>${postButton(ctx, `/admin/ausgaben/${e.id}/loeschen`, '✕', { cls: 'btn small danger', confirm: 'Ausgabe löschen?' })}</td></tr>`)}</tbody></table></details>`
        : ''}
    </section>
  </div>
  <section class="card" id="rechner"><h2>Planrechner</h2>
    <p class="muted small">Wie im Businessplan: „2 Websites × 799 €“ oder „100 Kunden × 39 € im Monat“ – trag deine Ziele ein.</p>
    <form method="get" action="/admin/finanzen#rechner" class="calc">
      ${calcItems.map((it, i) => {
        const [cn, pn] = [['websites', 'website_preis'], ['wartung', 'wartung_preis'], ['bots', 'bot_preis'], ['autos', 'auto_preis'], ['social', 'social_preis']][i];
        return html`<div class="calc-row"><span>${it.label}</span><input type="number" min="0" name="${cn}" value="${it.count}" aria-label="Anzahl"><span class="x">×</span><input name="${pn}" value="${money(it.price_cents, { withSymbol: false })}" aria-label="Preis"><span class="unit">€${it.billing === 'monatlich' ? ' / Monat' : ''}</span><strong>${money(it.count * it.price_cents)}</strong></div>`;
      })}
      <button class="btn">Berechnen</button></form>
    <div class="kpis">
      <div class="kpi"><span>Einmalig</span><strong>${money(calc.once)}</strong></div>
      <div class="kpi"><span>Monatlich wiederkehrend</span><strong>${money(calc.monthly)}</strong><small>pro Jahr ${money(calc.monthly * 12)}</small></div>
      <div class="kpi"><span>Jahr 1 gesamt</span><strong>${money(calc.once + calc.monthly * 12)}</strong><small>aufgeteilt auf ${Math.max(1, teamMembers().length || 3)} Personen: ${money(Math.round((calc.once + calc.monthly * 12) / Math.max(1, teamMembers().length || 3)))}</small></div>
    </div>
    <p class="muted small">Zum Vergleich SaaS-Modell aus dem Plan: 10 Kunden × 39 € = ${money(39000)} · 50 × 39 € = ${money(195000)} · 100 × 39 € = ${money(390000)} · 500 × 39 € = ${money(1950000)} pro Monat.</p>
  </section>
  <section class="card">
    <h2>Zahlungen & Rechnungen <a class="btn small" href="/admin/export/zahlungen.csv">CSV</a> <a class="btn small" href="/admin/export/ausgaben.csv">Ausgaben-CSV</a></h2>
    ${payments.length
      ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Datum</th><th>Kunde</th><th>Leistung</th><th>Art</th><th>Betrag</th><th>Status</th><th>Rechnung</th></tr></thead><tbody>
        ${payments.map((p) => html`<tr><td>${formatDateDE(p.paid_at)}</td><td><a href="/admin/kunden/${p.client_id}#abo">${p.client_name}</a></td>
          <td><small>${quoteItems(p).map((i) => i.name).join(', ') || (p.period_from ? html`Abo ${formatDateDE(p.period_from)} – ${formatDateDE(p.period_to)}` : 'Einmal-Leistung')}</small></td><td><small>${p.method}</small></td><td>${money(p.amount_cents)}</td>
          <td>${p.open ? html`<span class="badge s-ueberfaellig">offen</span>` : html`<span class="badge s-aktiv">bezahlt</span>`}</td>
          <td>${p.invoice_no ? html`<a href="/admin/rechnung/${p.id}" target="_blank">${p.invoice_no}</a>` : '–'}</td></tr>`)}
      </tbody></table></div>`
      : empty('Noch keine Zahlungen erfasst.')}
    <p class="muted small">Status-Legende: ${Object.values(STATUS_LABELS).map((x) => say(x)).join(' · ')}. Der Bot läuft nur bei Probezeit, Aktiv oder Überfällig (Kulanzfrist).</p>
  </section>`;
  sendHtml(ctx.res, page(ctx, { title: 'Finanzen', active: 'finanzen', body }));
}

function settle(ctx) {
  settleInvoice(Number(ctx.params.id), today());
  redirectMsg(ctx.res, '/admin/finanzen#offen', 'Als bezahlt markiert');
}

function expenseCreate(ctx) {
  const b = ctx.body;
  const amount = parseMoney(b.amount);
  if (!isDateString(b.spent_on) || !str(b.description) || !amount || amount <= 0) return redirectMsg(ctx.res, '/admin/finanzen#budget', 'Datum, Beschreibung und Betrag angeben', 'err');
  insertRow('expenses', { spent_on: b.spent_on, category: BUDGET_CATEGORIES[b.category] ? b.category : 'sonstiges', description: str(b.description, 200), amount_cents: amount });
  redirectMsg(ctx.res, '/admin/finanzen#budget', 'Ausgabe erfasst');
}

function expenseDelete(ctx) {
  run('DELETE FROM expenses WHERE id = ?', Number(ctx.params.id));
  redirectMsg(ctx.res, '/admin/finanzen#budget', 'Gelöscht');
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
  const toNet = (cents) => (small ? cents : Math.round(cents / (1 + rate / 100)));
  const items = quoteItems(p);
  let lines;
  if (items.length) {
    lines = items.map((i) => ({ name: `${i.name}${(i.qty || 1) > 1 ? ` (${i.qty} × ${money(i.price_cents)})` : ''}`, sub: [i.description, p.note].filter(Boolean).join(' · '), net: toNet(i.price_cents * (i.qty || 1)) }));
    const diff = net - lines.reduce((n, l) => n + l.net, 0); // Rundungsdifferenz auf erste Zeile
    if (lines.length) lines[0].net += diff;
  } else {
    const extras = clientItems(c.id).map((i) => i.name);
    lines = german([
      {
        name: `${c.plan_name}: Online-Buchungsassistent inkl. Betrieb, Hosting & Betreuung${extras.length ? ` + ${extras.join(', ')}` : ''}`,
        sub: `${formatDateDE(p.period_from)} – ${formatDateDE(p.period_to)}${p.note ? ` · ${p.note}` : ''}`,
        net,
      },
    ]);
  }
  const out = html`<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>Rechnung ${p.invoice_no}</title>
<link rel="stylesheet" href="/assets/report.css"></head><body>
<div class="noprint bar"><button onclick="window.print()">Drucken / als PDF speichern</button> <a href="/admin/kunden/${c.id}#abo">← zurück</a> <a href="/admin/finanzen">Finanzen</a></div>
${inGerman(() => html`<article class="invoice" lang="de">
  ${letterHead(s)}
  ${recipientBlock(c)}
  <table class="meta">
    <tr><td>Rechnungsnummer</td><td><strong>${p.invoice_no}</strong></td></tr>
    <tr><td>Rechnungsdatum</td><td>${formatDateDE(p.paid_at)}</td></tr>
    ${p.period_from ? html`<tr><td>Leistungszeitraum</td><td>${formatDateDE(p.period_from)} – ${formatDateDE(p.period_to)}</td></tr>` : html`<tr><td>Leistungsdatum</td><td>${formatDateDE(p.paid_at)}</td></tr>`}
  </table>
  <h1>Rechnung</h1>
  <table class="items">
    <thead><tr><th>Beschreibung</th><th class="right">Betrag</th></tr></thead>
    <tbody>
      ${lines.map((l) => html`<tr><td>${l.name}${l.sub ? html`<br><small>${l.sub}</small>` : ''}</td><td class="right">${money(l.net)}</td></tr>`)}
    </tbody>
    <tfoot>
      ${small ? '' : html`<tr><td>Nettobetrag</td><td class="right">${money(net)}</td></tr><tr><td>USt. ${rate} %</td><td class="right">${money(vat)}</td></tr>`}
      <tr class="total"><td>Gesamtbetrag</td><td class="right">${money(gross)}</td></tr>
    </tfoot>
  </table>
  ${small ? html`<p>${smallBusinessNote(s)}</p>` : ''}
  <p>${p.open || (p.method === 'ueberweisung' && p.period_from) ? html`Bitte überweisen Sie den Betrag bis zum ${formatDateDE(due)} unter Angabe der Rechnungsnummer.` : html`Betrag bereits erhalten (${PAYMENT_METHODS[p.method] || p.method}${p.settled_on ? `, ${formatDateDE(p.settled_on)}` : ''}). Vielen Dank!`}</p>
  <footer class="inv-foot">
    <div>${s.agency_name}<br>${s.owner_name}</div>
    <div>${s.tax_number ? html`Steuernr.: ${s.tax_number}<br>` : ''}${s.vat_id ? html`USt-IdNr.: ${s.vat_id}` : ''}</div>
    <div>${s.bank_name ? html`${s.bank_name}<br>` : ''}${s.iban ? html`IBAN: ${s.iban}<br>` : ''}${s.bic ? html`BIC: ${s.bic}` : ''}</div>
  </footer>
</article>`)}</body></html>`;
  sendHtml(ctx.res, out);
}

function settingsPage(ctx) {
  const s = getSettings();
  const local = baseUrlIsLocal();
  const install = html`<section class="card install-card" id="app">
    <h2>📱 Cockpit als App auf iPhone 14/15 & Mac</h2>
    ${local
      ? html`<p class="warn">Dafür brauchst du eine eigene Adresse und musst das Cockpit für unterwegs freigeben. Beides geht unter <a href="/admin/online">Online-Zugang</a>.</p>`
      : html`<p>Adresse: <code>${config.baseUrl}/admin</code>. Überall dieselben Daten: Du machst am Mac genau dort weiter, wo du am Handy aufgehört hast.</p>`}
    <div class="grid3 install-steps">
      <div><strong>iPhone / iPad</strong><ol><li>Adresse in <b>Safari</b> öffnen und anmelden</li><li>Unten auf <b>Teilen</b> tippen (Quadrat mit Pfeil)</li><li><b>„Zum Home-Bildschirm“</b> → Hinzufügen</li></ol></div>
      <div><strong>Mac</strong><ol><li>Safari: Menü <b>Ablage → Zum Dock hinzufügen</b></li><li>oder Chrome: Symbol <b>Installieren</b> rechts in der Adressleiste</li></ol></div>
      <div><strong>Gut zu wissen</strong><ol><li>Du bleibst 30 Tage angemeldet</li><li>Unten die Tab-Leiste, unter <b>Mehr</b> findest du alle Bereiche</li></ol></div>
    </div>
  </section>`;
  const body = html`<section class="card" id="sprache"><h2>Sprache</h2><p class="muted small">Gilt für dieses Gerät. Rechnungen, Angebote und Rechtstexte bleiben deutsch.</p>${langPicker('/admin/einstellungen')}</section>
  ${install}<form method="post" action="/admin/einstellungen" class="form">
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
      ${select('„Buchung via …“ im Assistenten anzeigen', 'widget_branding', { 1: 'Ja (kostenlose Werbung für dich)', 0: 'Nein' }, s.widget_branding)}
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
      <div class="row">${input('Probezeit (Tage)', 'trial_days', s.trial_days, { type: 'number' })}${input('Kulanzfrist bei Zahlungsverzug (Tage)', 'grace_days', s.grace_days, { type: 'number', help: 'Danach pausiert der Bot automatisch.' })}</div>
    </section>
    <section class="card">
      <h2>Sonstiges</h2>
      ${select('Standard-Zeitzone für neue Kunden', 'default_timezone', { 'Europe/Berlin': 'Deutschland', 'Europe/Vienna': 'Österreich', 'Europe/Zurich': 'Schweiz' }, s.default_timezone)}
      ${input('Kundendaten in Buchungen anonymisieren nach (Tagen)', 'retention_days', s.retention_days, { type: 'number', help: 'DSGVO: alte Termine werden automatisch anonymisiert (min. 30).' })}
      ${DESKTOP ? phoneField(s) : ''}
    </section>
    <section class="card" id="team">
      <h2>Team & Ziel</h2>
      ${input('Teammitglieder (mit Komma trennen)', 'team_members', s.team_members, { placeholder: 'Alex, Sam, Kim', help: 'Für die Verteilung von Aufgaben und den Planrechner.' })}
      ${input('Ziel: zahlende Kunden', 'goal_clients', s.goal_clients, { type: 'number', help: 'Laut Plan: 3 zahlende Kunden im ersten Monat. Fortschritt steht auf der Übersicht.' })}
    </section>
    <section class="card" id="landing">
      <h2>Agentur-Website</h2>
      <p class="muted small">Deine eigene Landingpage mit Paketen und kostenlosem Website-Check (erzeugt automatisch Leads). <a href="/agentur" target="_blank">Vorschau ↗</a></p>
      ${select('Öffentlich unter /agentur und /', 'landing_enabled', { 0: 'Aus (nur Vorschau für dich)', 1: 'An' }, s.landing_enabled)}
      ${textarea('Hauptaussage', 'landing_claim', s.landing_claim, { rows: 2 })}
      ${input('Laufband-Vorteile (mit * trennen)', 'landing_usps', s.landing_usps)}
      ${textarea('Impressum-Zusatz (Rechtsform, Gewerbe, Behörde/Kammer)', 'agency_imprint', s.agency_imprint, { rows: 3, placeholder: 'Rechtsform: OG\nGewerbe: Dienstleistungen in der automatischen Datenverarbeitung und Informationstechnik\nGewerbebehörde: Bezirkshauptmannschaft …\nMitglied der WKO' })}
    </section>
    <section class="card" id="heute">
      <h2>Stadt-Netzwerk „Heute frei“</h2>
      <p class="muted small">Eine öffentliche Seite mit allen freien Terminen deiner Kunden – mit Blitz-Terminen, Kombi-Terminen und Nachtstadt in 3D. Ohne Provision. Es erscheinen nur Betriebe, die beim jeweiligen Kunden unter „Lücken-Retter & Netzwerk“ freigegeben sind. <a href="/heute" target="_blank">Vorschau ↗</a></p>
      ${select('Öffentlich unter /heute', 'heute_enabled', { 0: 'Aus (nur Vorschau für dich)', 1: 'An' }, s.heute_enabled)}
      ${input('Ort in der Überschrift', 'heute_ort', s.heute_ort, { placeholder: s.agency_city || 'Wels', help: 'Leer = der Ort, in dem die meisten Betriebe sind.' })}
    </section>
    <section class="card" id="budget-plan">
      <h2>Budget aus dem Businessplan (€)</h2>
      <p class="muted small">Leer = Plan-Wert. Wird unter Finanzen mit deinen echten Ausgaben verglichen.</p>
      <div class="row">${Object.entries(BUDGET_CATEGORIES).slice(0, 3).map(([k, [label, def]]) => input(label, `budget_${k}`, s[`budget_${k}`], { type: 'number', placeholder: String(def) }))}</div>
      <div class="row">${Object.entries(BUDGET_CATEGORIES).slice(3).map(([k, [label, def]]) => input(label, `budget_${k}`, s[`budget_${k}`], { type: 'number', placeholder: String(def) }))}</div>
    </section>
  </div>
  <button class="btn primary">Einstellungen speichern</button>
  </form>
  ${connectionsForm(ctx)}
  ${passwordForm(ctx)}`;
  sendHtml(ctx.res, page(ctx, { title: 'Einstellungen', active: 'einstellungen', body }));
}

/** Feld fuer Zugangsdaten: Geheimes wird nie angezeigt, Werte aus der .env sind gesperrt. */
function connField(label, key, s, { type = 'text', placeholder = '', help = '' } = {}) {
  if (setByEnv(key)) {
    return input(label, `_${key}`, SECRET_KEYS.includes(key) ? '••••••••' : process.env[SETTING_ENV[key]], {
      help: 'Fest in der .env-Datei gesetzt.',
      attrs: 'disabled',
    });
  }
  if (SECRET_KEYS.includes(key)) {
    const stored = Boolean(s[key]);
    return html`${input(label, key, '', {
      type: 'password',
      placeholder: stored ? 'gespeichert – leer lassen, um zu behalten' : placeholder,
      help,
      attrs: 'autocomplete="off"',
    })}${stored ? html`<label class="check small"><input type="checkbox" name="clear_${key}" value="1"> gespeicherten Wert entfernen</label>` : ''}`;
  }
  return input(label, key, s[key] || '', { type, placeholder, help });
}

function connectionsForm(ctx) {
  const s = getSettings();
  const local = baseUrlIsLocal();
  return html`<form method="post" action="/admin/einstellungen/verbindungen" class="form" id="verbindungen">
  ${csrfField(ctx)}
  <div class="grid2">
    <section class="card">
      <h2>Online-Adresse deiner Bots</h2>
      ${local
        ? html`<div class="flash info">Deine Buchungsseiten öffnen sich gerade nur an diesem Computer. Mit dem <a href="/admin/online">Online-Zugang</a> erreichen sie auch alle Handys.</div>`
        : html`<p class="muted small">Buchungsseiten, Widget und Kalender-Links verwenden gerade <strong>${config.baseUrl}</strong>${baseIsLive() ? '' : html`. Der <a href="/admin/online">Online-Zugang</a> ist aber ausgeschaltet`}.</p>`}
      ${connField('Öffentliche Adresse (BASE_URL)', 'base_url', s, { placeholder: config.baseUrl, help: 'Nur nötig, wenn das Cockpit auf einem Server läuft. Sonst leer lassen.' })}
      <h2>KI (optional, kostenloses Kontingent)</h2>
      <p class="muted small">Status: ${aiEnabled() ? html`aktiv (${aiName()})` : 'aus – das Cockpit nutzt dann Textvorlagen'}. Den Schlüssel gibt es kostenlos bei Google AI Studio.</p>
      ${connField('Gemini API-Schlüssel', 'gemini_api_key', s, { placeholder: 'AIza…' })}
      ${connField('Gemini-Modell', 'gemini_model', s, { placeholder: 'gemini-flash-lite-latest' })}
    </section>
    <section class="card">
      <h2>E-Mail-Versand (optional)</h2>
      <p class="muted small">Status: ${mailConfigured() ? 'eingerichtet' : 'aus – Mails landen nur im Protokoll'}. Für Buchungsbestätigungen und Erinnerungen.</p>
      <div class="row">${connField('SMTP-Server', 'smtp_host', s, { placeholder: 'smtp.example.com' })}${connField('Port', 'smtp_port', s, { placeholder: '465', type: 'number' })}</div>
      ${setByEnv('smtp_secure')
        ? ''
        : select('Verschlüsselung', 'smtp_secure', { 1: 'SSL/TLS (Port 465)', 0: 'STARTTLS / keine (Port 587)' }, s.smtp_secure || '1')}
      <div class="row">${connField('Benutzer', 'smtp_user', s)}${connField('Passwort', 'smtp_pass', s)}</div>
      ${connField('Absender', 'smtp_from', s, { placeholder: 'Deine Agentur <termine@…>' })}
      <h2>Benachrichtigungen & Zahlungen (optional)</h2>
      <div class="row">${connField('Telegram-Bot-Token', 'telegram_bot_token', s)}${connField('Telegram-Chat-ID', 'telegram_chat_id', s)}</div>
      ${connField('Stripe Webhook-Secret', 'stripe_webhook_secret', s, { placeholder: 'whsec_…' })}
      <p class="muted small">Zugangsdaten liegen nur in deiner lokalen Datenbank${DESKTOP ? html` (<code>${config.dataDir}</code>)` : ''}. Werte in der <code>.env</code> haben Vorrang.</p>
    </section>
  </div>
  <button class="btn primary">Verbindungen speichern</button>
  </form>`;
}

function passwordForm(ctx) {
  if (passwordFromEnv()) {
    return html`<section class="card muted-card"><strong>Passwort:</strong> wird über <code>ADMIN_PASSWORD</code> in der .env festgelegt.</section>`;
  }
  return html`<form method="post" action="/admin/einstellungen/passwort" class="form" id="passwort">
  ${csrfField(ctx)}
  <section class="card">
    <h2>Passwort ändern</h2>
    <div class="row">
      ${input('Aktuelles Passwort', 'current', '', { type: 'password', required: true, attrs: 'autocomplete="current-password"' })}
      ${input(`Neues Passwort (mind. ${MIN_PASSWORD_LENGTH} Zeichen)`, 'password', '', { type: 'password', required: true, attrs: `minlength="${MIN_PASSWORD_LENGTH}" autocomplete="new-password"` })}
      ${input('Neues Passwort wiederholen', 'password2', '', { type: 'password', required: true, attrs: 'autocomplete="new-password"' })}
    </div>
    <button class="btn">Passwort ändern</button>
  </section>
  </form>`;
}

function saveConnections(ctx) {
  const values = {};
  for (const key of CONNECTION_KEYS) {
    if (setByEnv(key)) continue;
    if (SECRET_KEYS.includes(key)) {
      if (ctx.body[`clear_${key}`]) values[key] = null;
      else if (String(ctx.body[key] || '').trim()) values[key] = str(ctx.body[key], 500);
      continue;
    }
    if (!(key in ctx.body)) continue;
    const v = str(ctx.body[key], 500);
    values[key] = v === '' ? null : v;
  }
  if (values.base_url) {
    let ok = false;
    try {
      const u = new URL(values.base_url);
      ok = (u.protocol === 'https:' || u.protocol === 'http:') && !u.search && !u.hash;
    } catch {
      ok = false;
    }
    if (!ok) return redirectMsg(ctx.res, '/admin/einstellungen#verbindungen', 'Die Online-Adresse muss mit https:// beginnen, z. B. https://termine.deine-agentur.at', 'err');
    values.base_url = values.base_url.replace(/\/+$/, '');
  }
  if (values.smtp_port && !/^\d{1,5}$/.test(values.smtp_port)) delete values.smtp_port;
  saveInternalSettings(values);
  redirectMsg(ctx.res, '/admin/einstellungen#verbindungen', 'Verbindungen gespeichert');
}

function changePassword(ctx) {
  if (passwordFromEnv()) return redirectMsg(ctx.res, '/admin/einstellungen', 'Das Passwort steht in der .env-Datei.', 'err');
  if (!passwordMatches(ctx.body.current || '')) return redirectMsg(ctx.res, '/admin/einstellungen#passwort', 'Aktuelles Passwort ist falsch.', 'err');
  const pw = String(ctx.body.password || '');
  if (pw !== String(ctx.body.password2 || '')) return redirectMsg(ctx.res, '/admin/einstellungen#passwort', 'Die neuen Passwörter stimmen nicht überein.', 'err');
  if (pw.length < MIN_PASSWORD_LENGTH) return redirectMsg(ctx.res, '/admin/einstellungen#passwort', `Bitte mindestens ${MIN_PASSWORD_LENGTH} Zeichen.`, 'err');
  setAdminPassword(pw);
  endOtherSessions(ctx.sessionId);
  redirectMsg(ctx.res, '/admin/einstellungen', 'Passwort geändert. Andere Geräte wurden abgemeldet.');
}

/** Desktop: Cockpit auch vom Handy im selben WLAN oeffnen (wirkt nach einem Neustart des Cockpits). */
function phoneField(s) {
  const on = s.phone_lan === '1';
  const active = process.env.COCKPIT_LAN === '1';
  const urls = lanAddresses().slice(0, 2).map((ip) => `http://${ip}:${config.port}`);
  let status = '';
  if (on && active) {
    status = urls.length
      ? html`<p class="small"><strong>Aktiv.</strong> Am iPhone in Safari eintippen: ${urls.map((u, i) => html`${i ? ' oder ' : ''}<code>${u}</code>`)} → anmelden → Teilen → „Zum Home-Bildschirm“.</p>`
      : html`<p class="small">Aktiv – aber dieser PC ist gerade in keinem WLAN.</p>`;
  } else if (on) {
    status = html`<p class="small"><strong>Noch ein Schritt:</strong> Cockpit-Fenster schließen und das Programm neu starten. Fragt Windows nach, auf „Zugriff zulassen“ klicken.</p>`;
  } else if (active) {
    status = html`<p class="small">Wird beim nächsten Start ausgeschaltet.</p>`;
  }
  return html`${select('Cockpit am Handy öffnen (selbes WLAN)', 'phone_lan', { 0: 'Aus (nur an diesem PC)', 1: 'An' }, s.phone_lan, { help: 'Nur im eigenen WLAN (zu Hause, Büro) – nicht in öffentlichen WLANs. Der PC muss an sein und das Cockpit laufen.' })}${status}`;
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
  for (const k of ['trial_days', 'grace_days', 'retention_days', 'payment_terms_days', 'invoice_next', 'vat_rate', 'goal_clients']) {
    if (k in values && !/^\d+(\.\d+)?$/.test(values[k])) delete values[k];
  }
  for (const k of Object.keys(values).filter((x) => x.startsWith('budget_'))) {
    if (values[k] !== '' && !/^\d+$/.test(values[k])) delete values[k];
  }
  if ('landing_enabled' in values) values.landing_enabled = values.landing_enabled === '1' ? '1' : '0';
  if ('heute_enabled' in values) values.heute_enabled = values.heute_enabled === '1' ? '1' : '0';
  if ('phone_lan' in values) values.phone_lan = values.phone_lan === '1' ? '1' : '0';
  if ('team_members' in values) values.team_members = values.team_members.split(',').map((x) => x.trim().slice(0, 40)).filter(Boolean).slice(0, 12).join(', ');
  if (!values.agency_name) delete values.agency_name;
  saveSettings(values);
  redirectMsg(ctx.res, '/admin/einstellungen', 'Einstellungen gespeichert');
}
