// EIN Automations-Dashboard (Stil n8n): oben Firma waehlen ("einsteigen"), darunter deren Workflows
// als verbundene Bausteine, Ausfuehrungsverlauf, Systemstatus, Webhooks und Statistik.
import { baseIsLive, config } from '../config.js';
import { REAL_CLIENTS, all, get, run } from '../db.js';
import { formatTimestampDE } from '../lib/dates.js';
import { escapeHtml, html, raw } from '../lib/html.js';
import { int, redirectMsg, sendHtml, str } from '../lib/http.js';
import { t } from '../lib/i18n.js';
import { aiEnabled, aiName } from '../services/ai.js';
import { WORKFLOWS, webhookToken } from '../services/automations.js';
import { serviceState } from '../services/billing.js';
import { clientMeta } from '../services/catalog.js';
import { INQUIRY_CATEGORIES } from '../services/inquiries.js';
import { mailConfigured, telegramConfigured } from '../services/notify.js';
import { ACTIONS, EVENTS, PLACEHOLDERS, PRESETS, conditionLabel, draftRule, getRule, listRules, runRules, sampleData, saveRule } from '../services/rules.js';
import { csrfField, empty, input, micButton, page, postButton, select, statusBadge } from '../views/layout.js';

export function registerAutomations(r) {
  r.get('/admin/automationen', dashboard);
  r.post('/admin/automationen/regel', ruleSave);
  r.post('/admin/automationen/ki', ruleDraft);
  r.post('/admin/automationen/vorlage', rulePreset);
  r.post('/admin/automationen/regel/:id/aktiv', ruleToggle);
  r.post('/admin/automationen/regel/:id/ausfuehren', ruleTest);
  r.post('/admin/automationen/regel/:id/loeschen', ruleDelete);
}

const url = (cid, wf, extra = '') => `/admin/automationen?kunde=${cid}${wf ? `&wf=${wf}` : ''}${extra}`;
const cut = (s, n) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s));

// Arbeitsflaeche: Ausloeser -> Filter -> Schritte (ab 3 Schritten in zwei Zweigen wie im n8n-Bild).
const SPLIT = / [\u26A0\u2716] /; // trennt im Verlauf den Namen von Hinweis bzw. Fehler
const MODES = { manuell: 'manuell', test: 'manuell', anfrage: 'Anfrage', buchung: 'Buchung', storno: 'Storno', weiterleitung: 'Weiterleitung' };
const conn = (label, on) => html`<div class="stat-row"><span>${label}</span>${on ? html`<strong class="pos">✔ verbunden</strong>` : html`<a class="warn" href="/admin/einstellungen#verbindungen">verbinden →</a>`}</div>`;

function execRow(e) {
  let name = WORKFLOWS[e.workflow]?.label || e.workflow;
  let note = e.status !== 'ok' ? e.detail || '' : '';
  if (e.workflow === 'regel') [name, note = ''] = (e.detail || '').replace(/^#\d+ /, '').split(SPLIT);
  const state = e.status !== 'ok' ? html`<span class="neg">✖ Fehler</span>` : note ? html`<span class="warn">⚠ Hinweis</span>` : html`<span class="pos">✔ Erfolg</span>`;
  return html`<tr><td>#${e.id}</td><td class="nw">${state}</td><td class="nw">${formatTimestampDE(e.created_at)}</td>
    <td>${name}${note ? html`<br><small class="${e.status === 'ok' ? 'warn' : 'neg'}">${note}</small>` : ''}</td>
    <td>${e.duration_ms < 1000 ? `${e.duration_ms} ms` : `${(e.duration_ms / 1000).toFixed(2)} s`}</td><td><small>${MODES[e.mode] || e.mode}</small></td></tr>`;
}

/** Arbeitsflaeche. lastRun = letzter Lauf: gruene Haken nach Erfolg, rotes Kreuz am Schritt mit Fehler. */
function canvas(r, lastRun) {
  const failed = lastRun?.status === 'fehler' ? (lastRun.detail || '').split(SPLIT)[1] || '' : '';
  const nodes = [{ icon: EVENTS[r.event].icon, title: EVENTS[r.event].label, sub: EVENTS[r.event].sub, cls: 't' }];
  const cond = conditionLabel(r);
  if (cond) nodes.push({ icon: '🔀', title: 'Nur wenn', sub: cond });
  const steps = r.steps.map((s) => ({ icon: ACTIONS[s.type].icon, title: ACTIONS[s.type].label, sub: s.type === 'webhook' ? s.text.replace(/^https:\/\//, '') : ACTIONS[s.type].sub, bad: failed.includes(`${ACTIONS[s.type].label}:`) }));
  const branch = steps.length >= 3;
  const rows = branch ? [steps.slice(0, Math.ceil(steps.length / 2)), steps.slice(Math.ceil(steps.length / 2))] : [steps];
  const DX = 150, S = 64, midY = branch ? 100 : 40;
  const pos = (col, y) => ({ x: 30 + col * DX, y });
  const placed = nodes.map((n, i) => ({ ...n, ...pos(i, midY) }));
  const edges = [];
  for (let i = 1; i < placed.length; i++) edges.push([placed[i - 1], placed[i]]);
  const last = placed[placed.length - 1];
  rows.forEach((row, ri) => {
    let prev = last;
    row.forEach((n, i) => {
      const p = { ...n, ...pos(nodes.length + i, branch ? (ri ? 172 : 28) : midY) };
      placed.push(p);
      edges.push([prev, p]);
      prev = p;
    });
  });
  const cols = nodes.length + Math.max(...rows.map((x) => x.length));
  const w = 60 + cols * DX - (DX - S), h = branch ? 290 : 150;
  const e = (a, b) => {
    const x1 = a.x + S, y1 = a.y + S / 2, x2 = b.x, y2 = b.y + S / 2, m = (x1 + x2) / 2;
    return `<path class="ne" d="M${x1},${y1} C${m},${y1} ${m},${y2} ${x2},${y2}"/><circle class="nd" cx="${x1}" cy="${y1}" r="3.5"/><circle class="nd" cx="${x2}" cy="${y2}" r="3.5"/>`;
  };
  const badge = (p) => {
    if (!lastRun) return '';
    const cx = p.x + S - 4, cy = p.y + 4;
    return p.bad
      ? `<circle cx="${cx}" cy="${cy}" r="7" fill="#ef4444"/><path d="M${cx - 3},${cy - 3} l6,6 m0,-6 l-6,6" stroke="#fff" stroke-width="1.6" fill="none"/>`
      : `<circle cx="${cx}" cy="${cy}" r="7" fill="#22c55e"/><path d="M${cx - 3.5},${cy} l2.5,2.5 l4.5,-5" stroke="#fff" stroke-width="1.6" fill="none"/>`;
  };
  const n = (p) => `<g><rect class="nb ${p.cls || ''}" x="${p.x}" y="${p.y}" width="${S}" height="${S}" rx="14"/><text class="ni" x="${p.x + S / 2}" y="${p.y + 42}">${p.icon}</text>
${badge(p)}
<text class="nt" x="${p.x + S / 2}" y="${p.y + S + 16}">${escapeHtml(cut(p.title, 22))}</text><text class="ns" x="${p.x + S / 2}" y="${p.y + S + 29}">${escapeHtml(cut(p.sub, 26))}</text></g>`;
  return raw(`<div class="wf-canvas"><svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Workflow">${edges.map(([a, b]) => e(a, b)).join('')}${placed.map(n).join('')}</svg></div>`);
}

function editor(ctx, c, r) {
  const steps = r?.steps || [];
  return html`<form method="post" action="/admin/automationen/regel" class="form">${csrfField(ctx)}
    <input type="hidden" name="kunde" value="${c.id}">${r ? html`<input type="hidden" name="id" value="${r.id}">` : ''}
    <div class="row">${input('Name des Workflows', 'name', r?.name || '', { required: true, placeholder: 'z. B. Notfall sofort melden' })}
      ${select('1 · Auslöser', 'event', Object.entries(EVENTS).map(([k, v]) => [k, `${v.icon} ${v.label}`]), r?.event || 'anfrage')}</div>
    <div class="row">${select('2 · Nur wenn Kategorie (bei Anfragen)', 'cond_category', [['', 'egal'], ...Object.entries(INQUIRY_CATEGORIES).map(([k, v]) => [k, v.label])], r?.cond_category || '')}
      ${select('… dringend?', 'cond_urgent', [['', 'egal'], ['1', 'nur dringende']], r?.cond_urgent ? '1' : '')}
      ${input('… Text enthält', 'cond_keyword', r?.cond_keyword || '', { placeholder: 'z. B. heizung' })}</div>
    ${[0, 1, 2, 3, 4].map((i) => html`<div class="wf-step">${select(`${i === 0 ? '3 · Dann: ' : ''}Schritt ${i + 1}`, `type_${i}`, [['', '– kein Schritt –'], ...Object.entries(ACTIONS).map(([k, v]) => [k, `${v.icon} ${v.label}`])], steps[i]?.type || '')}
      <label class="field"><span>Text / Adresse</span><textarea name="text_${i}" rows="2" placeholder="leer = Standardtext">${steps[i]?.text || ''}</textarea></label></div>`)}
    <small class="muted">Platzhalter: ${PLACEHOLDERS}. „An anderes System“ braucht eine https-Adresse (z. B. n8n, Make, Zapier, Google Sheets).</small>
    <button class="btn primary">${r ? 'Workflow speichern' : 'Workflow anlegen'}</button></form>`;
}

function dashboard(ctx) {
  const clients = all(`SELECT c.*, (SELECT COUNT(*) FROM rules r WHERE r.client_id = c.id) AS wf, (SELECT COUNT(*) FROM rules r WHERE r.client_id = c.id AND r.active = 1) AS wf_on FROM clients c WHERE c.id IN ${REAL_CLIENTS} ORDER BY c.name COLLATE NOCASE`);
  const c = clients.find((x) => x.id === int(ctx.query.get('kunde'), 0));
  const stats = (where, ...p) => get(`SELECT COUNT(*) AS runs, COALESCE(SUM(status = 'ok'), 0) AS ok, COALESCE(AVG(duration_ms), 0) AS avg FROM executions WHERE created_at >= datetime('now', '-7 days') ${where}`, ...p);
  const switcher = html`<div class="co-switch"><a class="co-chip ${c ? '' : 'on'}" href="/admin/automationen">Alle Firmen</a>
    ${clients.map((x) => html`<a class="co-chip ${c?.id === x.id ? 'on' : ''}" href="${url(x.id)}">${x.name}${x.wf ? html` <b>${x.wf}</b>` : ''}</a>`)}</div>`;
  const sysLink = html`<a class="btn" href="/admin/automationen/system">System-Abläufe & Agentur-Webhooks</a>`;

  if (!c) {
    const body = html`${switcher}
    <p class="muted">Wähle eine Firma: Dort baust du ihre Workflows und siehst jeden Lauf und alle Webhooks.</p>
    ${clients.length
      ? html`<div class="co-grid">${clients.map((x) => {
          const st = stats('AND client_id = ?', x.id);
          return html`<a class="card co-card" href="${url(x.id)}"><div class="wf-head"><strong>${x.name}</strong>${statusBadge(serviceState(x).status)}</div>
            <small class="muted">${x.city || ''}</small>
            <div class="stat-row"><span>Workflows</span><strong>${x.wf_on} aktiv / ${x.wf}</strong></div>
            <div class="stat-row"><span>Läufe (7 Tage)</span><strong>${st.runs}</strong></div>
            <div class="stat-row"><span>Erfolgsquote</span><strong class="${st.runs && st.ok < st.runs ? 'neg' : 'pos'}">${st.runs ? `${Math.round((st.ok / st.runs) * 100)} %` : '–'}</strong></div>
            <span class="btn primary small" style="align-self:flex-start;margin-top:.4rem">Einsteigen →</span></a>`;
        })}</div>`
      : empty('Noch keine Firma angelegt – lege unter „Kunden“ die erste an (oder wandle einen Lead um).')}`;
    return sendHtml(ctx.res, page(ctx, { title: 'Automationen', active: 'automationen', body, actions: sysLink }));
  }

  const rules = listRules(c.id);
  const isNew = ctx.query.get('neu') === '1' || !rules.length;
  const r = isNew ? null : rules.find((x) => x.id === int(ctx.query.get('wf'), 0)) || rules[0];
  const st = stats('AND client_id = ?', c.id);
  const errors = st.runs - st.ok;
  const runsOf = (id) => get("SELECT COUNT(*) AS n FROM executions WHERE workflow = 'regel' AND client_id = ? AND detail LIKE ?", c.id, `#${id} %`).n;
  const lastRun = r ? get("SELECT status, detail FROM executions WHERE workflow = 'regel' AND client_id = ? AND detail LIKE ? ORDER BY id DESC LIMIT 1", c.id, `#${r.id} %`) : null;
  const execs = all('SELECT * FROM executions WHERE client_id = ? ORDER BY id DESC LIMIT 12', c.id);
  const meta = clientMeta(c.id);
  const base = config.baseUrl;
  const hooks = [
    [`POST /w/${c.slug}/anfrage`, 'Kontaktformular der Website', meta.site_enabled === '1'],
    [`POST /api/w/${c.bot_key}/anfrage`, 'Anfrage per Widget / API', true],
    [`POST /api/w/${c.bot_key}/buchen`, 'Terminbuchung', true],
    [`POST /hook/…/anfrage  {"client":"${c.slug}"}`, 'Formulare aus n8n, Make, Typeform', true],
    [`POST /hook/…/ticket  {"client":"${c.slug}"}`, 'Support-Ticket', true],
  ];
  const running = serviceState(c).running;

  const body = html`${switcher}
  <div class="tabs"><a href="/admin/kunden/${c.id}">Firmen-Akte</a><a href="/admin/kalender?kunde=${c.id}">Kalender</a><a href="/admin/anfragen?kunde=${c.id}">Anfragen</a>
    <a href="/admin/aufgaben?kunde=${c.id}">Aufgaben & IT</a><a href="/admin/social?kunde=${c.id}">Social Media</a><a href="/admin/kunden/${c.id}#website">Website</a><a href="/admin/kunden/${c.id}#abo">Abo & Rechnungen</a></div>
  ${running ? '' : html`<div class="flash err">⛔ ${c.name} ist pausiert (Abo) – Formulare und Buchung sind gesperrt, deshalb laufen auch keine Workflows.</div>`}
  <div class="n8n">
    <aside>
      <section class="card"><h2>Workflows</h2>
        ${rules.map((x) => html`<a class="wf-item ${r?.id === x.id ? 'on' : ''}" href="${url(c.id, x.id)}"><span><i class="dot ${x.active ? '' : 'off'}"></i> ${x.name}</span><small class="muted">${runsOf(x.id)}</small></a>`)}
        <a class="btn wide ${isNew ? 'primary' : ''}" style="margin-top:.6rem" href="${url(c.id, 0, '&neu=1')}">+ Neuer Workflow</a></section>
      <section class="card"><h2>🤖 KI-Assistent</h2>
        <form method="post" action="/admin/automationen/ki" class="form">${csrfField(ctx)}<input type="hidden" name="kunde" value="${c.id}">
          <label class="field"><span>Sag in einem Satz, was passieren soll</span><textarea name="text" rows="4" required placeholder="Wenn ein Notfall reinkommt, sofort Nachricht an mich und Aufgabe anlegen."></textarea></label>${micButton('text', { cls: 'btn wide' })}
          <button class="btn primary wide" data-busy="KI baut Workflow …">Workflow bauen lassen</button>
          <small class="muted">${aiEnabled() ? html`KI ist aktiv (${aiName()}).` : 'Ohne KI-Schlüssel arbeitet eine Stichwort-Logik. Gratis-Schlüssel unter Einstellungen → Verbindungen.'} Der Entwurf ist erst aus – du prüfst und schaltest ein.</small></form></section>
      <section class="card"><h2>Fertige Vorlagen</h2>
        ${PRESETS.map((p, i) => postButton(ctx, '/admin/automationen/vorlage', `${EVENTS[p.event].icon} ${p.name}`, { cls: 'btn small wide', fields: { kunde: c.id, n: i } }))}</section>
    </aside>

    <div>
      <section class="card">
        ${r
          ? html`<div class="wf-head"><div><h2 style="margin:0">${r.name} <span class="badge ${r.active ? 's-aktiv' : ''}">${r.active ? 'Aktiv' : 'Aus'}</span></h2>
              <small class="muted">ID wf-${r.id} · ${EVENTS[r.event].label}${conditionLabel(r) ? t` · nur ${conditionLabel(r)}` : ''} · ${runsOf(r.id)} ${runsOf(r.id) === 1 ? 'Lauf' : 'Läufe'}</small></div>
            <div class="actions">${postButton(ctx, `/admin/automationen/regel/${r.id}/aktiv`, r.active ? 'Ausschalten' : 'Einschalten', { cls: 'btn' })}
              ${postButton(ctx, `/admin/automationen/regel/${r.id}/ausfuehren`, '▶ Jetzt ausführen', { cls: 'btn primary' })}
              ${postButton(ctx, `/admin/automationen/regel/${r.id}/loeschen`, 'Löschen', { cls: 'btn danger', confirm: 'Workflow wirklich löschen?' })}</div></div>
            ${canvas(r, lastRun)}
            <details class="wf-edit" ${ctx.query.get('edit') === '1' ? raw('open') : ''}><summary class="btn">✏️ Workflow bearbeiten</summary>${editor(ctx, c, r)}</details>
            <small class="muted">Eingeschaltet läuft der Workflow von selbst bei jedem passenden Ereignis – rund um die Uhr, solange das Abo der Firma läuft. „Jetzt ausführen“ startet ihn sofort mit Beispieldaten (markiert mit [Probelauf], ohne E-Mail an Kund:innen).</small>`
          : html`<div class="wf-head"><h2 style="margin:0">Neuer Workflow für ${c.name}</h2></div>
            <p class="muted">Bau ihn hier selbst, lass ihn links vom KI-Assistenten bauen oder nimm eine Vorlage.</p>${editor(ctx, c, null)}`}
      </section>
      <section class="card"><h2>Ausführungsverlauf</h2>
        ${execs.length
          ? html`<div class="table-wrap"><table class="table compact"><thead><tr><th>ID</th><th>Status</th><th>Gestartet</th><th>Workflow</th><th>Dauer</th><th>Modus</th></tr></thead><tbody>
            ${execs.map(execRow)}</tbody></table></div>`
          : empty('Noch keine Läufe. Klick oben auf „Jetzt ausführen“ – oder warte auf die erste Anfrage oder Buchung.')}</section>
    </div>

    <aside>
      <section class="card"><h2>Systemübersicht</h2>
        <small class="muted">Erfolgsquote (7 Tage)</small><div class="stat-big">${st.runs ? `${((st.ok / st.runs) * 100).toFixed(st.ok === st.runs ? 0 : 1)} %` : '–'}</div>
        <small class="muted">Fehlerquote</small><div class="stat-big ${errors ? 'neg' : ''}">${st.runs ? `${Math.round((errors / st.runs) * 100)} %` : '0 %'}</div>
        <small class="muted">${running ? html`<i class="dot"></i> Alle Dienste laufen` : html`<i class="dot off"></i> Pausiert`}</small>
        <h3 style="margin:1rem 0 .2rem">Verbindungen</h3>
        ${conn('E-Mail-Versand', mailConfigured())}${conn('Telegram aufs Handy', telegramConfigured())}
        ${conn('KI-Assistent', aiEnabled())}${conn('Online erreichbar', baseIsLive())}
        ${mailConfigured() && telegramConfigured() && aiEnabled() && baseIsLive() ? '' : html`<small class="muted">Noch nicht verbunden? Es geht nichts verloren: E-Mails stehen im Protokoll, Nachrichten an dich als Aufgabe im Cockpit, der KI-Assistent nutzt Stichwörter. Verbinden kostet nichts.</small>`}</section>
      <section class="card"><h2>Webhook-Auslöser</h2>
        ${hooks.map(([path, label, on]) => html`<div class="hook"><div><code>${path}</code><br><small class="muted">${label}</small></div><span class="badge ${on ? 's-aktiv' : ''}">${on ? 'Aktiv' : 'Aus'}</span></div>`)}
        <small class="muted">Adresse: ${base} · geheimer Token unter <a href="/admin/automationen/system">System-Abläufe</a>${webhookToken() ? '' : ''}</small></section>
      <section class="card"><h2>Statistik <small class="muted">7 Tage</small></h2>
        <div class="stat-row"><span>Ausführungen</span><strong>${st.runs}</strong></div>
        <div class="stat-row"><span>Erfolgsquote</span><strong class="pos">${st.runs ? `${Math.round((st.ok / st.runs) * 100)} %` : '–'}</strong></div>
        <div class="stat-row"><span>Ø Dauer</span><strong>${st.avg < 1000 ? `${Math.round(st.avg)} ms` : `${(st.avg / 1000).toFixed(2)} s`}</strong></div>
        <div class="stat-row"><span>Fehler</span><strong class="${errors ? 'neg' : ''}">${errors}</strong></div></section>
    </aside>
  </div>`;
  sendHtml(ctx.res, page(ctx, { title: `Automationen · ${c.name}`, active: 'automationen', body, actions: sysLink }));
}

const clientOf = (ctx) => get('SELECT * FROM clients WHERE id = ?', int(ctx.body.kunde, 0));
function ruleOf(ctx) {
  const r = getRule(int(ctx.params.id, 0));
  return r ? { r, c: get('SELECT * FROM clients WHERE id = ?', r.client_id) } : {};
}

function ruleSave(ctx) {
  const c = clientOf(ctx);
  if (!c) return redirectMsg(ctx.res, '/admin/automationen', 'Firma nicht gefunden', 'err');
  const b = ctx.body;
  const id = int(b.id, 0) || null;
  if (id && getRule(id)?.client_id !== c.id) return redirectMsg(ctx.res, url(c.id), 'Workflow nicht gefunden', 'err');
  const steps = [0, 1, 2, 3, 4].map((i) => ({ type: str(b[`type_${i}`], 20), text: String(b[`text_${i}`] || '') }));
  try {
    const saved = saveRule(c.id, { name: b.name, event: b.event, cond_category: b.cond_category, cond_urgent: b.cond_urgent, cond_keyword: b.cond_keyword, steps }, { id });
    redirectMsg(ctx.res, url(c.id, saved), id ? 'Workflow gespeichert' : 'Workflow angelegt und aktiv');
  } catch (err) {
    redirectMsg(ctx.res, url(c.id, id, id ? '&edit=1' : '&neu=1'), err.message, 'err');
  }
}

async function ruleDraft(ctx) {
  const c = clientOf(ctx);
  if (!c) return redirectMsg(ctx.res, '/admin/automationen', 'Firma nicht gefunden', 'err');
  const text = str(ctx.body.text, 600);
  if (text.length < 8) return redirectMsg(ctx.res, url(c.id), 'Bitte beschreib den Ablauf in einem Satz.', 'err');
  const { rule, by } = await draftRule(text, c);
  const id = saveRule(c.id, rule, { active: 0 });
  redirectMsg(ctx.res, url(c.id, id, '&edit=1'), `Entwurf erstellt (${by}) – bitte prüfen, anpassen und einschalten.`);
}

function rulePreset(ctx) {
  const c = clientOf(ctx);
  const p = PRESETS[int(ctx.body.n, -1)];
  if (!c || !p) return redirectMsg(ctx.res, '/admin/automationen', 'Vorlage nicht gefunden', 'err');
  redirectMsg(ctx.res, url(c.id, saveRule(c.id, p)), `Vorlage „${p.name}“ ist aktiv.`);
}

function ruleToggle(ctx) {
  const { r, c } = ruleOf(ctx);
  if (!r) return redirectMsg(ctx.res, '/admin/automationen', 'Workflow nicht gefunden', 'err');
  run('UPDATE rules SET active = ? WHERE id = ?', r.active ? 0 : 1, r.id);
  redirectMsg(ctx.res, url(c.id, r.id), r.active ? 'Workflow ausgeschaltet' : 'Workflow eingeschaltet');
}

async function ruleTest(ctx) {
  const { r, c } = ruleOf(ctx);
  if (!r) return redirectMsg(ctx.res, '/admin/automationen', 'Workflow nicht gefunden', 'err');
  await runRules(c, r.event, sampleData(r), { only: r });
  const last = get("SELECT status, detail FROM executions WHERE workflow = 'regel' AND client_id = ? AND detail LIKE ? ORDER BY id DESC LIMIT 1", c.id, `#${r.id} %`);
  const note = (last?.detail || '').split(SPLIT)[1] || '';
  if (last?.status === 'ok') return redirectMsg(ctx.res, url(c.id, r.id), note ? `Ausgeführt – Hinweis: ${note}` : 'Ausgeführt – alle Schritte erledigt.');
  redirectMsg(ctx.res, url(c.id, r.id), `Fehler beim Ausführen: ${note}`, 'err');
}

function ruleDelete(ctx) {
  const { r, c } = ruleOf(ctx);
  if (!r) return redirectMsg(ctx.res, '/admin/automationen', 'Workflow nicht gefunden', 'err');
  run('DELETE FROM rules WHERE id = ?', r.id);
  redirectMsg(ctx.res, url(c.id), 'Workflow gelöscht');
}
