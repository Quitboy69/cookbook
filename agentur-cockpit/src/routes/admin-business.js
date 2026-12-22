// Admin: Leistungskatalog, Angebote, Anfragen, Aufgaben & IT-Inventar, Automationen, CSV-Exporte.
import { REAL_CLIENTS, all, get, insertRow, logEvent, run, updateRow } from '../db.js';
import { addDays, diffDays, formatDateDE, formatTimestampDE, isDateString, today } from '../lib/dates.js';
import { html, money, parseMoney, raw, textToHtml } from '../lib/html.js';
import { int, redirectMsg, send, sendHtml, str } from '../lib/http.js';
import { WORKFLOWS, formatDuration, modeLabel, recentExecutions, systemOverview, webhookUrls, workflowStats } from '../services/automations.js';
import { AREAS, BILLING, QUOTE_STATUS, acceptQuote, createQuote, ensureDefaultProducts, formatValidUntil, products, quoteItems, quoteRecipient, quoteToken, quoteTotals } from '../services/catalog.js';
import { INQUIRY_CATEGORIES, INQUIRY_STATUS, listInquiries } from '../services/inquiries.js';
import { mailConfigured, sendMail } from '../services/notify.js';
import { TASK_AREAS, TASK_PRIORITY, TASK_STATUS, TASK_TEMPLATES, applyTemplate, createTask, listTasks } from '../services/tasks.js';
import { config } from '../config.js';
import { german, inGerman, t as say } from '../lib/i18n.js';
import { sourceLabel } from '../lib/sources.js';
import { getSettings, smallBusinessNote, teamMembers } from '../settings.js';
import { letterHead, recipientBlock, signature } from '../views/letter.js';
import { csrfField, empty, input, page, postButton, select, textarea } from '../views/layout.js';

export function registerBusiness(r) {
  r.get('/admin/leistungen', catalogPage);
  r.post('/admin/leistungen', catalogCreate);
  r.post('/admin/leistungen/:id', catalogUpdate);
  r.get('/admin/angebote', quotesPage);
  r.get('/admin/angebote/neu', quoteForm);
  r.post('/admin/angebote/neu', quoteCreate);
  r.get('/admin/angebote/:id', quoteView);
  r.post('/admin/angebote/:id/status', quoteStatus);
  r.post('/admin/angebote/:id/senden', quoteSend);
  r.post('/admin/angebote/:id/annehmen', quoteAccept);
  r.post('/admin/angebote/:id/loeschen', quoteDelete);
  r.get('/admin/anfragen', inquiriesPage);
  r.post('/admin/anfragen/:id', inquiryUpdate);
  r.get('/admin/aufgaben', tasksPage);
  r.post('/admin/aufgaben', taskCreate);
  r.post('/admin/aufgaben/vorlage', taskTemplate);
  r.post('/admin/aufgaben/:id', taskUpdate);
  r.post('/admin/it-inventar', assetCreate);
  r.post('/admin/it-inventar/:id/loeschen', assetDelete);
  r.get('/admin/automationen/system', automationsPage);
  r.get('/admin/export/:what', exportCsv);
}

const clientOptions = (emptyLabel = '– ohne Kunde –') => [['', emptyLabel], ...all(`SELECT id, name FROM clients WHERE id IN ${REAL_CLIENTS} ORDER BY name COLLATE NOCASE`).map((c) => [c.id, c.name])];
const backTo = (ctx, fallback) => {
  const b = str(ctx.body?.back, 300);
  return b.startsWith('/admin') && !b.startsWith('//') ? b : fallback;
};

// ---------------------------------------------------------------------------
// Leistungskatalog
// ---------------------------------------------------------------------------
function catalogPage(ctx) {
  ensureDefaultProducts();
  const list = products();
  const byArea = {};
  for (const p of list) (byArea[p.area] ||= []).push(p);
  const body = html`<p class="muted">Deine Pakete aus dem Businessplan. Sie erscheinen in Angeboten, bei Kunden („Pakete“) und auf deiner Agentur-Website. Preise frei änderbar.</p>
  ${Object.entries(AREAS).map(([area, label]) =>
    byArea[area]
      ? html`<section class="card"><h2>${label}</h2><div class="table-wrap"><table class="table compact"><thead><tr><th>Name</th><th>Abrechnung</th><th>Preis €</th><th>Beiträge/Monat</th><th>Beschreibung</th><th>Aktiv</th><th></th></tr></thead><tbody>
        ${byArea[area].map((p) => {
          const f = raw(`form="pf${p.id}"`);
          return html`<tr>
          <td><input ${f} name="name" value="${p.name}" required></td>
          <td><select ${f} name="billing">${Object.entries(BILLING).map(([k, l]) => html`<option value="${k}" ${k === p.billing ? raw('selected') : ''}>${l}</option>`)}</select></td>
          <td><input ${f} name="price" value="${money(p.price_cents, { withSymbol: false })}" size="8"></td>
          <td>${area === 'social' ? html`<input ${f} name="quota" type="number" min="0" value="${p.quota ?? ''}" style="width:4.5rem">` : html`<input ${f} type="hidden" name="quota" value="">–`}</td>
          <td><textarea ${f} name="description" rows="2">${p.description || ''}</textarea>${p.hint ? html`<small class="muted">Intern: ${p.hint}</small>` : ''}</td>
          <td><input ${f} type="checkbox" name="active" value="1" ${p.active ? raw('checked') : ''}></td>
          <td><form id="pf${p.id}" method="post" action="/admin/leistungen/${p.id}">${csrfField(ctx)}<button class="btn small">Speichern</button></form></td></tr>`;
        })}
      </tbody></table></div></section>`
      : '',
  )}
  <section class="card"><h2>Neue Leistung</h2>
    <form method="post" action="/admin/leistungen" class="form">${csrfField(ctx)}
      <div class="row">${select('Bereich', 'area', AREAS, 'automation')}${select('Abrechnung', 'billing', BILLING, 'monatlich')}</div>
      <div class="row">${input('Name', 'name', '', { required: true })}${input('Preis (€)', 'price', '', { required: true, placeholder: '99' })}</div>
      ${input('Beiträge pro Monat (nur Social Media)', 'quota', '', { type: 'number' })}
      ${textarea('Beschreibung', 'description', '', { rows: 2 })}
      <button class="btn primary">Anlegen</button></form></section>`;
  sendHtml(ctx.res, page(ctx, { title: 'Leistungen & Preise', active: 'leistungen', body }));
}

function productData(b) {
  const price = parseMoney(b.price);
  return {
    name: str(b.name, 160),
    billing: BILLING[b.billing] ? b.billing : 'monatlich',
    price_cents: price === null ? 0 : Math.max(0, price),
    description: str(b.description, 1000),
    quota: b.quota === '' || b.quota === undefined ? null : int(b.quota, 0, { min: 0, max: 999 }),
  };
}

function catalogCreate(ctx) {
  const d = productData(ctx.body);
  if (!d.name) return redirectMsg(ctx.res, '/admin/leistungen', 'Name fehlt', 'err');
  insertRow('products', { ...d, area: AREAS[ctx.body.area] ? ctx.body.area : 'sonstiges', sort: 999 });
  redirectMsg(ctx.res, '/admin/leistungen', 'Leistung angelegt');
}

function catalogUpdate(ctx) {
  const d = productData(ctx.body);
  if (!d.name) return redirectMsg(ctx.res, '/admin/leistungen', 'Name fehlt', 'err');
  updateRow('products', Number(ctx.params.id), { ...d, active: ctx.body.active === '1' ? 1 : 0 }, ['name', 'billing', 'price_cents', 'description', 'quota', 'active']);
  redirectMsg(ctx.res, '/admin/leistungen', 'Gespeichert');
}

// ---------------------------------------------------------------------------
// Angebote
// ---------------------------------------------------------------------------
function quotesPage(ctx) {
  const list = all(
    `SELECT q.*, COALESCE(c.name, l.name) AS recipient FROM quotes q LEFT JOIN clients c ON c.id = q.client_id LEFT JOIN leads l ON l.id = q.lead_id ORDER BY q.id DESC LIMIT 300`,
  );
  const sum = (status) => list.filter((q) => q.status === status).reduce((n, q) => {
    const t = quoteTotals(quoteItems(q));
    return n + t.once + t.monthly * 12;
  }, 0);
  const body = html`<section class="kpis">
    <div class="kpi"><span>Offene Angebote</span><strong>${list.filter((q) => ['entwurf', 'gesendet'].includes(q.status)).length}</strong><small>Wert (1. Jahr) ${money(sum('gesendet') + sum('entwurf'))}</small></div>
    <div class="kpi"><span>Angenommen</span><strong>${list.filter((q) => q.status === 'angenommen').length}</strong><small>Wert (1. Jahr) ${money(sum('angenommen'))}</small></div>
    <div class="kpi"><span>Abschlussquote</span><strong>${(() => {
      const decided = list.filter((q) => ['angenommen', 'abgelehnt'].includes(q.status)).length;
      return decided ? `${Math.round((list.filter((q) => q.status === 'angenommen').length / decided) * 100)} %` : '–';
    })()}</strong><small>angenommen / entschieden</small></div></section>
  <section class="card">${list.length
    ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Nr.</th><th>Empfänger</th><th>Titel</th><th>Einmalig</th><th>Monatlich</th><th>Status</th><th>Gültig bis</th></tr></thead><tbody>
      ${list.map((q) => {
        const t = quoteTotals(quoteItems(q));
        return html`<tr><td><a href="/admin/angebote/${q.id}">${q.number}</a></td><td>${q.recipient || '–'}</td><td>${q.title}</td><td>${money(t.once)}</td><td>${money(t.monthly)}</td>
          <td><span class="badge q-${q.status}">${QUOTE_STATUS[q.status]}</span></td><td>${formatValidUntil(q)}</td></tr>`;
      })}</tbody></table></div>`
    : empty('Noch keine Angebote. Erstelle eins aus einem Lead („Angebot erstellen“) oder hier oben.')}</section>`;
  sendHtml(ctx.res, page(ctx, { title: 'Angebote', active: 'angebote', body, actions: html`<a class="btn primary" href="/admin/angebote/neu">+ Neues Angebot</a>` }));
}

function quoteForm(ctx) {
  const leadId = int(ctx.query.get('lead'), 0);
  const clientId = int(ctx.query.get('kunde'), 0);
  const lead = leadId ? get('SELECT * FROM leads WHERE id = ?', leadId) : null;
  const client = clientId ? get('SELECT * FROM clients WHERE id = ?', clientId) : null;
  const list = products({ onlyActive: true });
  const preselect = new Set(String(ctx.query.get('pakete') || '').split(',').map(Number).filter(Boolean));
  const recipient = lead || client;
  const leads = all("SELECT id, name, city FROM leads WHERE client_id IS NULL AND status NOT IN ('verloren') ORDER BY updated_at DESC LIMIT 300");
  const body = html`<form method="post" action="/admin/angebote/neu" class="form">${csrfField(ctx)}
  <section class="card"><h2>Empfänger</h2>
    ${recipient
      ? html`<p><strong>${recipient.name}</strong> ${lead ? '(Lead)' : '(Kunde)'}</p><input type="hidden" name="${lead ? 'lead_id' : 'client_id'}" value="${recipient.id}">`
      : html`<div class="row">${select('Kunde', 'client_id', clientOptions(), '')}
        ${select('… oder Lead', 'lead_id', [['', '–'], ...leads.map((l) => [l.id, `${l.name}${l.city ? ` (${l.city})` : ''}`])], '')}</div>`}
    ${input('Titel', 'title', recipient ? `Angebot für ${recipient.name}` : 'Angebot', { required: true })}
    ${textarea('Einleitung', 'intro', german(`vielen Dank für das nette Gespräch. Wie besprochen erhalten Sie unser Angebot. Monatliche Leistungen sind monatlich kündbar – Sie gehen kein Risiko ein.`), { rows: 3 })}
  </section>
  <section class="card"><h2>Positionen aus dem Katalog</h2>
    <div class="table-wrap"><table class="table compact"><thead><tr><th></th><th>Leistung</th><th>Abrechnung</th><th>Preis €</th><th>Menge</th></tr></thead><tbody>
    ${list.map((p) => html`<tr><td><input type="checkbox" name="p_${p.id}" value="1" ${preselect.has(p.id) ? raw('checked') : ''}></td><td><strong>${p.name}</strong><br><small class="muted">${AREAS[p.area]}</small></td><td>${BILLING[p.billing]}</td>
      <td><input name="price_${p.id}" value="${money(p.price_cents, { withSymbol: false })}" size="8"></td><td><input name="qty_${p.id}" type="number" min="1" max="999" value="1" style="width:4.5rem"></td></tr>`)}
    </tbody></table></div>
    <h3>Freie Positionen</h3>
    ${[1, 2, 3].map((n) => html`<div class="row4">${input('Bezeichnung', `free_name_${n}`, '')}${select('Abrechnung', `free_billing_${n}`, BILLING, 'einmalig')}${input('Preis (€)', `free_price_${n}`, '')}${input('Menge', `free_qty_${n}`, '1', { type: 'number' })}</div>`)}
    <button class="btn primary">Angebot erstellen</button>
  </section></form>`;
  sendHtml(ctx.res, page(ctx, { title: 'Neues Angebot', active: 'angebote', body }));
}

function quoteCreate(ctx) {
  const b = ctx.body;
  const items = [];
  for (const p of products({ onlyActive: true })) {
    if (b[`p_${p.id}`] !== '1') continue;
    const price = parseMoney(b[`price_${p.id}`]);
    items.push({ product_id: p.id, area: p.area, name: p.name, description: p.description || '', billing: p.billing, price_cents: price ?? p.price_cents, qty: int(b[`qty_${p.id}`], 1, { min: 1, max: 999 }), quota: p.quota ?? null });
  }
  for (const n of [1, 2, 3]) {
    const name = str(b[`free_name_${n}`], 200);
    const price = parseMoney(b[`free_price_${n}`]);
    if (name && price !== null) items.push({ product_id: null, area: 'sonstiges', name, description: '', billing: BILLING[b[`free_billing_${n}`]] ? b[`free_billing_${n}`] : 'einmalig', price_cents: price, qty: int(b[`free_qty_${n}`], 1, { min: 1, max: 999 }) });
  }
  if (!items.length) return redirectMsg(ctx.res, '/admin/angebote/neu', 'Bitte mindestens eine Position wählen', 'err');
  const clientId = int(b.client_id, 0) || null;
  const leadId = clientId ? null : int(b.lead_id, 0) || null;
  if (!clientId && !leadId) return redirectMsg(ctx.res, '/admin/angebote/neu', 'Bitte Kunde oder Lead wählen', 'err');
  const id = createQuote({ clientId, leadId, title: str(b.title, 200) || 'Angebot', intro: str(b.intro, 3000), items });
  logEvent('angebot', `Angebot erstellt: ${str(b.title, 200)}`, { clientId, leadId });
  redirectMsg(ctx.res, `/admin/angebote/${id}`, 'Angebot erstellt – jetzt drucken/als PDF speichern oder per E-Mail senden.');
}

function loadQuote(ctx) {
  return get('SELECT * FROM quotes WHERE id = ?', Number(ctx.params.id));
}

function quoteText(q, rec, s) {
  const items = quoteItems(q);
  const t = quoteTotals(items);
  return `${q.title}\nAngebotsnummer: ${q.number}\n\nGuten Tag${rec?.contact_person ? ` ${rec.contact_person}` : ''},\n\n${q.intro || ''}\n\n${items
    .map((i) => `- ${i.name}${i.qty > 1 ? ` (${i.qty}×)` : ''}: ${money(i.price_cents * (i.qty || 1))} ${BILLING[i.billing]}`)
    .join('\n')}\n\nEinmalig: ${money(t.once)}\nMonatlich: ${money(t.monthly)}\n${s.small_business === '1' ? smallBusinessNote(s) : 'Alle Preise zzgl. USt.'}\n\nGültig bis ${formatValidUntil(q)}. Zur Annahme genügt eine kurze Antwort auf diese E-Mail.\n\nFreundliche Grüße\n${s.owner_name || s.agency_name}\n${s.agency_name}${s.agency_phone ? `\n${s.agency_phone}` : ''}`;
}

function quoteView(ctx) {
  const q = loadQuote(ctx);
  if (!q) return redirectMsg(ctx.res, '/admin/angebote', 'Angebot nicht gefunden', 'err');
  const s = getSettings();
  const rec = quoteRecipient(q) || {};
  const items = quoteItems(q);
  const t = quoteTotals(items);
  const small = s.small_business === '1';
  const out = html`<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>Angebot ${q.number}</title><link rel="stylesheet" href="/assets/report.css"></head><body>
<div class="noprint bar"><button onclick="window.print()">Drucken / als PDF speichern</button> <a href="/admin/angebote">← Angebote</a>
  <span style="color:#cfd3e6">Status: ${QUOTE_STATUS[q.status]}</span>
  ${q.status !== 'angenommen'
    ? html`<a href="/angebot/${quoteToken(q.id)}" target="_blank">Online unterschreiben</a>
      <form method="post" action="/admin/angebote/${q.id}/senden" style="display:inline">${csrfField(ctx)}<button>${mailConfigured() && rec.email ? 'Per E-Mail senden' : 'Als gesendet markieren'}</button></form>
      <form method="post" action="/admin/angebote/${q.id}/annehmen" style="display:inline" onsubmit="return confirm('Angebot annehmen? Monatliche Positionen kommen ins Abo, einmalige werden als offene Rechnung erstellt.')">${csrfField(ctx)}<button style="background:#0f8a5f">✓ Angenommen</button></form>
      <form method="post" action="/admin/angebote/${q.id}/status" style="display:inline">${csrfField(ctx)}<input type="hidden" name="status" value="abgelehnt"><button style="background:#6b7185">Abgelehnt</button></form>`
    : html`<a href="/admin/kunden/${q.client_id}">→ zum Kunden</a>`}
  <form method="post" action="/admin/angebote/${q.id}/loeschen" style="display:inline" onsubmit="return confirm('Angebot löschen?')">${csrfField(ctx)}<button style="background:#c0392b">Löschen</button></form>
</div>
${ctx.query.get('ok') ? html`<p class="noprint" style="text-align:center;background:#e3f6ee;margin:0;padding:.5rem">${ctx.query.get('ok')}</p>` : ''}
${ctx.query.get('err') ? html`<p class="noprint" style="text-align:center;background:#fde8e8;margin:0;padding:.5rem">${ctx.query.get('err')}</p>` : ''}
${inGerman(() => html`<article class="invoice" lang="de">
  ${letterHead(s)}
  ${recipientBlock(rec)}
  <table class="meta"><tr><td>Angebotsnummer</td><td><strong>${q.number}</strong></td></tr><tr><td>Datum</td><td>${formatDateDE(q.created_at)}</td></tr><tr><td>Gültig bis</td><td>${formatValidUntil(q)}</td></tr></table>
  <h1>${q.title}</h1>
  ${q.intro ? html`<p>Guten Tag${rec.contact_person ? ` ${rec.contact_person}` : ''},</p>${textToHtml(q.intro)}` : ''}
  <table class="items"><thead><tr><th>Leistung</th><th class="num">Menge</th><th class="nowrap">Abrechnung</th><th class="right">Betrag</th></tr></thead><tbody>
    ${items.map((i) => html`<tr><td><strong>${i.name}</strong>${i.description ? html`<br><small>${i.description}</small>` : ''}</td><td class="num">${i.qty || 1}</td><td class="nowrap">${BILLING[i.billing]}</td><td class="right">${money(i.price_cents * (i.qty || 1))}</td></tr>`)}
  </tbody><tfoot>
    ${t.once || !t.monthly ? html`<tr class="total"><td colspan="3">Einmalig</td><td class="right">${money(t.once)}</td></tr>` : ''}
    ${t.monthly ? html`<tr class="total"><td colspan="3">Monatlich (monatlich kündbar)</td><td class="right">${money(t.monthly)}</td></tr>` : ''}
  </tfoot></table>
  <p>${small ? smallBusinessNote(s) : 'Alle Preise zuzüglich der gesetzlichen Umsatzsteuer.'}</p>
  ${q.signature
    ? html`<p>Angenommen und unterschrieben:</p><p>${signature(q)}<small>${formatDateDE(q.signed_at)}, ${q.signed_name}, ${rec.name || ''}</small></p>`
    : html`<p>Zur Annahme genügt eine kurze Antwort per E-Mail oder Ihre Unterschrift:</p>
  <p style="margin-top:2.5rem">______________________________<br><small>Datum, Unterschrift ${rec.name || ''}</small></p>`}
  <footer class="inv-foot"><div>${s.agency_name}<br>${s.owner_name}</div><div>${s.tax_number ? html`Steuernr.: ${s.tax_number}<br>` : ''}${s.vat_id ? html`USt-IdNr.: ${s.vat_id}` : ''}</div><div>${s.bank_name}<br>${s.iban ? html`IBAN: ${s.iban}` : ''}</div></footer>
</article>`)}</body></html>`;
  sendHtml(ctx.res, out);
}

function quoteStatus(ctx) {
  const q = loadQuote(ctx);
  if (!q) return redirectMsg(ctx.res, '/admin/angebote', 'Nicht gefunden', 'err');
  const status = str(ctx.body.status);
  if (!QUOTE_STATUS[status] || status === 'angenommen') return redirectMsg(ctx.res, `/admin/angebote/${q.id}`, 'Ungültiger Status', 'err');
  run("UPDATE quotes SET status = ?, decided_at = CASE WHEN ? = 'abgelehnt' THEN datetime('now') ELSE decided_at END WHERE id = ?", status, status, q.id);
  if (status === 'abgelehnt' && q.lead_id) run("UPDATE leads SET status = 'verloren', updated_at = datetime('now') WHERE id = ? AND client_id IS NULL", q.lead_id);
  redirectMsg(ctx.res, `/admin/angebote/${q.id}`, say`Status: ${QUOTE_STATUS[status]}`);
}

async function quoteSend(ctx) {
  const q = loadQuote(ctx);
  if (!q) return redirectMsg(ctx.res, '/admin/angebote', 'Nicht gefunden', 'err');
  const rec = quoteRecipient(q);
  const s = getSettings();
  let msg = 'Als gesendet markiert. Tipp: Drucken → „Als PDF speichern“ und per E-Mail/WhatsApp schicken.';
  if (mailConfigured() && rec?.email) {
    try {
      await sendMail({ to: rec.email, subject: `${q.title} (${q.number})`, text: inGerman(() => quoteText(q, rec, s)), replyTo: s.agency_email || undefined });
      msg = `Angebot an ${rec.email} gesendet.`;
    } catch (err) {
      return redirectMsg(ctx.res, `/admin/angebote/${q.id}`, `E-Mail fehlgeschlagen: ${err.message}`, 'err');
    }
  }
  run("UPDATE quotes SET status = 'gesendet' WHERE id = ? AND status = 'entwurf'", q.id);
  if (q.lead_id) run("UPDATE leads SET status = CASE WHEN status IN ('neu','analysiert','kontaktiert') THEN 'interessiert' ELSE status END, updated_at = datetime('now') WHERE id = ?", q.lead_id);
  redirectMsg(ctx.res, `/admin/angebote/${q.id}`, msg);
}

function quoteAccept(ctx) {
  const q = loadQuote(ctx);
  if (!q) return redirectMsg(ctx.res, '/admin/angebote', 'Nicht gefunden', 'err');
  try {
    const { clientId, invoiceId } = acceptQuote(q.id);
    redirectMsg(ctx.res, `/admin/kunden/${clientId}#pakete`, `Angebot angenommen 🎉 Pakete gebucht${invoiceId ? ', Rechnung für Einmalleistungen erstellt (offen)' : ''}.`);
  } catch (err) {
    redirectMsg(ctx.res, `/admin/angebote/${q.id}`, err.message, 'err');
  }
}

function quoteDelete(ctx) {
  run('DELETE FROM quotes WHERE id = ?', Number(ctx.params.id));
  redirectMsg(ctx.res, '/admin/angebote', 'Angebot gelöscht');
}

// ---------------------------------------------------------------------------
// Anfragen (alle Kunden)
// ---------------------------------------------------------------------------
function inquiriesPage(ctx) {
  const status = INQUIRY_STATUS[ctx.query.get('status')] ? ctx.query.get('status') : '';
  const clientId = int(ctx.query.get('kunde'), 0) || null;
  const list = listInquiries({ clientId, status });
  const counts = get(`SELECT COUNT(*) AS n, SUM(status='neu') AS neu, SUM(urgent=1 AND status!='erledigt') AS dringend, SUM(substr(created_at,1,7)=?) AS monat FROM inquiries WHERE client_id IN ${REAL_CLIENTS}`, today().slice(0, 7));
  const byCat = all(`SELECT category, COUNT(*) AS n FROM inquiries WHERE created_at >= datetime('now','-30 days') AND client_id IN ${REAL_CLIENTS} GROUP BY category ORDER BY n DESC`);
  const body = html`<section class="kpis">
    <div class="kpi"><span>Neu</span><strong>${counts.neu || 0}</strong></div>
    <div class="kpi ${counts.dringend ? 'warn' : ''}"><span>Dringend offen</span><strong>${counts.dringend || 0}</strong></div>
    <div class="kpi"><span>Diesen Monat</span><strong>${counts.monat || 0}</strong></div>
    <div class="kpi"><span>Kategorien (30 Tage)</span><small>${byCat.length ? byCat.map((c) => `${say(INQUIRY_CATEGORIES[c.category]?.label || c.category)}: ${c.n}`).join(' · ') : '–'}</small></div></section>
  <form class="filters" method="get">${select('Status', 'status', { '': 'Alle', ...INQUIRY_STATUS }, status)}${select('Kunde', 'kunde', clientOptions('Alle Kunden'), clientId || '')}<button class="btn">Filtern</button>
    <a class="btn" href="/admin/export/anfragen.csv">CSV-Export</a></form>
  <section class="card">${list.length
    ? list.map(
        (i) => html`<article class="inq ${i.status} ${i.urgent ? 'urgent' : ''}">
      <header><strong>${i.name}</strong> → <a href="/admin/kunden/${i.client_id}">${i.client_name}</a> · <span class="badge">${INQUIRY_CATEGORIES[i.category]?.label || i.category}</span>${i.urgent ? html` <span class="badge s-gekuendigt">dringend</span>` : ''}
        <small class="muted">${formatTimestampDE(i.created_at)} · ${sourceLabel(i.source)} · ${INQUIRY_STATUS[i.status]}</small></header>
      <p>${i.message}</p><p class="small">${i.phone || ''} ${i.email || ''}</p>
      ${i.reply_draft ? html`<details><summary>Antwortentwurf</summary><pre class="draft">${i.reply_draft}</pre></details>` : ''}
      <div class="actions">${Object.entries(INQUIRY_STATUS)
        .filter(([k]) => k !== i.status)
        .map(([k, l]) => postButton(ctx, `/admin/anfragen/${i.id}`, l, { cls: 'btn small', fields: { status: k, back: ctx.req.url } }))}
        ${postButton(ctx, `/admin/aufgaben`, '→ Aufgabe', { cls: 'btn small', fields: { client_id: i.client_id, area: 'allgemein', title: say`Anfrage von ${i.name} bearbeiten`, details: i.message, back: ctx.req.url } })}</div>
    </article>`,
      )
    : empty('Noch keine Anfragen. Sie kommen über die Kunden-Websites, das Website-Widget oder Webhooks (siehe Automationen).')}</section>`;
  sendHtml(ctx.res, page(ctx, { title: 'Anfragen', active: 'anfragen', body }));
}

function inquiryUpdate(ctx) {
  const status = str(ctx.body.status);
  if (INQUIRY_STATUS[status]) run('UPDATE inquiries SET status = ? WHERE id = ?', status, Number(ctx.params.id));
  redirectMsg(ctx.res, backTo(ctx, '/admin/anfragen'), 'Gespeichert');
}

// ---------------------------------------------------------------------------
// Aufgaben & IT-Inventar
// ---------------------------------------------------------------------------
function tasksPage(ctx) {
  const status = ctx.query.get('status') ?? 'offen-in_arbeit';
  const area = TASK_AREAS[ctx.query.get('bereich')] ? ctx.query.get('bereich') : '';
  const assignee = str(ctx.query.get('wer'), 60);
  const clientId = int(ctx.query.get('kunde'), 0) || null;
  const team = teamMembers();
  const list = listTasks({ clientId, status, area, assignee });
  const t = today();
  const counts = get("SELECT SUM(status='offen') AS offen, SUM(status='in_arbeit') AS arbeit, SUM(status='erledigt') AS erledigt, SUM(status!='erledigt' AND due_date < ?) AS ueber FROM tasks", t);
  const total = (counts.offen || 0) + (counts.arbeit || 0) + (counts.erledigt || 0);
  const assets = all('SELECT a.*, c.name AS client_name FROM it_assets a LEFT JOIN clients c ON c.id = a.client_id ORDER BY a.expires_on IS NULL, a.expires_on, a.id');
  const teamOpts = { '': '– niemand –', ...Object.fromEntries(team.map((m) => [m, m])) };
  const body = html`<section class="kpis">
    <div class="kpi"><span>Offen</span><strong>${counts.offen || 0}</strong></div>
    <div class="kpi"><span>In Arbeit</span><strong>${counts.arbeit || 0}</strong></div>
    <div class="kpi ${counts.ueber ? 'warn' : ''}"><span>Überfällig</span><strong>${counts.ueber || 0}</strong></div>
    <div class="kpi"><span>Erledigt</span><strong>${total ? Math.round(((counts.erledigt || 0) / total) * 100) : 0} %</strong><small>${counts.erledigt || 0} von ${total}</small></div></section>
  <form class="filters" method="get">
    ${select('Status', 'status', { 'offen-in_arbeit': 'Offen & in Arbeit', '': 'Alle', ...TASK_STATUS }, status)}
    ${select('Bereich', 'bereich', { '': 'Alle', ...TASK_AREAS }, area)}
    ${team.length ? select('Wer', 'wer', { '': 'Alle', ...Object.fromEntries(team.map((m) => [m, m])) }, assignee) : ''}
    ${select('Kunde', 'kunde', clientOptions('Alle Kunden'), clientId || '')}<button class="btn">Filtern</button></form>
  <section class="card">${list.length
    ? html`<div class="table-wrap"><table class="table compact"><thead><tr><th>Aufgabe</th><th>Bereich</th><th>Kunde</th><th>Priorität</th><th>Wer</th><th>Fällig</th><th>Status</th></tr></thead><tbody>
      ${list.map((x) => html`<tr class="${x.status === 'erledigt' ? 'cancelled' : ''} ${x.status !== 'erledigt' && x.due_date && x.due_date < t ? 'overdue' : ''}">
        <td><strong>${x.title}</strong>${x.details ? html`<br><small class="muted">${x.details.length > 240 ? x.details.slice(0, 237) + '…' : x.details}</small>` : ''}</td>
        <td><small>${TASK_AREAS[x.area] || x.area}</small></td><td>${x.client_id ? html`<a href="/admin/kunden/${x.client_id}">${x.client_name}</a>` : html`<small class="muted">Agentur</small>`}</td>
        <td><span class="prio p-${x.priority}">${TASK_PRIORITY[x.priority] || x.priority}</span></td><td><small>${x.assignee || '–'}</small></td>
        <td>${x.due_date ? formatDateDE(x.due_date) : '–'}</td>
        <td><form method="post" action="/admin/aufgaben/${x.id}" class="inline">${csrfField(ctx)}<input type="hidden" name="back" value="${ctx.req.url}">
          <select name="status" onchange="this.form.submit()">${Object.entries(TASK_STATUS).map(([k, l]) => html`<option value="${k}" ${k === x.status ? raw('selected') : ''}>${l}</option>`)}</select>
          <noscript><button class="btn small">OK</button></noscript></form></td></tr>`)}
    </tbody></table></div>`
    : empty('Keine Aufgaben in dieser Ansicht.')}</section>
  <div class="grid2">
    <section class="card"><h2>Neue Aufgabe / Ticket</h2>
      <form method="post" action="/admin/aufgaben" class="form">${csrfField(ctx)}
        ${input('Titel', 'title', '', { required: true })}
        <div class="row">${select('Kunde', 'client_id', clientOptions(), clientId || '')}${select('Bereich', 'area', TASK_AREAS, area || 'allgemein')}</div>
        <div class="row">${select('Priorität', 'priority', TASK_PRIORITY, 'normal')}${team.length ? select('Wer', 'assignee', teamOpts, '') : ''}${input('Fällig am', 'due_date', '', { type: 'date' })}</div>
        ${textarea('Details', 'details', '', { rows: 3 })}
        <button class="btn primary">Anlegen</button></form></section>
    <section class="card"><h2>Checklisten-Vorlagen</h2>
      <form method="post" action="/admin/aufgaben/vorlage" class="form">${csrfField(ctx)}
        ${select('Vorlage', 'template', Object.fromEntries(Object.entries(TASK_TEMPLATES).map(([k, v]) => [k, say`${v.label} (${v.items.length} Schritte)`])), 'startplan')}
        <div class="row">${select('Kunde', 'client_id', clientOptions(), '')}${input('Fällig am', 'due_date', addDays(t, 7), { type: 'date' })}</div>
        ${team.length ? select('Wer', 'assignee', teamOpts, '') : ''}
        <p class="muted small">„Gründung“ und „30-Tage-Startplan“ sind Agentur-Aufgaben aus dem Businessplan (Fälligkeiten werden automatisch verteilt).</p>
        <button class="btn">Checkliste anlegen</button></form>
      ${team.length ? '' : html`<p class="muted small">Tipp: Teammitglieder unter <a href="/admin/einstellungen#team">Einstellungen</a> eintragen, dann lassen sich Aufgaben verteilen.</p>`}
    </section>
  </div>
  <section class="card" id="inventar"><h2>IT-Inventar der Kunden (Geräte, Lizenzen, Domains)</h2>
    ${assets.length
      ? html`<table class="table compact"><thead><tr><th>Kunde</th><th>Art</th><th>Name</th><th>Details</th><th>Läuft ab</th><th></th></tr></thead><tbody>
        ${assets.map((a) => {
          const left = a.expires_on ? diffDays(a.expires_on, t) : null;
          return html`<tr class="${left !== null && left < 30 ? 'overdue' : ''}"><td>${a.client_name ? html`<a href="/admin/kunden/${a.client_id}">${a.client_name}</a>` : 'Agentur'}</td><td>${ASSET_KINDS[a.kind] || a.kind}</td><td>${a.name}</td><td><small>${a.details || ''}</small></td>
            <td>${a.expires_on ? html`${formatDateDE(a.expires_on)}${left !== null && left < 30 ? html` <strong>(${left < 0 ? 'abgelaufen' : say`in ${left} T.`})</strong>` : ''}` : '–'}</td>
            <td>${postButton(ctx, `/admin/it-inventar/${a.id}/loeschen`, '✕', { cls: 'btn small danger', confirm: 'Eintrag löschen?' })}</td></tr>`;
        })}</tbody></table>`
      : empty('Noch nichts erfasst. Trage z. B. Microsoft-365-Lizenzen, Domains, Router oder Backups ein – Ablaufdaten werden 30 Tage vorher markiert.')}
    <form method="post" action="/admin/it-inventar" class="form box">${csrfField(ctx)}<input type="hidden" name="back" value="/admin/aufgaben#inventar">
      <div class="row4">${select('Kunde', 'client_id', clientOptions('– Kunde wählen –'), clientId || '', { required: true })}${select('Art', 'kind', ASSET_KINDS, 'lizenz')}${input('Name', 'name', '', { required: true, placeholder: 'Microsoft 365 Business Basic' })}${input('Läuft ab', 'expires_on', '', { type: 'date' })}</div>
      ${input('Details (keine Passwörter!)', 'details', '', { placeholder: '3 Lizenzen, Admin: chef@…' })}
      <button class="btn">Hinzufügen</button></form>
  </section>`;
  sendHtml(ctx.res, page(ctx, { title: 'Aufgaben & IT-Service', active: 'aufgaben', body, actions: html`<a class="btn" href="/admin/export/aufgaben.csv" title="Für Excel / Google Sheets">CSV</a>` }));
}

export const ASSET_KINDS = { geraet: 'Gerät', lizenz: 'Lizenz / Abo', domain: 'Domain', backup: 'Backup', netzwerk: 'Netzwerk', konto: 'Konto' };

function taskCreate(ctx) {
  const b = ctx.body;
  const title = str(b.title, 200);
  const back = backTo(ctx, '/admin/aufgaben');
  if (!title) return redirectMsg(ctx.res, back, 'Titel fehlt', 'err');
  createTask({
    clientId: int(b.client_id, 0) || null,
    area: str(b.area, 30),
    title,
    details: str(b.details, 4000),
    dueDate: isDateString(b.due_date) ? b.due_date : null,
    priority: str(b.priority, 10),
    assignee: teamMembers().includes(str(b.assignee, 60)) ? str(b.assignee, 60) : null,
  });
  redirectMsg(ctx.res, back, 'Aufgabe angelegt');
}

function taskTemplate(ctx) {
  const b = ctx.body;
  try {
    const n = applyTemplate(str(b.template, 30), int(b.client_id, 0) || null, isDateString(b.due_date) ? b.due_date : null, {
      assignee: teamMembers().includes(str(b.assignee, 60)) ? str(b.assignee, 60) : null,
    });
    redirectMsg(ctx.res, backTo(ctx, '/admin/aufgaben'), `${n} Aufgaben angelegt`);
  } catch (err) {
    redirectMsg(ctx.res, '/admin/aufgaben', err.message, 'err');
  }
}

function taskUpdate(ctx) {
  const status = str(ctx.body.status);
  const id = Number(ctx.params.id);
  if (TASK_STATUS[status]) run("UPDATE tasks SET status = ?, done_at = CASE WHEN ? = 'erledigt' THEN datetime('now') ELSE NULL END WHERE id = ?", status, status, id);
  redirectMsg(ctx.res, backTo(ctx, '/admin/aufgaben'), 'Gespeichert');
}

function assetCreate(ctx) {
  const b = ctx.body;
  const name = str(b.name, 200);
  const back = backTo(ctx, '/admin/aufgaben#inventar');
  if (!name) return redirectMsg(ctx.res, back, 'Name fehlt', 'err');
  const clientId = int(b.client_id, 0);
  if (!clientId || !get('SELECT id FROM clients WHERE id = ?', clientId)) return redirectMsg(ctx.res, back, 'Bitte den Kunden wählen, zu dem Gerät oder Lizenz gehört.', 'err');
  insertRow('it_assets', {
    client_id: clientId,
    kind: ASSET_KINDS[b.kind] ? b.kind : 'geraet',
    name,
    details: str(b.details, 1000),
    expires_on: isDateString(b.expires_on) ? b.expires_on : null,
  });
  redirectMsg(ctx.res, back, 'Gespeichert');
}

function assetDelete(ctx) {
  run('DELETE FROM it_assets WHERE id = ?', Number(ctx.params.id));
  redirectMsg(ctx.res, backTo(ctx, '/admin/aufgaben#inventar'), 'Gelöscht');
}

// ---------------------------------------------------------------------------
// Automationen (wie n8n: Workflows, Ausfuehrungen, System-Uebersicht, Webhook-Trigger)
// ---------------------------------------------------------------------------
function automationsPage(ctx) {
  const days = [1, 7, 30].includes(int(ctx.query.get('tage'), 7)) ? int(ctx.query.get('tage'), 7) : 7;
  const sys = systemOverview(days);
  const stats = workflowStats(days);
  const runs = recentExecutions(50);
  const hooks = webhookUrls();
  const clients = all(`SELECT c.id, c.name, c.bot_key, c.slug FROM clients c WHERE c.id IN ${REAL_CLIENTS} ORDER BY c.name COLLATE NOCASE LIMIT 50`);
  const totalAll = get('SELECT COUNT(*) AS n FROM executions').n;
  const body = html`<p class="muted">Alles, was sonst in n8n oder Make gebaut wird, läuft hier eingebaut – ohne Zusatzkosten. Über Webhooks kannst du trotzdem jedes andere Tool anbinden.</p>
  <form class="filters" method="get">${select('Zeitraum', 'tage', { 1: 'Letzte 24 Stunden', 7: 'Letzte 7 Tage', 30: 'Letzte 30 Tage' }, days)}<button class="btn">Anzeigen</button></form>
  <section class="kpis">
    <div class="kpi"><span>Ausführungen</span><strong>${sys.runs.toLocaleString('de-DE')}</strong><small>gesamt seit Start: ${totalAll.toLocaleString('de-DE')}</small></div>
    <div class="kpi ${sys.successRate < 95 ? 'warn' : ''}"><span>Erfolgsquote</span><strong>${String(sys.successRate).replace('.', ',')} %</strong><small>Fehler: ${sys.errors}</small></div>
    <div class="kpi"><span>Ø Dauer</span><strong>${sys.avgMs < 1000 ? `${sys.avgMs} ms` : `${(sys.avgMs / 1000).toFixed(2).replace('.', ',')} s`}</strong></div>
    <div class="kpi"><span>System läuft seit</span><strong>${formatDuration(sys.uptimeMs)}</strong><small>E-Mails: ${sys.mails} (${sys.mailErrors} Fehler)</small></div></section>
  <section class="card"><h2>Workflows</h2>
    ${Object.entries(WORKFLOWS).map(([key, w]) => {
      const st = stats[key];
      return html`<div class="flow"><div class="flow-head"><strong>${w.label}</strong><span class="badge s-aktiv">Aktiv</span><small class="muted">Auslöser: ${w.trigger}</small>
        <small class="muted">${st ? html`${st.runs} Ausführungen · ${Math.round((st.ok / st.runs) * 100)} % ok · Ø ${Math.round(st.avg_ms)} ms · zuletzt ${formatTimestampDE(st.last_run)}` : 'noch keine Ausführung im Zeitraum'}</small></div>
        <div class="flow-steps">${w.steps.map((s, i) => html`${i ? html`<span class="arrow">→</span>` : ''}<span class="node">${s}</span>`)}</div></div>`;
    })}
  </section>
  <section class="card" id="webhooks"><h2>Webhook-Trigger (für n8n, Make, Zapier, Formulare)</h2>
    <p class="muted small">Geheime Adressen – nicht öffentlich posten. Daten als JSON oder Formular per POST senden.${config.baseUrl.includes('localhost') ? ' Hinweis: Von außen erreichbar erst mit öffentlicher Adresse (Einstellungen → Verbindungen).' : ''}</p>
    <table class="table compact"><thead><tr><th>Methode</th><th>Adresse</th><th>Zweck</th><th>Status</th></tr></thead><tbody>
      ${[
        ['lead', 'Neuer Lead (Felder: name, website, phone, email, city, category, note)'],
        ['anfrage', 'Formular-Eingang für einen Kunden (client, name, email/phone, message)'],
        ['ticket', 'Support-Ticket → Aufgabe (title, details, client, priority, due)'],
        ['kunde', 'Kunden-Update (client + phone, email, notify_email, contact_person, website)'],
        ['daten', 'Integrations-Daten: Social-Kennzahlen (client, platform, month, followers, reach, …)'],
      ].map(([k, label]) => html`<tr><td><code>POST</code></td><td><input class="copy" readonly value="${hooks[k]}" onclick="this.select()"></td><td><small>${label}</small></td><td><span class="badge s-aktiv">Aktiv</span></td></tr>`)}
      <tr><td><code>POST</code></td><td><code>${config.baseUrl}/webhooks/stripe</code></td><td><small>Stripe-Zahlungen (Abo verlängern)</small></td><td><span class="badge ${config.stripeWebhookSecret ? 's-aktiv' : 's-pausiert'}">${config.stripeWebhookSecret ? 'Aktiv' : 'nicht eingerichtet'}</span></td></tr>
      ${clients.map((c) => html`<tr><td><code>POST</code></td><td><code>${config.baseUrl}/api/w/${c.bot_key}/anfrage</code></td><td><small>Kontaktformular von <a href="/admin/kunden/${c.id}#automation">${c.name}</a> (öffentlich, mit Spam-Schutz)</small></td><td><span class="badge s-aktiv">Aktiv</span></td></tr>`)}
    </tbody></table>
    <details><summary>Beispiel (curl)</summary><pre class="draft">curl -X POST ${hooks.lead} -H "Content-Type: application/json" -d '{"name":"Salon Beispiel","website":"salon-beispiel.at","city":"Graz","category":"friseur"}'</pre></details>
  </section>
  <section class="card"><h2>Ausführungen</h2>${runs.length
    ? html`<div class="table-wrap"><table class="table compact"><thead><tr><th>ID</th><th>Status</th><th>Gestartet</th><th>Workflow</th><th>Kunde</th><th>Dauer</th><th>Modus</th><th>Info</th></tr></thead><tbody>
      ${runs.map((e) => html`<tr><td>#${e.id}</td><td><span class="badge ${e.status === 'ok' ? 's-aktiv' : 's-gekuendigt'}">${e.status === 'ok' ? 'Erfolg' : 'Fehler'}</span></td><td>${formatTimestampDE(e.created_at)}</td>
        <td>${WORKFLOWS[e.workflow]?.label || e.workflow}</td><td>${e.client_name || '–'}</td><td>${e.duration_ms < 1000 ? `${e.duration_ms} ms` : `${(e.duration_ms / 1000).toFixed(2)} s`}</td><td><small>${modeLabel(e.mode)}</small></td><td><small>${e.detail || ''}</small></td></tr>`)}
    </tbody></table></div>`
    : empty('Noch keine Ausführungen. Sobald Buchungen, Anfragen oder geplante Abläufe laufen, erscheinen sie hier.')}</section>`;
  sendHtml(ctx.res, page(ctx, { title: 'Automationen', active: 'automationen', body }));
}

// ---------------------------------------------------------------------------
// CSV-Exporte (fuer Excel, Airtable, Google Sheets, Make)
// ---------------------------------------------------------------------------
const EXPORTS = {
  'leads.csv': () => all('SELECT id, name, category, street, postcode, city, phone, email, website, status, web_score, lead_score, has_booking, booking_provider, source, created_at FROM leads ORDER BY id'),
  'kunden.csv': () => all(`SELECT id, name, category, contact_person, street, postcode, city, phone, email, website, plan_name, monthly_price_cents, status, paid_until, created_at FROM clients WHERE id IN ${REAL_CLIENTS} ORDER BY id`),
  'anfragen.csv': () => all(`SELECT i.id, c.name AS kunde, i.name, i.email, i.phone, i.category, i.urgent, i.status, i.source, i.message, i.created_at FROM inquiries i JOIN clients c ON c.id = i.client_id WHERE i.anonymized = 0 AND c.id IN ${REAL_CLIENTS} ORDER BY i.id`),
  'buchungen.csv': () => all(`SELECT b.id, c.name AS kunde, b.service_name, b.date, b.start, b.end, b.customer_name, b.customer_phone, b.customer_email, b.status, b.attendance, b.source FROM bookings b JOIN clients c ON c.id = b.client_id WHERE b.anonymized = 0 AND c.id IN ${REAL_CLIENTS} ORDER BY b.date, b.start`),
  'aufgaben.csv': () => all('SELECT t.id, c.name AS kunde, t.area, t.title, t.status, t.priority, t.assignee, t.due_date, t.created_at FROM tasks t LEFT JOIN clients c ON c.id = t.client_id ORDER BY t.id'),
  'zahlungen.csv': () => all('SELECT p.id, c.name AS kunde, p.invoice_no, p.amount_cents, p.paid_at, p.period_from, p.period_to, p.method, p.open, p.settled_on FROM payments p JOIN clients c ON c.id = p.client_id ORDER BY p.id'),
  'ausgaben.csv': () => all('SELECT id, spent_on, category, description, amount_cents FROM expenses ORDER BY spent_on'),
};

export function toCsv(rows) {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const cell = (v) => {
    if (v === null || v === undefined) return '';
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // Formel-Injection in Excel verhindern
    return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\r\n');
}

function exportCsv(ctx) {
  const fn = EXPORTS[ctx.params.what];
  if (!fn) return redirectMsg(ctx.res, '/admin', 'Export unbekannt', 'err');
  logEvent('export', `CSV-Export ${ctx.params.what}`);
  send(ctx.res, 200, '\ufeff' + toCsv(fn()), {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${ctx.params.what}"`,
    'Cache-Control': 'no-store',
  });
}

