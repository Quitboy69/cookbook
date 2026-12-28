import { REAL_CLIENTS, all } from '../db.js';
import { formatDateDE, formatTimestampDE, today } from '../lib/dates.js';
import { escapeHtml, html, raw } from '../lib/html.js';
import { sendHtml, redirectMsg } from '../lib/http.js';
import { labels } from '../lib/i18n.js';
import { sourceLabel } from '../lib/sources.js';
import { cancelBooking } from '../services/bookings.js';
import { getSettings } from '../settings.js';
import { empty, morePage, page } from '../views/layout.js';
import { cancelButtons } from './admin-retter.js';

export function registerMain(r) {
  r.get('/admin/mehr', (ctx) => sendHtml(ctx.res, morePage(ctx)));
  r.get('/admin/buchungen', bookingsPage);
  r.post('/admin/buchungen/:id/stornieren', (ctx) => {
    cancelBooking(Number(ctx.params.id), { refill: ctx.body.retten === '1' });
    const back = String(ctx.body.back || '');
    redirectMsg(ctx.res, back.startsWith('/admin') && !back.startsWith('//') ? back : '/admin/buchungen', ctx.body.retten === '1' ? 'Termin storniert – der Lücken-Retter sucht Ersatz.' : 'Termin storniert');
  });
  r.get('/admin/protokoll', logPage);
}

function bookingsPage(ctx) {
  const s = getSettings();
  const t = today(s.default_timezone);
  const clientId = Number(ctx.query.get('kunde')) || null;
  const range = ctx.query.get('zeit') || 'kommend';
  const where = [`c.id IN ${REAL_CLIENTS}`];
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
  const clients = all(`SELECT id, name FROM clients WHERE id IN ${REAL_CLIENTS} ORDER BY name`);
  const back = `/admin/buchungen?zeit=${range}${clientId ? `&kunde=${clientId}` : ''}`;
  const body = html`
  <form class="filters card" method="get">
    <select name="kunde"><option value="">Alle Kunden</option>${clients.map((c) => html`<option value="${c.id}" ${c.id === clientId ? raw('selected') : ''}>${c.name}</option>`)}</select>
    <select name="zeit">
      ${[['kommend', 'Kommende'], ['vergangen', 'Vergangene'], ['alle', 'Alle']].map(([v, l]) => html`<option value="${v}" ${v === range ? raw('selected') : ''}>${l}</option>`)}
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
        <td><small>${sourceLabel(b.source)}</small>${b.status === 'storniert' ? html`<br><span class="badge s-gekuendigt">storniert</span>` : ''}</td>
        <td class="right">${b.status === 'bestaetigt' && b.date >= t ? cancelButtons(ctx, b, back) : ''}</td>
      </tr>`)}
    </tbody></table></div>`
    : empty('Keine Buchungen gefunden.')}
  </section>`;
  sendHtml(ctx.res, page(ctx, { title: 'Buchungen', active: 'buchungen', body, actions: html`<a class="btn" href="/admin/kalender">Kalender</a> <a class="btn" href="/admin/export/buchungen.csv" title="Für Excel / Google Sheets">CSV</a>` }));
}

const EVENT_TYPES = labels({
  abo: 'Abo', analyse: 'Analyse', anfrage: 'Anfrage', angebot: 'Angebot', aufgabe: 'Aufgabe', buchung: 'Buchung', export: 'Export', info: 'Hinweis', kunde: 'Kunde', kunden: 'Kunde', lead: 'Lead', leads: 'Lead',
  online: 'Online-Zugang', rechnung: 'Rechnung', retter: 'Lücken-Retter', vorfuehrung: 'Vorführung', zahlung: 'Zahlung',
});
const MAIL_STATUS = labels({ gesendet: 'Gesendet', fehler: 'Fehler', 'nur protokolliert': 'Nur gespeichert' });
/** Verschickte Nachrichten stehen genau so da, wie sie hinausgingen */
const asSent = (text) => raw(escapeHtml(text));

function logPage(ctx) {
  const s = getSettings();
  const events = all(`SELECT * FROM events WHERE client_id IS NULL OR client_id IN ${REAL_CLIENTS} ORDER BY id DESC LIMIT 200`);
  const mails = all('SELECT * FROM outbox ORDER BY id DESC LIMIT 50');
  const body = html`
  <div class="grid2">
  <section class="card">
    <h2>Ereignisse</h2>
    ${events.length ? html`<ul class="list small">${events.map((e) => html`<li><span class="muted">${formatTimestampDE(e.created_at, s.default_timezone)}</span> <span class="badge">${EVENT_TYPES[e.type] || e.type}</span> ${e.message}</li>`)}</ul>` : empty('Noch keine Ereignisse.')}
  </section>
  <section class="card">
    <h2>Postausgang (E-Mails)</h2>
    ${mails.length
      ? html`${mails.map((m) => html`<details class="mail"><summary><span class="muted">${formatTimestampDE(m.created_at, s.default_timezone)}</span> → ${m.recipient}: ${asSent(m.subject)} <span class="badge ${m.status === 'gesendet' ? 's-aktiv' : m.status === 'fehler' ? 's-pausiert' : ''}">${MAIL_STATUS[m.status] || m.status}</span></summary><pre>${asSent(m.body)}</pre>${m.error ? html`<p class="flash err">${m.error}</p>` : ''}</details>`)}`
      : empty('Noch keine E-Mails.')}
  </section>
  </div>`;
  sendHtml(ctx.res, page(ctx, { title: 'Protokoll', active: 'protokoll', body }));
}
