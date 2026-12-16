import { baseUrlIsLocal, config } from '../config.js';
import { all, get } from '../db.js';
import { addDays, diffDays, formatDateDE, formatTimestampDE, today } from '../lib/dates.js';
import { html, money } from '../lib/html.js';
import { sendHtml, redirectMsg } from '../lib/http.js';
import { aiEnabled } from '../services/ai.js';
import { financeSummary } from '../services/billing.js';
import { cancelBooking } from '../services/bookings.js';
import { queuedCount } from '../services/leads.js';
import { mailConfigured } from '../services/notify.js';
import { getSettings } from '../settings.js';
import { empty, page, postButton, statusBadge } from '../views/layout.js';

export function registerMain(r) {
  r.get('/admin', dashboard);
  r.get('/admin/buchungen', bookingsPage);
  r.post('/admin/buchungen/:id/stornieren', (ctx) => {
    cancelBooking(Number(ctx.params.id));
    redirectMsg(ctx.res, ctx.body.back || '/admin/buchungen', 'Termin storniert');
  });
  r.get('/admin/protokoll', logPage);
}

function dashboard(ctx) {
  const s = getSettings();
  const t = today(s.default_timezone);
  const fin = financeSummary();
  const leadsOpen = get("SELECT COUNT(*) n FROM leads WHERE status IN ('neu','analysiert')").n;
  const hotLeads = all(
    "SELECT * FROM leads WHERE status IN ('analysiert','neu') AND (has_booking IS NULL OR has_booking = 0) ORDER BY lead_score DESC, id DESC LIMIT 5",
  );
  const upcoming = all(
    `SELECT b.*, c.name AS client_name FROM bookings b JOIN clients c ON c.id = b.client_id
     WHERE b.status = 'bestaetigt' AND b.date BETWEEN ? AND ? ORDER BY b.date, b.start LIMIT 8`,
    t,
    addDays(t, 7),
  );
  const upcomingCount = get("SELECT COUNT(*) n FROM bookings WHERE status = 'bestaetigt' AND date BETWEEN ? AND ?", t, addDays(t, 7)).n;
  const trialsEnding = all("SELECT * FROM clients WHERE status = 'test' AND paid_until <= ? ORDER BY paid_until", addDays(t, 3));
  const followUps = all("SELECT * FROM leads WHERE next_action_at IS NOT NULL AND next_action_at <> '' AND next_action_at <= ? AND status NOT IN ('gewonnen','verloren','ungeeignet') ORDER BY next_action_at", t);
  const events = all('SELECT * FROM events ORDER BY id DESC LIMIT 8');
  const queue = queuedCount();
  const isEmpty = !fin.total && !get('SELECT id FROM leads LIMIT 1');

  const todo = [
    ...fin.overdue.map((c) => html`<li><a href="/admin/kunden/${c.id}#abo">${c.name}</a> – Zahlung überfällig seit ${formatDateDE(c.paid_until)} ${statusBadge('ueberfaellig')}</li>`),
    ...trialsEnding.map((c) => html`<li><a href="/admin/kunden/${c.id}#abo">${c.name}</a> – Testphase endet ${diffDays(c.paid_until, t) < 0 ? 'abgelaufen' : `am ${formatDateDE(c.paid_until)}`}: jetzt nachfassen!</li>`),
    ...followUps.map((l) => html`<li><a href="/admin/leads/${l.id}">${l.name}</a> – Wiedervorlage ${formatDateDE(l.next_action_at)}</li>`),
  ];

  const body = html`
  ${isEmpty ? html`<section class="card highlight">
    <h2>So startest du (ohne Startkapital)</h2>
    <ol class="steps">
      <li><a href="/admin/einstellungen">Einstellungen</a>: Name deiner Agentur, Kontakt, Land, Bankdaten eintragen.</li>
      <li><a href="/admin/leads/suche">Leads suchen</a>: z.B. „Friseur“ in deiner Stadt – Firmen aus OpenStreetMap, kostenlos.</li>
      <li>„Alle Websites prüfen“: Die Software findet Betriebe <strong>ohne</strong> Online-Buchung und erstellt den Website-Check.</li>
      <li>Website-Check ausdrucken, vorbeigehen, Demo auf dem Handy zeigen, 14 Tage gratis testen lassen.</li>
      <li>Nach dem Test: Zahlung erfassen → Bot läuft weiter. Keine Zahlung → Bot pausiert automatisch.</li>
    </ol>
  </section>` : ''}
  <section class="kpis">
    <div class="kpi"><span>Monatlicher Umsatz (MRR)</span><strong>${money(fin.mrr)}</strong><small>${fin.byStatus.aktiv + fin.byStatus.ueberfaellig} zahlende Kunden</small></div>
    <div class="kpi"><span>In Testphase</span><strong>${fin.byStatus.test}</strong><small>Potenzial +${money(fin.potential)}/Monat</small></div>
    <div class="kpi ${fin.overdue.length ? 'warn' : ''}"><span>Zahlung überfällig</span><strong>${fin.overdue.length}</strong><small>${fin.byStatus.pausiert} pausiert</small></div>
    <div class="kpi"><span>Offene Leads</span><strong>${leadsOpen}</strong><small>${queue ? `${queue} Analysen laufen` : 'bereit zum Kontaktieren'}</small></div>
    <div class="kpi"><span>Buchungen (7 Tage)</span><strong>${upcomingCount}</strong><small>über alle Kunden</small></div>
    <div class="kpi"><span>Eingenommen ${t.slice(0, 4)}</span><strong>${money(fin.year)}</strong><small>diesen Monat ${money(fin.thisMonth)}</small></div>
  </section>

  <div class="grid2">
    <section class="card">
      <h2>Zu tun</h2>
      ${todo.length ? html`<ul class="list">${todo}</ul>` : empty('Nichts offen. 👍')}
    </section>
    <section class="card">
      <h2>Heißeste Leads</h2>
      ${hotLeads.length
        ? html`<table class="table compact"><tbody>${hotLeads.map((l) => html`<tr><td><a href="/admin/leads/${l.id}">${l.name}</a><br><small class="muted">${l.city || ''}${l.website ? '' : ' · keine Website'}</small></td><td class="right"><span class="score good">${l.lead_score ?? '–'}</span></td></tr>`)}</tbody></table>`
        : empty(html`Noch keine Leads. <a href="/admin/leads/suche">Jetzt suchen →</a>`)}
    </section>
    <section class="card">
      <h2>Nächste Termine</h2>
      ${upcoming.length
        ? html`<table class="table compact"><tbody>${upcoming.map((b) => html`<tr><td>${formatDateDE(b.date, { weekday: true })} ${b.start}</td><td>${b.client_name}<br><small class="muted">${b.service_name} · ${b.customer_name}</small></td></tr>`)}</tbody></table>`
        : empty('Keine Termine in den nächsten 7 Tagen.')}
    </section>
    <section class="card">
      <h2>Letzte Ereignisse</h2>
      ${events.length ? html`<ul class="list small">${events.map((e) => html`<li><span class="muted">${formatTimestampDE(e.created_at, s.default_timezone)}</span> ${e.message}</li>`)}</ul>` : empty('Noch nichts passiert.')}
    </section>
  </div>
  <section class="card muted-card">
    <strong>Systemstatus:</strong>
    KI ${aiEnabled() ? html`<span class="badge s-aktiv">aktiv (Gemini)</span>` : html`<span class="badge">aus – Vorlagen werden genutzt</span>`}
    · E-Mail ${mailConfigured() ? html`<span class="badge s-aktiv">eingerichtet</span>` : html`<span class="badge">nur Protokoll</span>`}
    · Kunden-Bots erreichbar: ${baseUrlIsLocal()
      ? html`<span class="badge s-ueberfaellig">nur auf diesem PC</span> <a href="/admin/einstellungen#verbindungen">Für echte Kunden online stellen →</a>`
      : html`<span class="badge s-aktiv">${config.baseUrl}</span>`}
  </section>`;
  sendHtml(ctx.res, page(ctx, { title: 'Übersicht', active: 'dashboard', body }));
}

function bookingsPage(ctx) {
  const s = getSettings();
  const t = today(s.default_timezone);
  const clientId = Number(ctx.query.get('kunde')) || null;
  const range = ctx.query.get('zeit') || 'kommend';
  const where = ['1=1'];
  const params = [];
  if (clientId) {
    where.push('b.client_id = ?');
    params.push(clientId);
  }
  if (range === 'kommend') {
    where.push("b.date >= ? AND b.status = 'bestaetigt'");
    params.push(t);
  } else if (range === 'vergangen') {
    where.push('b.date < ?');
    params.push(t);
  }
  const order = range === 'vergangen' ? 'b.date DESC, b.start DESC' : 'b.date, b.start';
  const rows = all(
    `SELECT b.*, c.name AS client_name FROM bookings b JOIN clients c ON c.id = b.client_id WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT 300`,
    ...params,
  );
  const clients = all('SELECT id, name FROM clients ORDER BY name');
  const back = `/admin/buchungen?zeit=${range}${clientId ? `&kunde=${clientId}` : ''}`;
  const body = html`
  <form class="filters card" method="get">
    <select name="kunde"><option value="">Alle Kunden</option>${clients.map((c) => html`<option value="${c.id}" ${c.id === clientId ? html`selected` : ''}>${c.name}</option>`)}</select>
    <select name="zeit">
      ${[['kommend', 'Kommende'], ['vergangen', 'Vergangene'], ['alle', 'Alle']].map(([v, l]) => html`<option value="${v}" ${v === range ? html`selected` : ''}>${l}</option>`)}
    </select>
    <button class="btn">Filtern</button>
  </form>
  <section class="card">
  ${rows.length
    ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Termin</th><th>Kunde (Firma)</th><th>Leistung</th><th>Endkunde</th><th>Quelle</th><th></th></tr></thead><tbody>
      ${rows.map((b) => html`<tr class="${b.status === 'storniert' ? 'cancelled' : ''}">
        <td>${formatDateDE(b.date, { weekday: true })}<br><strong>${b.start}–${b.end}</strong></td>
        <td><a href="/admin/kunden/${b.client_id}">${b.client_name}</a></td>
        <td>${b.service_name}</td>
        <td>${b.customer_name}<br><small class="muted">${b.customer_phone || ''} ${b.customer_email || ''}</small>${b.note ? html`<br><small>📝 ${b.note}</small>` : ''}</td>
        <td><small>${b.source}</small>${b.status === 'storniert' ? html`<br><span class="badge s-gekuendigt">storniert</span>` : ''}</td>
        <td class="right">${b.status === 'bestaetigt' && b.date >= t ? postButton(ctx, `/admin/buchungen/${b.id}/stornieren`, 'Stornieren', { cls: 'btn small danger', confirm: 'Termin wirklich stornieren?', fields: { back } }) : ''}</td>
      </tr>`)}
    </tbody></table></div>`
    : empty('Keine Buchungen gefunden.')}
  </section>`;
  sendHtml(ctx.res, page(ctx, { title: 'Buchungen', active: 'buchungen', body }));
}

function logPage(ctx) {
  const s = getSettings();
  const events = all('SELECT * FROM events ORDER BY id DESC LIMIT 200');
  const mails = all('SELECT * FROM outbox ORDER BY id DESC LIMIT 50');
  const body = html`
  <div class="grid2">
  <section class="card">
    <h2>Ereignisse</h2>
    ${events.length ? html`<ul class="list small">${events.map((e) => html`<li><span class="muted">${formatTimestampDE(e.created_at, s.default_timezone)}</span> <span class="badge">${e.type}</span> ${e.message}</li>`)}</ul>` : empty('Noch keine Ereignisse.')}
  </section>
  <section class="card">
    <h2>Postausgang (E-Mails)</h2>
    ${mails.length
      ? html`${mails.map((m) => html`<details class="mail"><summary><span class="muted">${formatTimestampDE(m.created_at, s.default_timezone)}</span> → ${m.recipient}: ${m.subject} <span class="badge ${m.status === 'gesendet' ? 's-aktiv' : m.status === 'fehler' ? 's-pausiert' : ''}">${m.status}</span></summary><pre>${m.body}</pre>${m.error ? html`<p class="flash err">${m.error}</p>` : ''}</details>`)}`
      : empty('Noch keine E-Mails.')}
  </section>
  </div>`;
  sendHtml(ctx.res, page(ctx, { title: 'Protokoll', active: 'protokoll', body }));
}
