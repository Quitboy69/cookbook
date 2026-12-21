// Uebersicht: oben die Stadt mit der Lage von heute, dann der naechste Schritt, Zahlen und Listen.
import { baseIsLive, config } from '../config.js';
import { REAL_CLIENTS, all, get } from '../db.js';
import { addDays, diffDays, formatDateDE, longDay, monthName, today } from '../lib/dates.js';
import { html, money } from '../lib/html.js';
import { count, t } from '../lib/i18n.js';
import { sendHtml } from '../lib/http.js';
import { aiEnabled, aiName } from '../services/ai.js';
import { financeSummary } from '../services/billing.js';
import { queuedCount } from '../services/leads.js';
import { nextMoves } from '../services/next-move.js';
import { mailConfigured } from '../services/notify.js';
import { upcomingPosts } from '../services/social.js';
import { dueTasks } from '../services/tasks.js';
import { getSettings } from '../settings.js';
import { progress } from '../views/charts.js';
import { empty, page, statusBadge } from '../views/layout.js';
import { MAP_SOURCE, jsonScript, liveState } from './admin-live.js';
import { rescueTotals } from './admin-retter.js';

export function registerHome(r) {
  r.get('/admin', home);
}

const euro = (cents) => money(cents).replace(/,\d\d/, '');
const greeting = (time) => (time < '04:00' ? 'Guten Abend' : time < '11:00' ? 'Guten Morgen' : time < '18:00' ? 'Guten Tag' : 'Guten Abend');

/** Die Lage in ein, zwei Saetzen. Die Zahlen laufen live mit (id = z-…). */
function summary({ numbers: n, shops }, month) {
  if (!shops.length) return 'Betriebe in der Umgebung finden, live vorführen und online bringen. Jeder neue Kunde leuchtet hier in der Stadt auf.';
  const today = n.today === 1 ? html`Heute: <b id="z-today">1</b> Termin` : html`Heute: <b id="z-today">${n.today}</b> Termine`;
  const online = n.running === 1 ? html`<b id="z-running">1</b> Betrieb ist online` : html`<b id="z-running">${n.running}</b> Betriebe sind online`;
  const second = n.rescued
    ? html` Der Lücken-Retter hat im ${month} <b class="geld geheim" id="z-rescued">${euro(n.rescued)}</b> zurückgeholt.`
    : n.waiting ? html` Auf Wartelisten: <b id="z-waiting">${n.waiting}</b>.` : '';
  return html`${today}, ${online}.${second}`;
}

function home(ctx) {
  const s = getSettings();
  const day = today(s.default_timezone);
  const state = liveState();
  const month = monthName(day);
  const fin = financeSummary();
  const rescue = rescueTotals();
  const [move, ...then] = nextMoves();
  const week = addDays(day, 7);
  const upcoming = all(
    `SELECT b.*, c.name AS client_name FROM bookings b JOIN clients c ON c.id = b.client_id
     WHERE b.status = 'bestaetigt' AND (b.date > ? OR (b.date = ? AND b.end > ?)) AND b.date <= ? AND c.id IN ${REAL_CLIENTS} ORDER BY b.date, b.start LIMIT 7`,
    day, day, state.time, week,
  );
  const upcomingCount = get(`SELECT COUNT(*) n FROM bookings WHERE status = 'bestaetigt' AND date BETWEEN ? AND ? AND client_id IN ${REAL_CLIENTS}`, day, week).n;
  const leadsOpen = get("SELECT COUNT(*) n FROM leads WHERE status IN ('neu','analysiert')").n;
  const hotLeads = all("SELECT * FROM leads WHERE status IN ('analysiert','neu') AND (has_booking IS NULL OR has_booking = 0) ORDER BY lead_score DESC, id DESC LIMIT 6");
  const queue = queuedCount();
  const openInv = get('SELECT COUNT(*) AS n, COALESCE(SUM(amount_cents),0) AS s FROM payments WHERE open = 1');
  const goal = Math.max(1, Number(s.goal_clients) || 3);
  const paying = fin.byStatus.aktiv + fin.byStatus.ueberfaellig;
  const todo = todoList(day, fin);
  const isEmpty = !fin.total && !get('SELECT id FROM leads LIMIT 1');

  const hero = html`<section class="held"><canvas id="stadt" aria-hidden="true"></canvas>
    <div class="held-text"><p class="held-datum">${longDay(day)}</p><h1>${greeting(state.time)}</h1><p>${summary(state, month)}</p>
      <div class="held-knoepfe"><a class="btn primary" href="/admin/show">Vorführung starten</a><a class="btn" href="/admin/live">Stadtpuls</a><a class="btn" href="/admin/tour">Tour planen</a></div></div>
    ${MAP_SOURCE}</section>`;

  const body = html`
  <div class="gleich">
    <section class="card zug"><p>Nächster Schritt</p><h2 class="geheim">${move.title}</h2><p class="geheim">${move.why}</p>
      <div class="actions">${move.extra ? html`<a class="btn" href="${move.extra.url}">${move.extra.label}</a>` : ''}<a class="btn primary" href="${move.go.url}">${move.go.label}</a></div>
      ${then.length ? html`<ul>${then.map((m) => html`<li><a class="geheim" href="${m.go.url}">${m.title}</a><small class="geheim">${m.why}</small></li>`)}</ul>` : ''}</section>
    <section class="card"><h2>Letzte Ereignisse</h2><div id="feed" aria-live="polite"></div></section>
  </div>
  ${isEmpty ? startGuide() : ''}
  <section class="kpis">
    <a class="kpi" href="/admin/finanzen"><span>Umsatz im Monat</span><strong class="geheim">${money(fin.mrr)}</strong>${progress(paying, goal)}<small>${paying >= goal ? t`Ziel erreicht: ${paying} von ${goal} Kunden` : t`${paying} von ${goal} Kunden bis zum Ziel`}</small></a>
    <a class="kpi" href="/admin/buchungen"><span>Gerettet im ${month}</span><strong class="geheim">${euro(rescue.month.cents)}</strong><small>${rescue.total.count > rescue.month.count ? t`insgesamt ${euro(rescue.total.cents)}` : count(rescue.month.count, 'Termin', 'Termine')}</small></a>
    <a class="kpi" href="/admin/kalender"><span>Termine in 7 Tagen</span><strong>${upcomingCount}</strong><small>${rescue.net.count ? t`davon ${rescue.net.count} aus dem Netzwerk` : 'bei allen Kunden'}</small></a>
    <a class="kpi" href="/admin/leads"><span>Offene Leads</span><strong>${leadsOpen}</strong><small>${queue ? t`${queue} werden gerade geprüft` : 'bereit für einen Besuch'}</small></a>
    ${openInv.n ? html`<a class="kpi warn" href="/admin/finanzen"><span>Offene Rechnungen</span><strong class="geheim">${money(openInv.s)}</strong><small>${count(openInv.n, 'Rechnung', 'Rechnungen')}</small></a>` : ''}
  </section>

  <div class="grid2">
    <div><section class="card"><h2>Offene Aufgaben</h2>
      ${todo.length ? html`<ul class="list">${todo}</ul>` : empty(html`Nichts offen. <a href="/admin/aufgaben?bereich=vertrieb">Zum 30-Tage-Plan →</a>`)}</section>
    <section class="card"><h2>Beste Chancen</h2>
      ${hotLeads.length
        ? html`<table class="table compact"><tbody>${hotLeads.map((l) => html`<tr><td><a class="geheim" href="/admin/leads/${l.id}">${l.name}</a><br><small class="muted">${[l.city, l.website ? '' : t('keine Website'), l.has_booking === 0 ? t('keine Online-Buchung') : ''].filter(Boolean).join(', ')}</small></td><td class="right"><span class="score good">${l.lead_score ?? '–'}</span></td></tr>`)}</tbody></table>`
        : empty(html`Noch keine Leads. <a href="/admin/leads/suche">Jetzt suchen →</a>`)}</section></div>
    <div><section class="card"><h2>Nächste Termine</h2>
      ${upcoming.length
        ? html`<table class="table compact"><tbody>${upcoming.map((b) => html`<tr><td>${b.date === day ? 'Heute' : formatDateDE(b.date, { weekday: true })} ${b.start}</td><td><span class="geheim">${b.client_name}</span><br><small class="muted">${b.service_name}</small></td></tr>`)}</tbody></table>`
        : empty('Keine Termine in den nächsten 7 Tagen.')}</section>
    <section class="card"><h2>Systemstatus</h2><ul class="list">
      <li>Kunden-Bots: ${baseIsLive() ? html`<span class="badge s-aktiv">online</span> ${config.baseUrl.replace(/^https?:\/\//, '')}` : html`<span class="badge s-ueberfaellig">nur auf diesem Computer</span> <a href="/admin/online">Online gehen →</a>`}</li>
      <li>E-Mails: ${mailConfigured() ? html`<span class="badge s-aktiv">werden verschickt</span>` : html`<span class="badge">nur im Protokoll</span> <a href="/admin/einstellungen#verbindungen">Einrichten →</a>`}</li>
      <li>KI: ${aiEnabled() ? html`<span class="badge s-aktiv">an</span> ${aiName()}` : html`<span class="badge">aus, Vorlagen werden genutzt</span>`}</li></ul></section></div>
  </div>
  ${jsonScript('puls-daten', state)}<script type="module" src="/assets/puls.js"></script>`;
  sendHtml(ctx.res, page(ctx, { title: 'Übersicht', active: 'dashboard', hero, body, head: html`<link rel="stylesheet" href="/assets/puls.css">` }));
}

function todoList(day, fin) {
  const trialsEnding = all(`SELECT * FROM clients WHERE status = 'test' AND paid_until <= ? AND id IN ${REAL_CLIENTS} ORDER BY paid_until`, addDays(day, 3));
  const followUps = all("SELECT * FROM leads WHERE next_action_at IS NOT NULL AND next_action_at <> '' AND next_action_at <= ? AND status NOT IN ('gewonnen','verloren','ungeeignet') ORDER BY next_action_at LIMIT 12", day);
  const urgent = get(`SELECT COUNT(*) AS n FROM inquiries WHERE urgent = 1 AND status != 'erledigt' AND client_id IN ${REAL_CLIENTS}`).n;
  const fresh = get(`SELECT COUNT(*) AS n FROM inquiries WHERE urgent = 0 AND status = 'neu' AND client_id IN ${REAL_CLIENTS}`).n;
  const expiring = all('SELECT a.*, c.name AS client_name FROM it_assets a LEFT JOIN clients c ON c.id = a.client_id WHERE a.expires_on IS NOT NULL AND a.expires_on <= ? ORDER BY a.expires_on LIMIT 5', addDays(day, 30));
  const name = (n) => html`<span class="geheim">${n}</span>`;
  return [
    ...fin.overdue.map((c) => html`<li><a href="/admin/kunden/${c.id}#abo">${name(c.name)}</a>: Zahlung offen seit ${formatDateDE(c.paid_until)} ${statusBadge('ueberfaellig')}</li>`),
    ...(urgent ? [html`<li><a href="/admin/anfragen?status=neu">${count(urgent, 'dringende Anfrage', 'dringende Anfragen')}</a></li>`] : []),
    ...(fresh ? [html`<li><a href="/admin/anfragen?status=neu">${count(fresh, 'neue Anfrage', 'neue Anfragen')}</a></li>`] : []),
    ...trialsEnding.map((c) => html`<li><a href="/admin/kunden/${c.id}#abo">${name(c.name)}</a>: ${diffDays(c.paid_until, day) < 0 ? 'Probezeit abgelaufen, bitte nachfassen' : t`Probezeit endet am ${formatDateDE(c.paid_until)}, bitte nachfassen`}</li>`),
    ...followUps.map((l) => html`<li><a href="/admin/leads/${l.id}">${name(l.name)}</a>: melden (Wiedervorlage ${formatDateDE(l.next_action_at)})</li>`),
    ...dueTasks(day).map((x) => html`<li><a href="/admin/aufgaben${x.client_id ? `?kunde=${x.client_id}` : ''}">${x.title}</a>${x.client_name ? html`, ${name(x.client_name)}` : ''} <small class="muted">fällig ${formatDateDE(x.due_date)}</small></li>`),
    ...expiring.map((a) => html`<li><a href="/admin/aufgaben#inventar">${a.name}</a>${a.client_name ? html` (${name(a.client_name)})` : ''} läuft am ${formatDateDE(a.expires_on)} ab</li>`),
    ...upcomingPosts(day, 3).map((p) => html`<li><a href="/admin/social?kunde=${p.client_id}&monat=${p.planned_date.slice(0, 7)}">${name(p.client_name)}</a>: ${p.title} <small class="muted">${formatDateDE(p.planned_date)}</small></li>`),
  ].slice(0, 14);
}

function startGuide() {
  return html`<section class="card highlight"><h2>In sechs Schritten zum ersten Kunden</h2><ol class="steps">
    <li><a href="/admin/einstellungen">Einstellungen</a> öffnen: Name, Kontakt und Bankdaten eintragen.</li>
    <li><a href="/admin/leads/suche">Leads suchen</a>, zum Beispiel alle Friseure in der eigenen Stadt. Die Betriebe kommen kostenlos aus OpenStreetMap.</li>
    <li>„Alle Websites prüfen“ wählen: Das Cockpit findet heraus, wer noch <strong>keine</strong> Online-Buchung hat.</li>
    <li>Eine <a href="/admin/tour">Besuchstour</a> planen und die Betriebe besuchen.</li>
    <li>Vor Ort die <a href="/admin/show">Vorführung</a> starten: Die Inhaberin oder der Inhaber bucht am eigenen Handy und sieht das Ergebnis sofort.</li>
    <li>Den Auftrag direkt am Bildschirm unterschreiben lassen. Danach ist der Betrieb online.</li></ol></section>`;
}
