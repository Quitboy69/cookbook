// Cockpit: Luecken-Retter und Stadt-Netzwerk je Kunde (Zahlen, Einstellungen, Freigabe) und die Karte fuer die Uebersicht.
import { get } from '../db.js';
import { formatDateDE, nowInTz } from '../lib/dates.js';
import { html, money } from '../lib/html.js';
import { redirectMsg } from '../lib/http.js';
import { count } from '../lib/i18n.js';
import { setClientMeta } from '../services/catalog.js';
import { heuteEnabled, networkStats } from '../services/network.js';
import { retterOverview, retterStats, saveRetterConfig, stopGap } from '../services/retter.js';
import { getSettings } from '../settings.js';
import { csrfField, input, postButton, select } from '../views/layout.js';

export function registerRetter(r) {
  r.post('/admin/kunden/:id/retter', save);
  r.post('/admin/kunden/:id/retter/stopp', stop);
}

const load = (ctx) => get('SELECT * FROM clients WHERE id = ?', Number(ctx.params.id));
const termine = (n) => count(n, 'Termin', 'Termine');

/** Zwei Knoepfe: absagen und Ersatz suchen – oder nur absagen (z. B. weil der Betrieb zu hat). */
export function cancelButtons(ctx, b, back) {
  const action = `/admin/buchungen/${b.id}/stornieren`;
  const off = get("SELECT 1 AS x FROM client_meta WHERE client_id = ? AND key = 'retter' AND value = '0'", b.client_id);
  return html`${off ? '' : postButton(ctx, action, 'Absagen, Ersatz suchen', { cls: 'btn small', confirm: 'Termin absagen und den Lücken-Retter Ersatz suchen lassen?', fields: { back, retten: '1' } })}
    ${postButton(ctx, action, off ? 'Stornieren' : 'Nur absagen', { cls: 'btn small danger', confirm: 'Termin wirklich absagen? Es wird kein Ersatz gesucht.', fields: { back } })}`;
}

export function retterSection(ctx, c) {
  const o = retterOverview(c);
  const net = networkStats(c.id);
  const joined = get("SELECT value FROM client_meta WHERE client_id = ? AND key = 'netz'", c.id)?.value === '1';
  const factor = o.factor !== null && o.month.cents ? o.factor : null;
  return html`<section class="card" id="retter"><h2>Lücken-Retter & Netzwerk ${o.cfg.on ? html`<span class="badge s-aktiv">an</span>` : html`<span class="badge s-pausiert">aus</span>`}</h2>
    <p class="muted small">Sagt jemand ab, schreibt das System von selbst die Warteliste an und bietet den Platz danach als Blitz-Termin an. Gezählt wird nur, was wirklich gebucht wurde.</p>
    <div class="kpis">
      <div class="kpi"><span>Gerettet diesen Monat</span><strong>${money(o.month.cents)}</strong><small>${termine(o.month.count)}${factor ? ` · Abo ${factor.toFixed(1).replace('.', ',')}-fach eingespielt` : ''}</small></div>
      <div class="kpi"><span>Gerettet insgesamt</span><strong>${money(o.total.cents)}</strong><small>${termine(o.total.count)}${o.total.unpriced ? `, davon ${o.total.unpriced} ohne Preis` : ''}</small></div>
      <div class="kpi"><span>Warteliste</span><strong>${o.waiting.length}</strong><small>warten auf einen Platz</small></div>
      <div class="kpi"><span>Aus dem Netzwerk</span><strong>${net.count}</strong><small>${money(net.cents)} über „Heute frei“ und Kombi-Termine</small></div>
    </div>
    ${o.gaps.length ? html`<h3>Laufende Suchen</h3><table class="table compact"><tbody>${o.gaps.map((g) => html`<tr>
      <td>${formatDateDE(g.date, { weekday: true })}<br><strong>${g.start}–${g.end}</strong></td>
      <td>${g.service_name || 'Freies Zeitfenster'}<br><small class="muted">${g.public ? 'öffentlich als Blitz-Termin' : 'Warteliste wird gefragt'}${g.offers.length ? ` · ${g.offers.length} angeschrieben` : ''}</small></td>
      <td class="right">${postButton(ctx, `/admin/kunden/${c.id}/retter/stopp`, 'Suche beenden', { cls: 'btn small', fields: { gap: g.id } })}</td></tr>`)}</tbody></table>` : ''}
    <form method="post" action="/admin/kunden/${c.id}/retter" class="form box">${csrfField(ctx)}
      <div class="row">
        ${select('Lücken-Retter und Warteliste', 'retter', { 1: 'An', '': 'Aus' }, o.cfg.on ? '1' : '')}
        ${input('Nachlass bei Blitz-Terminen (%)', 'blitz_prozent', o.cfg.percent, { type: 'number', attrs: 'min="0" max="50"', help: '0 = normaler Preis. Wer von der Warteliste zusagt, zahlt immer den normalen Preis.' })}
        ${input('Oder ein kleines Extra', 'blitz_extra', o.cfg.extra, { placeholder: 'z. B. kostenlose Kopfmassage', attrs: 'maxlength="80"' })}
      </div>
      <div class="row">
        ${input('Bis wie viele Minuten vorher?', 'blitz_vorlauf', o.cfg.lead, { type: 'number', attrs: 'min="10" max="1440" step="5"', help: 'So lange vorher muss der Betrieb Bescheid wissen.' })}
        ${select('Leere Zeiten morgens automatisch anbieten', 'blitz_auto', { '': 'Nein', 1: 'Ja, jeden Tag ab 7 Uhr' }, o.cfg.auto ? '1' : '')}
        ${select('Auf „Heute frei“ zeigen (Stadt-Netzwerk)', 'netz', { '': 'Nein', 1: 'Ja, der Betrieb ist einverstanden' }, joined ? '1' : '', { help: heuteEnabled() ? 'Freie Zeiten erscheinen auf der Stadtseite. Ohne Provision.' : 'Die Stadtseite ist noch aus (Einstellungen → Stadt-Netzwerk).' })}
      </div>
      <button class="btn primary">Speichern</button></form></section>`;
}

function save(ctx) {
  const c = load(ctx);
  if (!c) return redirectMsg(ctx.res, '/admin/kunden', 'Kunde nicht gefunden', 'err');
  saveRetterConfig(c, ctx.body);
  setClientMeta(c.id, { netz: ctx.body.netz === '1' ? '1' : null });
  redirectMsg(ctx.res, `/admin/kunden/${c.id}#retter`, 'Lücken-Retter gespeichert');
}

function stop(ctx) {
  const c = load(ctx);
  if (!c) return redirectMsg(ctx.res, '/admin/kunden', 'Kunde nicht gefunden', 'err');
  const ok = stopGap(c, ctx.body.gap);
  redirectMsg(ctx.res, `/admin/kunden/${c.id}#retter`, ok ? 'Suche beendet' : 'Diese Suche läuft nicht mehr', ok ? 'ok' : 'err');
}

/** Zahlen aller Kunden fuer Uebersicht und Live-Ansicht. */
export function rescueTotals() {
  const month = nowInTz(getSettings().default_timezone).date.slice(0, 7);
  return { month: retterStats(null, month), total: retterStats(), net: networkStats(null, month) };
}
