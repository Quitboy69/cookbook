// Admin: Social-Media-Paket – Redaktionsplan, Kennzahlen-Dashboard, Strategie, Konkurrenz.
import { REAL_CLIENTS, all, get, insertRow, run, updateRow } from '../db.js';
import { addMonths, formatDateDE, isDateString, isTimeString, today } from '../lib/dates.js';
import { html, raw } from '../lib/html.js';
import { int, redirectMsg, sendHtml, str } from '../lib/http.js';
import { t as say } from '../lib/i18n.js';
import { aiEnabled } from '../services/ai.js';
import { clientMeta, setClientMeta, socialQuota } from '../services/catalog.js';
import {
  FORMATS,
  HEAT_HOURS,
  PLATFORMS,
  POST_STATUS,
  formatPerformance,
  generateIdeas,
  monthUsage,
  postingHeatmap,
  postsForMonth,
  topPosts,
  upcomingPosts,
  upsertSocialStats,
} from '../services/social.js';
import { WEEKDAY_LABELS, WEEKDAY_ORDER } from '../lib/dates.js';
import { barChart, donut, heatmap, lineChart, progress } from '../views/charts.js';
import { csrfField, empty, input, page, postButton, select, textarea } from '../views/layout.js';

export function registerSocial(r) {
  r.get('/admin/social', socialPage);
  r.post('/admin/social/:cid/beitrag', postCreate);
  r.post('/admin/social/beitrag/:id', postUpdate);
  r.post('/admin/social/beitrag/:id/loeschen', postDelete);
  r.post('/admin/social/:cid/ideen', ideas);
  r.post('/admin/social/:cid/statistik', statsSave);
  r.post('/admin/social/:cid/konkurrenz', competitorAdd);
  r.post('/admin/social/konkurrenz/:id/loeschen', competitorDelete);
  r.post('/admin/social/:cid/strategie', strategySave);
}

const STRATEGY_FIELDS = [
  ['social_goal', 'Ziel', 'z. B. 20 neue Buchungen pro Monat über Instagram'],
  ['social_personas', 'Zielgruppen (Personas)', 'Lisa, 28, berufstätig, bucht abends am Handy …'],
  ['social_pillars', 'Content-Säulen', 'Vorher/Nachher * Team * Tipps * Angebote'],
  ['social_keywords', 'Keywords & Hashtags (SEO)', '#friseurgraz #balayage …'],
  ['social_channels', 'Kanäle & Rhythmus', 'Instagram 3×/Woche, TikTok 2×, Google-Profil 1×'],
  ['social_tone', 'Tonalität', 'locker, per Du, mit Emojis'],
];

const pct = (v) => (v === null || v === undefined ? '' : `${v > 0 ? '+' : ''}${String(v).replace('.', ',')} %`);
const nf = (n) => (n === null || n === undefined ? '–' : Number(n).toLocaleString('de-DE'));
const monthLabel = (m) => `${m.slice(5)}/${m.slice(2, 4)}`;

function socialPage(ctx) {
  const t = today();
  const month = /^\d{4}-\d{2}$/.test(ctx.query.get('monat') || '') ? ctx.query.get('monat') : t.slice(0, 7);
  const clients = all(
    `SELECT c.*, (SELECT COALESCE(SUM(quota),0) FROM client_items i WHERE i.client_id = c.id AND i.area = 'social') AS quota
     FROM clients c WHERE c.id IN ${REAL_CLIENTS} ORDER BY quota DESC, c.name COLLATE NOCASE`,
  );
  const clientId = int(ctx.query.get('kunde'), 0) || null;
  const client = clientId ? clients.find((c) => c.id === clientId) : null;
  const nav = html`<form class="filters" method="get">${select('Kunde', 'kunde', [['', 'Übersicht aller Kunden'], ...clients.map((c) => [c.id, `${c.name}${c.quota ? ` (${c.quota} Beiträge/Monat)` : ''}`])], clientId || '')}
    ${input('Monat', 'monat', month, { type: 'month' })}<button class="btn">Anzeigen</button></form>`;
  if (!client) return overview(ctx, { clients, month, nav, t });
  return clientDashboard(ctx, { client, month, nav, t });
}

function overview(ctx, { clients, month, nav, t }) {
  const withPkg = clients.filter((c) => c.quota > 0);
  const upcoming = upcomingPosts(t, 14);
  const body = html`${nav}
  <p class="muted">Social-Media-Pakete (Basic 299 € · Standard 599 € · Premium 999 € pro Monat) bucht ein Kunde unter <em>Kunden → Pakete</em> oder über ein Angebot. Hier planst und misst du den Content.</p>
  <section class="card"><h2>Kunden mit Social-Media-Paket · ${monthLabel(month)}</h2>
    ${withPkg.length
      ? html`<table class="table compact"><thead><tr><th>Kunde</th><th>Kontingent</th><th>Geplant</th><th>Veröffentlicht</th><th></th></tr></thead><tbody>
        ${withPkg.map((c) => {
          const u = monthUsage(c.id, month);
          return html`<tr><td><a href="/admin/social?kunde=${c.id}&monat=${month}">${c.name}</a></td><td>${c.quota}/Monat</td><td>${u.planned || 0} ${progress(u.planned, c.quota)}</td><td>${u.published || 0}</td>
            <td><a class="btn small" href="/admin/social?kunde=${c.id}&monat=${month}">Öffnen</a></td></tr>`;
        })}</tbody></table>`
      : empty('Noch kein Kunde mit Social-Media-Paket. Wähle oben trotzdem einen Kunden, um zu planen.')}
  </section>
  <section class="card"><h2>Nächste 14 Tage</h2>
    ${upcoming.length
      ? html`<table class="table compact"><tbody>${upcoming.map((p) => html`<tr><td>${formatDateDE(p.planned_date, { weekday: true })} ${p.planned_time || ''}</td><td><a href="/admin/social?kunde=${p.client_id}&monat=${p.planned_date.slice(0, 7)}">${p.client_name}</a></td><td>${PLATFORMS[p.platform]} · ${FORMATS[p.format]}</td><td>${p.title}</td><td><span class="badge ps-${p.status}">${POST_STATUS[p.status]}</span></td></tr>`)}</tbody></table>`
      : empty('Nichts geplant.')}
  </section>`;
  sendHtml(ctx.res, page(ctx, { title: 'Social Media', active: 'social', body }));
}

function clientDashboard(ctx, { client, month, nav, t }) {
  const meta = clientMeta(client.id);
  const quota = socialQuota(client.id);
  const usage = monthUsage(client.id, month);
  const posts = postsForMonth(client.id, month);
  const allStats = all('SELECT * FROM social_stats WHERE client_id = ? ORDER BY month', client.id);
  const months = [...new Set(allStats.map((s) => s.month))].slice(-12);
  const lastM = months[months.length - 1];
  const prevM = months[months.length - 2];
  const sumFor = (m, key) => allStats.filter((s) => s.month === m).reduce((n, s) => n + (s[key] || 0), 0);
  const known = (m, key) => (m && allStats.some((s) => s.month === m && s[key] !== null && s[key] !== undefined) ? sumFor(m, key) : null);
  const delta = (key) => (prevM && sumFor(prevM, key) ? Math.round(((sumFor(lastM, key) - sumFor(prevM, key)) / sumFor(prevM, key)) * 1000) / 10 : null);
  const latest = allStats.filter((s) => s.month === lastM);
  const prevByPlatform = Object.fromEntries(allStats.filter((s) => s.month === prevM).map((s) => [s.platform, s]));
  const engagementRate = lastM && sumFor(lastM, 'reach') ? Math.round((sumFor(lastM, 'engagement') / sumFor(lastM, 'reach')) * 1000) / 10 : null;
  const fmt = formatPerformance(client.id);
  const tops = topPosts(client.id);
  const heat = postingHeatmap(client.id);
  const comps = all('SELECT * FROM social_competitors WHERE client_id = ? ORDER BY followers DESC', client.id);
  const ownFollowers = latest.reduce((n, s) => n + (s.followers || 0), 0);
  const back = `/admin/social?kunde=${client.id}&monat=${month}`;
  const cid = client.id;
  const prevMonth = addMonths(`${month}-01`, -1).slice(0, 7);
  const nextMonth = addMonths(`${month}-01`, 1).slice(0, 7);

  const body = html`${nav}
  <section class="kpis">
    <div class="kpi"><span>Follower gesamt</span><strong>${nf(known(lastM, 'followers'))}</strong><small>${pct(delta('followers'))} zum Vormonat</small></div>
    <div class="kpi"><span>Reichweite</span><strong>${nf(known(lastM, 'reach'))}</strong><small>${pct(delta('reach'))}</small></div>
    <div class="kpi"><span>Impressionen</span><strong>${nf(known(lastM, 'impressions'))}</strong><small>${pct(delta('impressions'))}</small></div>
    <div class="kpi"><span>Engagement-Rate</span><strong>${engagementRate === null ? '–' : `${String(engagementRate).replace('.', ',')} %`}</strong><small>Interaktionen / Reichweite${lastM ? ` · ${monthLabel(lastM)}` : ''}</small></div>
  </section>
  <section class="card"><h2>${monthLabel(month)}: ${quota ? `${usage.planned || 0} von ${quota} Beiträgen (Kontingent) geplant` : `${usage.planned || 0} ${usage.planned === 1 ? 'Beitrag' : 'Beiträge'} geplant`} · ${usage.published || 0} veröffentlicht</h2>
    ${quota ? progress(usage.planned, quota, { warn: true }) : html`<p class="muted small">Kein Social-Media-Paket gebucht – unter <a href="/admin/kunden/${cid}#pakete">Pakete</a> hinzufügen.</p>`}
  </section>
  ${latest.length
    ? html`<section class="platforms">${latest.map((s) => {
        const p = prevByPlatform[s.platform];
        const d = p?.followers ? Math.round(((s.followers - p.followers) / p.followers) * 1000) / 10 : null;
        return html`<div class="pcard-s pf-${s.platform}"><span>${PLATFORMS[s.platform]}</span><strong>${nf(s.followers)}</strong><small>Follower ${pct(d)}</small><small>Reichweite ${nf(s.reach)}</small></div>`;
      })}</section>`
    : ''}
  <div class="grid2">
    <section class="card">${months.length >= 1
      ? lineChart(months.map((m) => ({ label: monthLabel(m), value: sumFor(m, 'followers') })), { isMoney: false, title: 'Follower-Wachstum (alle Plattformen)' })
      : empty('Noch keine Kennzahlen. Trage unten die Zahlen aus Instagram/TikTok-Insights ein (oder per Webhook „daten“).')}</section>
    <section class="card">${months.length
      ? barChart(months.map((m) => ({ label: monthLabel(m), values: [sumFor(m, 'reach'), sumFor(m, 'engagement')] })), ['Reichweite', 'Interaktionen'], { isMoney: false, title: 'Reichweite & Interaktionen' })
      : empty('–')}</section>
  </div>
  <div class="grid2">
    <section class="card">${latest.length
      ? donut(
          [
            { label: 'Positiv', value: sumFor(lastM, 'sentiment_pos'), color: '#22c55e' },
            { label: 'Neutral', value: sumFor(lastM, 'sentiment_neu'), color: '#94a3b8' },
            { label: 'Negativ', value: sumFor(lastM, 'sentiment_neg'), color: '#ef4444' },
          ],
          { title: say`Stimmung der Kommentare (${monthLabel(lastM)})` },
        )
      : empty('Stimmung: Anzahl positiver/neutraler/negativer Kommentare im Formular unten eintragen.')}</section>
    <section class="card">${heatmap(
      WEEKDAY_ORDER.map((k) => ({ label: WEEKDAY_LABELS[k].slice(0, 2), cells: heat.grid[k] })),
      HEAT_HOURS.map((h) => `${h}h`),
      { title: `Beste Posting-Zeiten ${heat.own >= 5 ? `(aus ${heat.own} eigenen Beiträgen verfeinert)` : '(Richtwerte für lokale Betriebe)'}` },
    )}</section>
  </div>
  <section class="card"><h2>Plattform-Leistung ${lastM ? monthLabel(lastM) : ''}</h2>
    ${latest.length
      ? html`<table class="table compact"><thead><tr><th>Plattform</th><th>Follower</th><th>Wachstum</th><th>Reichweite</th><th>Impressionen</th><th>Interaktionen</th><th>Eng.-Rate</th></tr></thead><tbody>
        ${latest.map((s) => {
          const p = prevByPlatform[s.platform];
          return html`<tr><td>${PLATFORMS[s.platform]}</td><td>${nf(s.followers)}</td><td>${p?.followers ? pct(Math.round(((s.followers - p.followers) / p.followers) * 1000) / 10) : '–'}</td><td>${nf(s.reach)}</td><td>${nf(s.impressions)}</td><td>${nf(s.engagement)}</td>
            <td>${s.reach ? `${String(Math.round((s.engagement / s.reach) * 1000) / 10).replace('.', ',')} %` : '–'}</td></tr>`;
        })}</tbody></table>`
      : empty('Noch keine Daten.')}
  </section>
  <div class="grid2">
    <section class="card"><h2>Leistung nach Format</h2>${fmt.length
      ? html`<table class="table compact"><thead><tr><th>Format</th><th>Beiträge</th><th>Ø Reichweite</th><th>Ø Likes</th></tr></thead><tbody>${fmt.map((f) => html`<tr><td>${FORMATS[f.format] || f.format}</td><td>${f.n}</td><td>${nf(Math.round(f.reach || 0))}</td><td>${nf(Math.round(f.likes || 0))}</td></tr>`)}</tbody></table>`
      : empty('Bei veröffentlichten Beiträgen Reichweite und Likes eintragen – dann siehst du, ob Reels, Karussells oder Bilder besser laufen.')}</section>
    <section class="card"><h2>Top-Beiträge</h2>${tops.length
      ? html`<ol class="tops">${tops.map((p) => html`<li><strong>${p.title}</strong> <small class="muted">${PLATFORMS[p.platform]} · ${FORMATS[p.format]} · ${formatDateDE(p.planned_date)}</small><br><small>Reichweite ${nf(p.reach)} · Likes ${nf(p.likes)}</small>${p.link ? html` <a href="${p.link}" target="_blank" rel="noopener noreferrer">↗</a>` : ''}</li>`)}</ol>`
      : empty('–')}</section>
  </div>

  <section class="card" id="plan"><h2>Redaktionsplan ${monthLabel(month)}</h2>
    <p><a class="btn small" href="/admin/social?kunde=${cid}&monat=${prevMonth}">← ${monthLabel(prevMonth)}</a> <a class="btn small" href="/admin/social?kunde=${cid}&monat=${nextMonth}">${monthLabel(nextMonth)} →</a>
      ${postButton(ctx, `/admin/social/${cid}/ideen`, `✨ ${aiEnabled() ? 'KI-' : ''}Ideen erzeugen`, { cls: 'btn small', busy: 'Erzeuge Ideen …', fields: { back: `${back}#plan` } })}</p>
    ${posts.length
      ? html`<div class="table-wrap"><table class="table compact"><thead><tr><th>Datum</th><th>Zeit</th><th>Plattform</th><th>Format</th><th>Thema / Text</th><th>Status</th><th>Reichweite</th><th>Likes</th><th></th></tr></thead><tbody>
        ${posts.map((p) => {
          const f = raw(`form="sp${p.id}"`);
          return html`<tr class="ps-row-${p.status}">
            <td><input ${f} type="date" name="planned_date" value="${p.planned_date || ''}"></td>
            <td><input ${f} type="time" name="planned_time" value="${p.planned_time || ''}" style="width:6.5rem"></td>
            <td><select ${f} name="platform">${Object.entries(PLATFORMS).map(([k, l]) => html`<option value="${k}" ${k === p.platform ? raw('selected') : ''}>${l}</option>`)}</select></td>
            <td><select ${f} name="format">${Object.entries(FORMATS).map(([k, l]) => html`<option value="${k}" ${k === p.format ? raw('selected') : ''}>${l}</option>`)}</select></td>
            <td><input ${f} name="title" value="${p.title}" required><details><summary class="small">Text & Hashtags</summary><textarea ${f} name="caption" rows="3">${p.caption || ''}</textarea><input ${f} name="hashtags" value="${p.hashtags || ''}"><input ${f} name="link" value="${p.link || ''}" placeholder="Link zum Beitrag"></details></td>
            <td><select ${f} name="status">${Object.entries(POST_STATUS).map(([k, l]) => html`<option value="${k}" ${k === p.status ? raw('selected') : ''}>${l}</option>`)}</select></td>
            <td><input ${f} type="number" min="0" name="reach" value="${p.reach ?? ''}" style="width:6rem"></td>
            <td><input ${f} type="number" min="0" name="likes" value="${p.likes ?? ''}" style="width:5rem"></td>
            <td><form id="sp${p.id}" method="post" action="/admin/social/beitrag/${p.id}">${csrfField(ctx)}<input type="hidden" name="back" value="${back}#plan"><button class="btn small">✓</button></form>
              ${postButton(ctx, `/admin/social/beitrag/${p.id}/loeschen`, '✕', { cls: 'btn small danger', fields: { back: `${back}#plan` } })}</td></tr>`;
        })}</tbody></table></div>`
      : empty('Noch keine Beiträge in diesem Monat. Ideen erzeugen oder unten anlegen.')}
    <form method="post" action="/admin/social/${cid}/beitrag" class="form box">${csrfField(ctx)}<input type="hidden" name="back" value="${back}#plan">
      <h3>Beitrag planen</h3>
      <div class="row4">${input('Datum', 'planned_date', `${month}-${month === t.slice(0, 7) ? t.slice(8) : '01'}`, { type: 'date' })}${input('Uhrzeit', 'planned_time', '18:00', { type: 'time' })}${select('Plattform', 'platform', PLATFORMS, 'instagram')}${select('Format', 'format', FORMATS, 'reel')}</div>
      ${input('Thema', 'title', '', { required: true, placeholder: 'Vorher/Nachher Balayage' })}
      ${textarea('Text', 'caption', '', { rows: 2 })}${input('Hashtags', 'hashtags', '')}
      <button class="btn primary">Hinzufügen</button></form>
  </section>

  <div class="grid2">
    <section class="card" id="strategie"><h2>Content-Strategie</h2>
      <form method="post" action="/admin/social/${cid}/strategie" class="form strategy">${csrfField(ctx)}<input type="hidden" name="back" value="${back}#strategie">
        ${STRATEGY_FIELDS.map(([k, label, ph]) => textarea(label, k, meta[k] || '', { rows: 2, placeholder: ph }))}
        <button class="btn">Speichern</button></form></section>
    <section class="card" id="zahlen"><h2>Kennzahlen eintragen</h2>
      <form method="post" action="/admin/social/${cid}/statistik" class="form">${csrfField(ctx)}<input type="hidden" name="back" value="${back}#zahlen">
        <div class="row">${input('Monat', 'month', lastM || t.slice(0, 7), { type: 'month', required: true })}${select('Plattform', 'platform', PLATFORMS, 'instagram')}</div>
        <div class="row4">${input('Follower', 'followers', '', { type: 'number' })}${input('Reichweite', 'reach', '', { type: 'number' })}${input('Impressionen', 'impressions', '', { type: 'number' })}${input('Interaktionen', 'engagement', '', { type: 'number' })}</div>
        <div class="row">${input('Kommentare positiv', 'sentiment_pos', '', { type: 'number' })}${input('neutral', 'sentiment_neu', '', { type: 'number' })}${input('negativ', 'sentiment_neg', '', { type: 'number' })}</div>
        <p class="muted small">Zahlen aus Instagram-/TikTok-Insights abschreiben (leere Felder bleiben unverändert). Automatisch geht es per Webhook „daten“ (siehe Automationen).</p>
        <button class="btn">Speichern</button></form></section>
  </div>
  <section class="card" id="konkurrenz"><h2>Konkurrenz-Vergleich</h2>
    ${comps.length || ownFollowers
      ? html`<table class="table compact"><thead><tr><th>Name</th><th>Plattform</th><th>Follower</th><th>Engagement %</th><th>Notiz</th><th></th></tr></thead><tbody>
        <tr class="own"><td><strong>${client.name} (Kunde)</strong></td><td>alle</td><td>${nf(ownFollowers)}</td><td>${engagementRate ?? '–'}</td><td></td><td></td></tr>
        ${comps.map((c) => html`<tr><td>${c.name}</td><td>${PLATFORMS[c.platform] || c.platform}</td><td>${nf(c.followers)}</td><td>${c.engagement ?? '–'}</td><td><small>${c.note || ''}</small></td>
          <td>${postButton(ctx, `/admin/social/konkurrenz/${c.id}/loeschen`, '✕', { cls: 'btn small danger', fields: { back: `${back}#konkurrenz` } })}</td></tr>`)}
      </tbody></table>`
      : ''}
    <form method="post" action="/admin/social/${cid}/konkurrenz" class="form box">${csrfField(ctx)}<input type="hidden" name="back" value="${back}#konkurrenz">
      <div class="row4">${input('Name / Account', 'name', '', { required: true })}${select('Plattform', 'platform', PLATFORMS, 'instagram')}${input('Follower', 'followers', '', { type: 'number' })}${input('Engagement %', 'engagement', '')}</div>
      ${input('Notiz (was machen sie gut?)', 'note', '')}<button class="btn">Hinzufügen</button></form>
  </section>`;
  sendHtml(ctx.res, page(ctx, { title: `Social Media · ${client.name}`, active: 'social', body }));
}

function backTo(ctx, fallback) {
  const b = str(ctx.body.back, 300);
  return b.startsWith('/admin') && !b.startsWith('//') ? b : fallback;
}

function postData(b) {
  const data = {
    platform: PLATFORMS[b.platform] ? b.platform : 'instagram',
    format: FORMATS[b.format] ? b.format : 'beitrag',
    title: str(b.title, 200),
    caption: str(b.caption, 2200),
    hashtags: str(b.hashtags, 500),
    planned_date: isDateString(b.planned_date) ? b.planned_date : null,
    planned_time: isTimeString(str(b.planned_time)) ? str(b.planned_time) : null,
  };
  return data;
}

function postCreate(ctx) {
  const client = get('SELECT id FROM clients WHERE id = ?', Number(ctx.params.cid));
  const back = backTo(ctx, '/admin/social');
  const d = postData(ctx.body);
  if (!client || !d.title) return redirectMsg(ctx.res, back, 'Thema fehlt', 'err');
  insertRow('social_posts', { ...d, client_id: client.id, status: d.planned_date ? 'geplant' : 'idee' });
  redirectMsg(ctx.res, back, 'Beitrag geplant');
}

function postUpdate(ctx) {
  const b = ctx.body;
  const back = backTo(ctx, '/admin/social');
  const d = postData(b);
  if (!d.title) return redirectMsg(ctx.res, back, 'Thema fehlt', 'err');
  const num = (v) => (v === '' || v === undefined ? null : Math.max(0, int(v, 0)));
  let link = str(b.link, 500);
  if (link && !/^https:\/\//i.test(link)) link = '';
  updateRow(
    'social_posts',
    Number(ctx.params.id),
    { ...d, status: POST_STATUS[b.status] ? b.status : 'idee', reach: num(b.reach), likes: num(b.likes), link: link || null },
    ['platform', 'format', 'title', 'caption', 'hashtags', 'planned_date', 'planned_time', 'status', 'reach', 'likes', 'link'],
  );
  redirectMsg(ctx.res, back, 'Gespeichert');
}

function postDelete(ctx) {
  run('DELETE FROM social_posts WHERE id = ?', Number(ctx.params.id));
  redirectMsg(ctx.res, backTo(ctx, '/admin/social'), 'Gelöscht');
}

async function ideas(ctx) {
  const client = get('SELECT * FROM clients WHERE id = ?', Number(ctx.params.cid));
  const back = backTo(ctx, '/admin/social');
  if (!client) return redirectMsg(ctx.res, back, 'Kunde nicht gefunden', 'err');
  const n = await generateIdeas(client, 6);
  redirectMsg(ctx.res, back, `${n} Ideen hinzugefügt – Datum setzen, dann sind sie geplant.`);
}

function statsSave(ctx) {
  const b = ctx.body;
  const back = backTo(ctx, '/admin/social');
  const month = /^\d{4}-\d{2}$/.test(String(b.month || '')) ? b.month : null;
  if (!month || !PLATFORMS[b.platform]) return redirectMsg(ctx.res, back, 'Monat oder Plattform fehlt', 'err');
  const n = (v) => (v === '' || v === undefined ? null : Math.max(0, int(v, 0)));
  upsertSocialStats(Number(ctx.params.cid), month, b.platform, {
    followers: n(b.followers),
    reach: n(b.reach),
    impressions: n(b.impressions),
    engagement: n(b.engagement),
    sentiment_pos: n(b.sentiment_pos),
    sentiment_neu: n(b.sentiment_neu),
    sentiment_neg: n(b.sentiment_neg),
  });
  redirectMsg(ctx.res, back, 'Kennzahlen gespeichert');
}

function competitorAdd(ctx) {
  const b = ctx.body;
  const back = backTo(ctx, '/admin/social');
  const name = str(b.name, 120);
  if (!name) return redirectMsg(ctx.res, back, 'Name fehlt', 'err');
  const eng = Number(String(b.engagement || '').replace(',', '.'));
  insertRow('social_competitors', {
    client_id: Number(ctx.params.cid),
    name,
    platform: PLATFORMS[b.platform] ? b.platform : 'instagram',
    followers: b.followers === '' ? null : Math.max(0, int(b.followers, 0)),
    engagement: Number.isFinite(eng) && String(b.engagement || '').trim() ? eng : null,
    note: str(b.note, 500),
  });
  redirectMsg(ctx.res, back, 'Hinzugefügt');
}

function competitorDelete(ctx) {
  run('DELETE FROM social_competitors WHERE id = ?', Number(ctx.params.id));
  redirectMsg(ctx.res, backTo(ctx, '/admin/social'), 'Gelöscht');
}

function strategySave(ctx) {
  const values = {};
  for (const [k] of STRATEGY_FIELDS) values[k] = str(ctx.body[k], 2000);
  setClientMeta(Number(ctx.params.cid), values);
  redirectMsg(ctx.res, backTo(ctx, '/admin/social'), 'Strategie gespeichert');
}
