// Kunden-App, Bereich "Lücken füllen": gerettete Termine in Euro, laufende Suchen, Warteliste, leere Zeiten anbieten.
import { formatDateDE } from '../lib/dates.js';
import { html, money, raw } from '../lib/html.js';
import { str } from '../lib/http.js';
import { t } from '../lib/i18n.js';
import { BookingError } from '../services/bookings.js';
import { clientMeta, setClientMeta } from '../services/catalog.js';
import { heuteEnabled, networkStats } from '../services/network.js';
import { leaveWaitlist, offerIdle, rangeLabel, retterConfig, retterOverview, retterStats, saveRetterConfig, stopGap, waitingFor } from '../services/retter.js';
import { getSettings } from '../settings.js';

const termine = (n) => `${n} ${n === 1 ? 'Termin' : 'Termine'}`;
const span = (m) => (m < 60 ? t`${m} Min.` : m % 60 ? t`${Math.floor(m / 60)} Std. ${m % 60} Min.` : t`${m / 60} Std.`);

/** kit: { secure, shell, csrf, back } aus der Kunden-App. */
export function registerClientAppRetter(r, kit) {
  const { secure, shell, csrf, back } = kit;
  const PATH = '/app/luecken';

  r.get(PATH, secure((ctx, client) => {
    const o = retterOverview(client);
    const meta = clientMeta(client.id);
    const net = networkStats(client.id);
    const check = (name, on, text) => html`<label class="ap-check"><input type="checkbox" name="${name}" value="1" ${on ? raw('checked') : ''}> ${text}</label>`;
    shell(ctx, 'Lücken füllen', html`<h1>Lücken füllen</h1>
    <section class="ap-gold"><div><span>Diesen Monat gerettet</span><strong>${money(o.month.cents)}</strong><p>${o.month.count
      ? html`${termine(o.month.count)}, die sonst leer geblieben wären.${o.factor >= 1 ? html` <b>Damit ist Ihr Monatsbeitrag ${o.factor.toFixed(1).replace('.', ',')}-mal eingespielt.</b>` : ''}`
      : 'Sagt jemand ab, sucht das System von selbst Ersatz. Hier sehen Sie dann, was es gebracht hat.'}</p></div>
      ${o.total.count > o.month.count ? html`<div><span>Insgesamt</span><strong>${money(o.total.cents)}</strong><p>${termine(o.total.count)}</p></div>` : ''}</section>
    ${!o.cfg.on ? html`<p class="pt-flash ap-err">Der Lücken-Retter ist ausgeschaltet. Unten können Sie ihn einschalten.</p>` : ''}

    ${o.gaps.length ? html`<section class="ap-card"><h2>Suche läuft</h2>${o.gaps.map((g) => html`<div class="ap-gap"><div><strong>${formatDateDE(g.date, { weekday: true })}, ${g.start}–${g.end}</strong>
        <p class="muted small">${g.service_name || 'Freies Zeitfenster'} · ${g.public ? 'jetzt öffentlich buchbar' : 'die Warteliste wird gerade gefragt'}</p></div>
        <form method="post" action="${PATH}/stopp">${csrf(ctx)}<input type="hidden" name="gap" value="${g.id}"><button class="sbtn small ghost">Suche beenden</button></form>
        ${g.offers.length ? html`<ul>${g.offers.map((x) => html`<li>${x.name} <span class="muted small">${x.start} Uhr · ${x.status !== 'offen' ? 'nicht mehr offen' : x.mailed ? 'per E-Mail gefragt' : 'noch nicht gefragt'}</span>
          ${x.whatsapp ? html`<a class="sbtn small" href="${x.whatsapp}" target="_blank" rel="noopener">WhatsApp</a>` : ''}</li>`)}</ul>` : ''}</div>`)}
      ${o.mail ? '' : html`<p class="muted small">Automatische E-Mails sind noch nicht eingerichtet. Tippen Sie auf „WhatsApp“: Die Nachricht samt Link ist fertig geschrieben, Sie müssen nur senden.</p>`}</section>` : ''}

    ${o.cfg.on ? html`<section class="ap-card"><h2>Heute noch leer</h2>
      ${o.windows.length ? html`<p class="muted">Mit einem Tipp bieten Sie die Zeit sofort an: der Warteliste und auf Ihrer Buchungsseite${meta.netz === '1' && heuteEnabled() ? ' sowie auf „Heute frei“' : ''}.</p>
        <div class="ap-leer">${o.windows.map((w) => html`<form method="post" action="${PATH}/anbieten">${csrf(ctx)}<input type="hidden" name="date" value="${o.today}"><input type="hidden" name="start" value="${w.start}"><input type="hidden" name="end" value="${w.end}">
          <button><strong>${w.start}–${w.end}</strong><span>${span(w.minutes)} frei</span><b>Anbieten</b></button></form>`)}</div>`
        : html`<p class="muted">Für heute gibt es keine freien Zeiten mehr, die man anbieten könnte.</p>`}</section>` : ''}

    <section class="ap-card"><h2>Warteliste${o.waiting.length ? ` (${o.waiting.length})` : ''}</h2>
      ${o.waiting.length ? html`<table class="pt-table"><tbody>${o.waiting.map((w) => html`<tr><td><strong>${w.name}</strong><br><small class="muted">${w.service_name}</small></td><td>${rangeLabel(w)}</td>
        <td>${w.phone ? html`<a href="tel:${w.phone}">${w.phone}</a>` : ''}</td>
        <td><form method="post" action="${PATH}/austragen" onsubmit="return confirm('Von der Warteliste entfernen?')">${csrf(ctx)}<input type="hidden" name="id" value="${w.id}"><button class="sbtn small ghost">Entfernen</button></form></td></tr>`)}</tbody></table>`
        : html`<p class="muted">Noch niemand. Auf Ihrer Buchungsseite kann man sich eintragen, wenn keine passende Zeit frei ist.</p>`}</section>

    ${o.recent.length ? html`<section class="ap-card"><h2>Gerettete Termine</h2><table class="pt-table"><tbody>${o.recent.map((b) => html`<tr><td>${formatDateDE(b.date, { weekday: true })}, ${b.start}</td><td>${b.service_name}</td><td>${b.source === 'blitz' ? 'Blitz-Termin' : 'Warteliste'}</td><td>${b.price_cents === null ? 'ohne Preis' : money(b.price_cents)}</td></tr>`)}</tbody></table></section>` : ''}

    <section class="ap-card"><h2>Einstellungen</h2><form method="post" action="${PATH}" class="sform">${csrf(ctx)}
      ${check('retter', o.cfg.on, 'Bei Absagen automatisch Ersatz suchen und eine Warteliste führen')}
      ${check('blitz_auto', o.cfg.auto, 'Leere Zeiten jeden Morgen von selbst anbieten')}
      ${check('netz', meta.netz === '1', html`Freie Zeiten auch auf „Heute frei“ zeigen, der gemeinsamen Seite der Betriebe von ${getSettings().agency_name}`)}
      <div class="ap-grid sform"><label>Nachlass auf kurzfristige Termine (%)<input type="number" name="blitz_prozent" min="0" max="50" value="${o.cfg.percent}"></label>
      <label>oder ein kleines Extra<input name="blitz_extra" maxlength="80" value="${o.cfg.extra}" placeholder="z. B. kostenlose Kopfmassage"></label>
      <label>Wie kurzfristig? (Minuten vorher)<input type="number" name="blitz_vorlauf" min="10" max="1440" step="5" value="${o.cfg.lead}"></label></div>
      <p class="muted small">Der Nachlass gilt nur für öffentlich angebotene Blitz-Termine. Wer von der Warteliste zusagt, zahlt den normalen Preis.${net.count ? ` Über „Heute frei“ kamen bisher ${termine(net.count)}.` : ''}</p>
      <button class="sbtn">Speichern</button></form></section>`, { active: PATH });
  }));

  r.post(PATH, secure((ctx, client) => {
    saveRetterConfig(client, ctx.body);
    setClientMeta(client.id, { netz: ctx.body.netz === '1' ? '1' : null });
    back(ctx, PATH, 'Gespeichert');
  }));

  r.post(`${PATH}/anbieten`, secure((ctx, client) => {
    try {
      offerIdle(client, { date: str(ctx.body.date, 10), start: str(ctx.body.start, 5), end: str(ctx.body.end, 5) });
      back(ctx, PATH, 'Angeboten! Sobald jemand zusagt, steht der Termin in Ihrem Kalender.');
    } catch (err) {
      if (!(err instanceof BookingError)) throw err;
      back(ctx, PATH, err.message, 'err');
    }
  }));

  r.post(`${PATH}/stopp`, secure((ctx, client) => {
    const ok = stopGap(client, ctx.body.gap);
    back(ctx, PATH, ok ? 'Suche beendet' : 'Diese Suche läuft nicht mehr', ok ? 'ok' : 'err');
  }));

  r.post(`${PATH}/austragen`, secure((ctx, client) => {
    const entry = waitingFor(client.id).find((w) => w.id === Number(ctx.body.id));
    if (entry) leaveWaitlist(entry);
    back(ctx, PATH, entry ? 'Von der Warteliste entfernt' : 'Eintrag nicht gefunden', entry ? 'ok' : 'err');
  }));
}

/** Kachel fuer die Startseite der App. */
export function retterTile(client, month) {
  const m = retterStats(client.id, month);
  if (!retterConfig(client).on && !m.count) return '';
  return html`<div class="gold"><span>Gerettete Lücken (Monat)</span><strong>${money(m.cents)}</strong><small><a href="/app/luecken">${m.count ? termine(m.count) : 'So funktioniert’s'}</a></small></div>`;
}
