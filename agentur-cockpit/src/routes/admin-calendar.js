// Admin: Wochenkalender mit Kennzahlen (wie die Termin-App im Businessplan) + Anwesenheit.
import { REAL_CLIENTS, all, get, run } from '../db.js';
import { WEEKDAY_ORDER, addDays, formatDateDE, isDateString, isTimeString, shortDay, toMinutes, today, weekdayKey } from '../lib/dates.js';
import { html, money } from '../lib/html.js';
import { int, redirectMsg, sendHtml, str } from '../lib/http.js';
import { t as say } from '../lib/i18n.js';
import { sourceLabel } from '../lib/sources.js';
import { BookingError, createBooking, isOnlineSource } from '../services/bookings.js';
import { clientServices } from '../services/clients.js';
import { parseHoursJson, parseIntervals } from '../services/slots.js';
import { getSettings } from '../settings.js';
import { csrfField, empty, input, page, postButton, select } from '../views/layout.js';
import { cancelButtons } from './admin-retter.js';

export function registerCalendar(r) {
  r.get('/admin/kalender', calendarPage);
  r.post('/admin/kalender/termin', addAppointment);
  r.post('/admin/buchungen/:id/anwesenheit', attendance);
}

export const ATTENDANCE = { erschienen: 'Erschienen', nicht_erschienen: 'Nicht erschienen' };

/** Termine, die sich ueberschneiden, stehen nebeneinander. Liefert [Termin, Spalte, Spalten]. */
export function sideBySide(list) {
  const out = [];
  let group = [], free = [], until = '';
  const close = () => { for (const [b, lane] of group) out.push([b, lane, free.length]); group = []; free = []; };
  for (const b of [...list].sort((x, y) => x.start.localeCompare(y.start) || y.end.localeCompare(x.end))) {
    if (b.start >= until) close();
    let lane = free.findIndex((end) => end <= b.start);
    if (lane < 0) lane = free.length;
    free[lane] = b.end;
    until = group.length && until > b.end ? until : b.end;
    group.push([b, lane]);
  }
  close();
  return out;
}

const DAY_START = 7 * 60;
const DAY_END = 21 * 60;

function monday(dateStr) {
  const idx = WEEKDAY_ORDER.indexOf(weekdayKey(dateStr));
  return addDays(dateStr, -idx);
}

function calendarPage(ctx) {
  const s = getSettings();
  const t = today(s.default_timezone);
  const start = monday(isDateString(ctx.query.get('woche')) ? ctx.query.get('woche') : t);
  const end = addDays(start, 6);
  const clients = all(`SELECT * FROM clients WHERE id IN ${REAL_CLIENTS} ORDER BY name COLLATE NOCASE`);
  const clientId = int(ctx.query.get('kunde'), 0) || null;
  const client = clientId ? clients.find((c) => c.id === clientId) : null;
  const params = clientId ? [start, end, clientId] : [start, end];
  const bookings = all(
    `SELECT b.*, c.name AS client_name, c.brand_color FROM bookings b JOIN clients c ON c.id = b.client_id
     WHERE b.date BETWEEN ? AND ? AND c.id IN ${REAL_CLIENTS} ${clientId ? 'AND b.client_id = ?' : ''} ORDER BY b.date, b.start`,
    ...params,
  );
  const active = bookings.filter((b) => b.status === 'bestaetigt');
  const past = active.filter((b) => b.date < t || (b.date === t && b.end <= new Date().toTimeString().slice(0, 5)));
  const shown = past.filter((b) => b.attendance === 'erschienen').length;
  const noShow = past.filter((b) => b.attendance === 'nicht_erschienen').length;
  const marked = shown + noShow;
  const online = active.filter((b) => isOnlineSource(b.source)).length;
  const cancelled = bookings.filter((b) => b.status === 'storniert').length;

  // Auslastung: gebuchte Minuten / geoeffnete Minuten x Kapazitaet (nur mit gewaehltem Kunden sinnvoll)
  let utilization = null;
  if (client) {
    const hours = parseHoursJson(client.opening_hours_json);
    let open = 0;
    for (let i = 0; i < 7; i++) {
      const iv = parseIntervals(hours[WEEKDAY_ORDER[i]] || '') || [];
      open += iv.reduce((n, [a, b]) => n + (b - a), 0) * (client.capacity || 1);
    }
    const booked = active.reduce((n, b) => n + (toMinutes(b.end) - toMinutes(b.start)), 0);
    utilization = open ? Math.min(100, Math.round((booked / open) * 100)) : null;
  }
  const revenue = client
    ? active.reduce((n, b) => n + (get('SELECT price_cents FROM services WHERE id = ?', b.service_id)?.price_cents || 0), 0)
    : null;

  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const qs = (extra) => `/admin/kalender?${new URLSearchParams({ ...(clientId ? { kunde: clientId } : {}), woche: start, ...extra })}`;
  const back = qs({});
  const hourMarks = [];
  for (let m = DAY_START; m <= DAY_END; m += 60) hourMarks.push(m);
  const pos = (time) => ((Math.min(DAY_END, Math.max(DAY_START, toMinutes(time))) - DAY_START) / (DAY_END - DAY_START)) * 100;
  const services = client ? clientServices(client.id, { onlyActive: true }) : [];

  const body = html`
  <form class="filters" method="get">${select('Kunde', 'kunde', [['', 'Alle Kunden'], ...clients.map((c) => [c.id, c.name])], clientId || '')}<input type="hidden" name="woche" value="${start}"><button class="btn">Anzeigen</button>
    <a class="btn" href="${qs({ woche: addDays(start, -7) })}">← Vorwoche</a><a class="btn" href="${qs({ woche: monday(t) })}">Heute</a><a class="btn" href="${qs({ woche: addDays(start, 7) })}">Nächste Woche →</a></form>
  <section class="kpis">
    <div class="kpi"><span>Termine diese Woche</span><strong>${active.length}</strong><small>${online} online gebucht · ${cancelled} storniert</small></div>
    <div class="kpi"><span>Erschienen</span><strong>${marked ? `${Math.round((shown / marked) * 100)} %` : '–'}</strong><small>${marked} von ${past.length} vergangenen markiert</small></div>
    <div class="kpi ${marked && noShow / marked > 0.1 ? 'warn' : ''}"><span>No-Show-Quote</span><strong>${marked ? `${Math.round((noShow / marked) * 100)} %` : '–'}</strong><small>Erinnerungen senken sie</small></div>
    <div class="kpi"><span>${client ? 'Auslastung' : 'Online-Anteil'}</span><strong>${client ? (utilization === null ? '–' : `${utilization} %`) : active.length ? `${Math.round((online / active.length) * 100)} %` : '–'}</strong><small>${client && revenue ? `Umsatz des Betriebs ca. ${money(revenue)}` : client ? 'gebuchte vs. offene Zeit' : 'Termine über Widget/Seite'}</small></div>
  </section>
  <section class="card cal-card">
    <h2>${formatDateDE(start)} – ${formatDateDE(end)}</h2>
    <div class="cal">
      <div class="cal-times">${hourMarks.map((m) => html`<span style="top:${((m - DAY_START) / (DAY_END - DAY_START)) * 100}%">${String(m / 60).padStart(2, '0')}:00</span>`)}</div>
      ${days.map((d) => {
        const list = bookings.filter((b) => b.date === d);
        return html`<div class="cal-day ${d === t ? 'today' : ''}"><div class="cal-head">${shortDay(d)} ${d.slice(8)}.${d.slice(5, 7)}.</div>
          <div class="cal-body">${hourMarks.map((m) => html`<i style="top:${((m - DAY_START) / (DAY_END - DAY_START)) * 100}%"></i>`)}
          ${sideBySide(list).map(([b, lane, lanes]) => {
            const top = pos(b.start);
            const h = Math.max(3, pos(b.end) - top);
            return html`<details class="ev ${h < 5.4 ? 'kurz' : ''} ${lanes > 1 ? 'eng' : ''} ${b.status === 'storniert' ? 'cancelled' : ''} ${b.attendance ? `att-${b.attendance}` : ''}" style="top:${top}%;height:${h}%;--platz:${lane};--plaetze:${lanes};--c:${b.brand_color || '#4f46e5'}">
              <summary><b>${b.start}</b> ${b.customer_name} <br><small>${b.service_name}${clientId ? '' : ` · ${b.client_name}`}</small></summary>
              <div class="ev-pop"><strong>${b.service_name}</strong><br>${formatDateDE(b.date, { weekday: true })}, ${b.start}–${b.end}<br>${b.customer_name} ${b.customer_phone || ''}<br><small>${b.client_name} · Quelle: ${sourceLabel(b.source)}${b.note ? ` · ${b.note}` : ''}</small>
                ${b.status === 'storniert'
                  ? html`<p><em>storniert</em></p>`
                  : html`<div class="actions">${Object.entries(ATTENDANCE).map(([k, l]) => postButton(ctx, `/admin/buchungen/${b.id}/anwesenheit`, `${b.attendance === k ? '✓ ' : ''}${l}`, { cls: 'btn small', fields: { value: k, back } }))}
                    ${cancelButtons(ctx, b, back)}</div>`}
              </div></details>`;
          })}</div></div>`;
      })}
    </div>
    ${bookings.length ? '' : empty('Keine Termine in dieser Woche.')}
  </section>
  <section class="card"><h2>Termin hinzufügen</h2>
    ${client
      ? services.length
        ? html`<form method="post" action="/admin/kalender/termin" class="form">${csrfField(ctx)}<input type="hidden" name="client_id" value="${client.id}"><input type="hidden" name="back" value="${back}">
          <div class="row4">${select('Leistung', 'service_id', services.map((sv) => [sv.id, say`${sv.name} (${sv.duration_min} Min)`]), services[0].id)}
            ${input('Datum', 'date', t >= start && t <= end ? t : start, { type: 'date', required: true })}${input('Uhrzeit', 'start', '10:00', { type: 'time', required: true })}${input('Name', 'customer_name', '', { required: true })}</div>
          <div class="row">${input('Telefon', 'customer_phone', '', { type: 'tel' })}${input('E-Mail', 'customer_email', '', { type: 'email' })}</div>
          ${input('Notiz', 'note', '')}
          <label class="check"><input type="checkbox" name="force" value="1"> Auch außerhalb freier Zeiten eintragen</label>
          <button class="btn primary">Termin eintragen</button></form>`
        : empty('Dieser Kunde hat noch keine aktiven Leistungen.')
      : html`<p class="muted">Wähle oben einen Kunden, um Termine einzutragen und die Auslastung zu sehen.</p>`}
  </section>`;
  sendHtml(ctx.res, page(ctx, { title: 'Kalender', active: 'kalender', body }));
}

function safeBack(ctx, fallback) {
  const b = str(ctx.body.back, 300);
  return b.startsWith('/admin') && !b.startsWith('//') ? b : fallback;
}

function addAppointment(ctx) {
  const b = ctx.body;
  const client = get('SELECT * FROM clients WHERE id = ?', int(b.client_id, 0));
  const back = safeBack(ctx, '/admin/kalender');
  if (!client) return redirectMsg(ctx.res, back, 'Kunde nicht gefunden', 'err');
  if (!isTimeString(str(b.start))) return redirectMsg(ctx.res, back, 'Uhrzeit ungültig', 'err');
  try {
    createBooking(client, b, { source: 'admin', force: Boolean(b.force) });
    redirectMsg(ctx.res, back, 'Termin eingetragen');
  } catch (err) {
    if (!(err instanceof BookingError)) throw err;
    redirectMsg(ctx.res, back, err.message, 'err');
  }
}

function attendance(ctx) {
  const value = str(ctx.body.value);
  const id = Number(ctx.params.id);
  if (ATTENDANCE[value]) {
    const cur = get('SELECT attendance FROM bookings WHERE id = ?', id)?.attendance;
    run('UPDATE bookings SET attendance = ? WHERE id = ?', cur === value ? null : value, id);
  }
  redirectMsg(ctx.res, safeBack(ctx, '/admin/kalender'), 'Gespeichert');
}
