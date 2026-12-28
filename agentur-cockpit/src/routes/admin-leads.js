import { all, get, insertRow, logEvent, run, updateRow } from '../db.js';
import { formatDateDE, formatTimestampDE, isDateString } from '../lib/dates.js';
import { html, raw, textToHtml } from '../lib/html.js';
import { redirect, redirectMsg, sendHtml, str } from '../lib/http.js';
import { labels } from '../lib/i18n.js';
import { aiEnabled, aiName, generateOutreach, OUTREACH_KINDS, summarizeAnalysis } from '../services/ai.js';
import { convertLead } from '../services/clients.js';
import { CATEGORIES, findAndImportLeads, initialLeadScore } from '../services/leadfinder.js';
import { LEAD_STATUS, analyzeLead, processAnalysisQueue, queuedCount } from '../services/leads.js';
import { readScan } from '../services/scan.js';
import { priceLabel, recommendPackages } from '../services/catalog.js';
import { leadSiteData } from '../services/sites.js';
import { getSettings } from '../settings.js';
import { renderSite } from '../views/site.js';
import { csrfField, empty, input, leadBadge, micButton, page, postButton, scanButton, scorePill, select, textarea } from '../views/layout.js';

const CAT_OPTIONS = Object.fromEntries(Object.entries(CATEGORIES).map(([k, v]) => [k, v.label]));
const LEAD_SOURCES = labels({ osm: 'OpenStreetMap', manuell: 'von Hand eingetragen', webhook: 'Webhook', 'website-check': 'Website-Check' });
const LEVEL_LABEL = { kritisch: 'Kritisch', wichtig: 'Wichtig', tipp: 'Tipp', chance: 'Chance' };

export function registerLeads(r) {
  r.get('/admin/leads', list);
  r.get('/admin/leads/suche', searchForm);
  r.post('/admin/leads/suche', search);
  r.get('/admin/leads/neu', newForm);
  r.post('/admin/leads/neu', create);
  r.post('/admin/leads/analysieren-alle', queueAll);
  r.get('/admin/leads/:id', detail);
  r.post('/admin/leads/:id', update);
  r.post('/admin/leads/:id/analysieren', analyze);
  r.post('/admin/leads/:id/ki', aiSummary);
  r.post('/admin/leads/:id/ansprache', outreach);
  r.post('/admin/leads/:id/kunde', toClient);
  r.post('/admin/leads/:id/loeschen', remove);
  r.get('/admin/leads/:id/report', report);
  r.get('/admin/leads/:id/demo-website', demoWebsite);
}

export function parseAnalysis(lead) {
  try {
    return lead.analysis_json ? JSON.parse(lead.analysis_json) : null;
  } catch {
    return null;
  }
}

function bookingCell(l) {
  if (l.has_booking === 1) return html`<span class="badge l-ungeeignet" title="Hat bereits ein Buchungssystem">✓ ${l.booking_provider || 'vorhanden'}</span>`;
  if (l.has_booking === 0) return html`<span class="badge l-gewonnen">✗ keine</span>`;
  return html`<span class="muted">?</span>`;
}

function list(ctx) {
  const q = ctx.query;
  const status = q.get('status') || 'offen';
  const category = q.get('branche') || '';
  const search = (q.get('q') || '').trim();
  const onlyNoBooking = q.get('ohne') !== '0';
  const sort = q.get('sort') || 'score';
  const where = [];
  const params = [];
  if (status === 'offen') where.push("status IN ('neu','analysiert','kontaktiert','interessiert')");
  else if (status !== 'alle') {
    where.push('status = ?');
    params.push(status);
  }
  if (category) {
    where.push('category = ?');
    params.push(category);
  }
  if (search) {
    where.push('(name LIKE ? OR city LIKE ? OR street LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (onlyNoBooking) where.push('(has_booking IS NULL OR has_booking = 0)');
  const orderBy = { score: 'lead_score DESC, id DESC', name: 'name COLLATE NOCASE', neu: 'id DESC', web: 'web_score IS NULL, web_score ASC' }[sort] || 'lead_score DESC';
  const leads = all(`SELECT * FROM leads ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${orderBy} LIMIT 500`, ...params);
  const unanalyzed = get("SELECT COUNT(*) n FROM leads WHERE analyzed_at IS NULL AND analysis_queued = 0 AND status NOT IN ('verloren','gewonnen')").n;
  const queue = queuedCount();

  const actions = html`<a class="btn primary" href="/admin/leads/suche">+ Leads suchen</a> <a class="btn" href="/admin/leads/neu">Manuell anlegen</a>
    ${unanalyzed ? postButton(ctx, '/admin/leads/analysieren-alle', `Alle Websites prüfen (${unanalyzed})`, { cls: 'btn', busy: 'Wird gestartet …' }) : ''}
    <a class="btn" href="/admin/export/leads.csv" title="Für Excel / Google Sheets">CSV</a>`;

  const body = html`
  ${queue ? html`<div class="flash info">⏳ ${queue} Website-Checks laufen im Hintergrund – Seite in einer Minute neu laden.</div>` : ''}
  <form class="filters card" method="get">
    <input type="search" name="q" value="${search}" placeholder="Name oder Ort …">
    <select name="status">
      <option value="offen" ${status === 'offen' ? raw('selected') : ''}>Offene</option>
      <option value="alle" ${status === 'alle' ? raw('selected') : ''}>Alle</option>
      ${Object.entries(LEAD_STATUS).map(([k, v]) => html`<option value="${k}" ${status === k ? raw('selected') : ''}>${v}</option>`)}
    </select>
    <select name="branche"><option value="">Alle Branchen</option>${Object.entries(CAT_OPTIONS).map(([k, v]) => html`<option value="${k}" ${category === k ? raw('selected') : ''}>${v}</option>`)}</select>
    <select name="ohne">
      <option value="1" ${onlyNoBooking ? raw('selected') : ''}>Nur ohne Online-Buchung</option>
      <option value="0" ${!onlyNoBooking ? raw('selected') : ''}>Auch mit Buchungssystem</option>
    </select>
    <select name="sort">
      ${[['score', 'Beste Chance zuerst'], ['web', 'Schlechteste Website zuerst'], ['neu', 'Neueste zuerst'], ['name', 'Name']].map(([k, v]) => html`<option value="${k}" ${sort === k ? raw('selected') : ''}>${v}</option>`)}
    </select>
    <button class="btn">Filtern</button>
  </form>
  <section class="card">
    ${leads.length
      ? html`<div class="table-wrap"><table class="table">
        <thead><tr><th>Firma</th><th>Branche</th><th>Website</th><th>Online-Buchung</th><th title="Qualität der Website (100 = top)">Web</th><th title="Wie lohnend? (100 = sehr)">Chance</th><th>Status</th></tr></thead>
        <tbody>${leads.map((l) => html`<tr>
          <td><a href="/admin/leads/${l.id}"><strong>${l.name}</strong></a><br><small class="muted">${[l.street, l.city].filter(Boolean).join(', ')}${l.phone ? ` · ${l.phone}` : ''}</small></td>
          <td><small>${CAT_OPTIONS[l.category] || l.category || ''}</small></td>
          <td>${l.website ? html`<a href="${l.website}" target="_blank" rel="noopener noreferrer">öffnen ↗</a>` : html`<span class="badge l-gewonnen">keine</span>`}</td>
          <td>${bookingCell(l)}</td>
          <td>${scorePill(l.web_score)}</td>
          <td>${scorePill(l.lead_score)}</td>
          <td>${leadBadge(l.status)}</td>
        </tr>`)}</tbody></table></div>
        <p class="muted small">${leads.length} Leads angezeigt.</p>`
      : empty(html`Keine Leads gefunden. <a href="/admin/leads/suche">Jetzt Firmen in deiner Umgebung suchen →</a>`)}
  </section>`;
  sendHtml(ctx.res, page(ctx, { title: 'Leads', active: 'leads', body, actions }));
}

function searchForm(ctx) {
  const body = html`
  <section class="card narrow">
    <form method="post" action="/admin/leads/suche" class="form">
      ${csrfField(ctx)}
      ${input('Ort', 'ort', ctx.query.get('ort') || '', { required: true, placeholder: 'z.B. Linz, Rosenheim oder 1070 Wien' })}
      ${select('Branche', 'branche', CAT_OPTIONS, ctx.query.get('branche') || 'friseur')}
      ${input('Umkreis (km)', 'radius', ctx.query.get('radius') || '5', { type: 'number', attrs: 'min="1" max="50" step="1"' })}
      <button class="btn primary" data-busy="Suche läuft … (bis zu 1 Minute)">Firmen suchen</button>
      <p class="muted small">Datenquelle: OpenStreetMap (kostenlos). Nicht jede Firma ist dort eingetragen – Lücken kannst du manuell ergänzen.
      Danach „Alle Websites prüfen“ klicken: Firmen <strong>mit</strong> Buchungssystem werden automatisch aussortiert.</p>
    </form>
  </section>`;
  sendHtml(ctx.res, page(ctx, { title: 'Leads suchen', active: 'leads', body }));
}

async function search(ctx) {
  const place = str(ctx.body.ort, 120);
  const categoryKey = str(ctx.body.branche, 30);
  const radiusKm = Number(ctx.body.radius) || 5;
  if (!place || !CATEGORIES[categoryKey]) return redirectMsg(ctx.res, '/admin/leads/suche', 'Bitte Ort und Branche angeben', 'err');
  try {
    const r = await findAndImportLeads({ place, categoryKey, radiusKm });
    redirectMsg(ctx.res, `/admin/leads?branche=${categoryKey}&sort=neu`, `${r.imported} neue Firmen gefunden (${r.known} waren schon bekannt). Jetzt „Alle Websites prüfen“ klicken.`);
  } catch (err) {
    redirectMsg(ctx.res, `/admin/leads/suche?ort=${encodeURIComponent(place)}&branche=${categoryKey}&radius=${radiusKm}`, err.message, 'err');
  }
}

function leadForm(ctx, lead = {}, action) {
  return html`<form method="post" action="${action}" class="form">
    ${csrfField(ctx)}
    ${lead.id ? '' : html`<p>${scanButton('Visitenkarte oder Schild einlesen', { scan: 'kontakt' })}</p>`}
    ${input('Firmenname', 'name', lead.name, { required: true })}
    ${select('Branche', 'category', CAT_OPTIONS, lead.category || 'friseur')}
    <div class="row">${input('Telefon', 'phone', lead.phone, { type: 'tel' })}${input('E-Mail', 'email', lead.email, { type: 'email' })}</div>
    ${input('Website', 'website', lead.website, { placeholder: 'https://…', help: 'Leer lassen, wenn die Firma keine Website hat.' })}
    ${input('Straße & Nr.', 'street', lead.street)}
    <div class="row">${input('PLZ', 'postcode', lead.postcode)}${input('Ort', 'city', lead.city)}</div>
    ${input('Instagram', 'instagram', lead.instagram)}
    ${lead.id ? html`
      <div class="row">${select('Status', 'status', LEAD_STATUS, lead.status)}${input('Wiedervorlage am', 'next_action_at', lead.next_action_at, { type: 'date' })}</div>
      ${textarea('Notizen', 'notes', lead.notes, { rows: 5, placeholder: 'Gesprächsnotizen, Ansprechpartner, Einwände …' })}` : ''}
    <button class="btn primary">Speichern</button>
  </form>`;
}

function leadData(body) {
  let website = str(body.website, 300);
  if (website && !/^https?:\/\//i.test(website)) website = 'https://' + website;
  const next = str(body.next_action_at, 10);
  return {
    name: str(body.name, 150),
    category: CATEGORIES[str(body.category)] ? str(body.category) : null,
    phone: str(body.phone, 50),
    email: str(body.email, 150),
    website,
    street: str(body.street, 150),
    postcode: str(body.postcode, 20),
    city: str(body.city, 100),
    instagram: str(body.instagram, 200),
    status: LEAD_STATUS[str(body.status)] ? str(body.status) : undefined,
    next_action_at: isDateString(next) ? next : null,
    notes: str(body.notes, 5000),
  };
}

const PREFILL = ['name', 'phone', 'email', 'website', 'street', 'postcode', 'city'];
/** Vorausgefuelltes Formular. text = markierte Adresse aus einem anderen Programm (Dienste-Menue am Mac) */
function prefill(query) {
  const known = Object.fromEntries(PREFILL.map((k) => [k, str(query.get(k), 200)]));
  // Adressen stehen oft in einer Zeile: „Salon Mitte, Stadtplatz 12, 4600 Wels“
  const text = str(query.get('text'), 2000).replace(/\s*[|·•;\t]\s*|,\s+/g, '\n');
  if (!text) return known;
  const found = readScan({ text }).contact || {};
  const first = text.split('\n').map((l) => l.trim()).find(Boolean) || '';
  return { ...known, ...found, name: found.name || first.slice(0, 80) };
}

function newForm(ctx) {
  const body = html`<section class="card narrow">${leadForm(ctx, prefill(ctx.query), '/admin/leads/neu')}</section>`;
  sendHtml(ctx.res, page(ctx, { title: 'Lead anlegen', active: 'leads', body }));
}

function create(ctx) {
  const d = leadData(ctx.body);
  if (!d.name) return redirectMsg(ctx.res, '/admin/leads/neu', 'Name fehlt', 'err');
  const id = insertRow('leads', {
    source: 'manuell',
    name: d.name,
    category: d.category,
    phone: d.phone,
    email: d.email,
    website: d.website,
    street: d.street,
    postcode: d.postcode,
    city: d.city,
    instagram: d.instagram,
    lead_score: initialLeadScore(d),
    analysis_queued: 1,
  });
  logEvent('leads', `Lead "${d.name}" manuell angelegt`, { leadId: id });
  processAnalysisQueue().catch(() => {});
  redirectMsg(ctx.res, `/admin/leads/${id}`, 'Lead angelegt – Website-Check läuft im Hintergrund.');
}

function queueAll(ctx) {
  const res = run("UPDATE leads SET analysis_queued = 1 WHERE analyzed_at IS NULL AND status NOT IN ('verloren','gewonnen')");
  processAnalysisQueue({ max: 500 }).catch(() => {});
  redirectMsg(ctx.res, '/admin/leads', `${res.changes} Website-Checks gestartet. Das dauert ca. ${Math.max(1, Math.ceil(Number(res.changes) * 4 / 60))} Minute(n).`);
}

function findingsBlock(analysis) {
  if (!analysis) return empty('Noch nicht analysiert.');
  const order = ['chance', 'kritisch', 'wichtig', 'tipp'];
  const sorted = [...(analysis.findings || [])].sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level));
  return html`<div class="compare">
    <div class="compare-head"><span>Ist-Zustand</span><span>So verbesserst du es</span></div>
    ${sorted.map((f) => html`<div class="compare-row row-${f.level}">
      <div><span class="badge lvl-${f.level}">${LEVEL_LABEL[f.level]}</span> <strong>${f.title}</strong><br><small>${f.detail}</small></div>
      <div><small>${f.pitch || '–'}</small></div>
    </div>`)}
    ${sorted.length ? '' : html`<p class="muted">Keine Schwächen gefunden – solide Website.</p>`}
  </div>`;
}

function detail(ctx) {
  const lead = get('SELECT * FROM leads WHERE id = ?', Number(ctx.params.id));
  if (!lead) return redirectMsg(ctx.res, '/admin/leads', 'Lead nicht gefunden', 'err');
  const s = getSettings();
  const a = parseAnalysis(lead);
  const mapUrl = lead.lat ? `https://www.openstreetmap.org/?mlat=${lead.lat}&mlon=${lead.lon}#map=18/${lead.lat}/${lead.lon}` : null;
  const recs = recommendPackages(lead, a);
  const actions = html`
    ${postButton(ctx, `/admin/leads/${lead.id}/analysieren`, a ? 'Erneut prüfen' : 'Website prüfen', { cls: 'btn', busy: 'Prüfe Website …' })}
    ${a ? html`<a class="btn" href="/admin/leads/${lead.id}/report" target="_blank">Website-Check drucken</a>` : ''}
    <a class="btn" href="/admin/leads/${lead.id}/demo-website" target="_blank">Demo-Website ↗</a>
    <a class="btn" href="/admin/angebote/neu?lead=${lead.id}&pakete=${recs.map((x) => x.product.id).join(',')}">Angebot erstellen</a>
    ${lead.client_id ? html`<a class="btn primary" href="/admin/kunden/${lead.client_id}">Zum Kunden →</a>` : html`${postButton(ctx, `/admin/leads/${lead.id}/kunde`, 'Demo/Kunde anlegen', { cls: 'btn' })}<a class="btn primary" href="/admin/show/neu?lead=${lead.id}">Vorführen</a>`}`;
  const recCard = recs.length
    ? html`<section class="card"><h2>Paket-Empfehlung</h2><ul class="recs">${recs.map((x) => html`<li><strong>${x.product.name}</strong> – ${priceLabel(x.product)}<br><small class="muted">${x.reason}</small></li>`)}</ul>
      <p><a class="btn small primary" href="/admin/angebote/neu?lead=${lead.id}&pakete=${recs.map((x) => x.product.id).join(',')}">Angebot mit diesen Paketen</a> <a class="btn small" href="/admin/leads/${lead.id}/demo-website" target="_blank">So könnte die neue Website aussehen ↗</a></p></section>`
    : '';

  const body = html`
  <div class="grid2 wide-left">
    <div>
      <section class="card">
        <div class="lead-head">
          <div>
            <h2>${lead.name} ${leadBadge(lead.status)}</h2>
            <p class="muted">${CATEGORIES[lead.category]?.label || ''} · ${[lead.street, [lead.postcode, lead.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')}
            ${mapUrl ? html` · <a href="${mapUrl}" target="_blank" rel="noopener noreferrer">Karte ↗</a>` : ''}</p>
            <p>${lead.phone ? html`📞 <a href="tel:${lead.phone}">${lead.phone}</a> ` : ''}${lead.email ? html`· ✉️ ${lead.email} ` : ''}${lead.website ? html`· 🌐 <a href="${lead.website}" target="_blank" rel="noopener noreferrer">${lead.website}</a>` : html`· <strong>keine Website</strong>`}</p>
          </div>
          <div class="scores">
            <div><span>Website</span>${scorePill(lead.web_score)}</div>
            <div><span>Chance</span>${scorePill(lead.lead_score)}</div>
          </div>
        </div>
        ${a ? html`<p>Online-Buchung: ${a.booking?.detected
          ? html`<span class="badge l-ungeeignet">vorhanden: ${a.booking.provider}</span> <small class="muted">→ eher kein Kunde für den Buchungsbot (evtl. Website-Optimierung anbieten)</small>`
          : html`<span class="badge l-gewonnen">keine gefunden</span> <small class="muted">→ guter Kandidat</small>`}
          ${a.socials?.whatsapp ? html` · Buchung per WhatsApp` : ''}
          <br><small class="muted">Geprüft: ${formatTimestampDE(lead.analyzed_at, s.default_timezone)}${a.responseMs ? ` · Ladezeit ${(a.responseMs / 1000).toFixed(1)} s` : ''}${a.generator ? ` · Baukasten: ${a.generator}` : ''}</small></p>` : ''}
        ${lead.source_note ? html`<p class="small muted">Quelle: ${lead.source_note}</p>` : ''}
      </section>
      ${recCard}

      <section class="card">
        <h2>Website-Vergleich: Ist-Zustand vs. Verbesserung</h2>
        ${findingsBlock(a)}
      </section>

      <section class="card">
        <h2>KI-Auswertung ${aiEnabled() ? html`<small class="muted">${aiName()}</small>` : html`<small class="muted">Die KI ist aus. <a href="/admin/einstellungen#verbindungen">Kostenlos einrichten</a></small>`}</h2>
        ${lead.ai_summary ? html`<div class="prose">${textToHtml(lead.ai_summary)}</div>` : html`<p class="muted">Lass dir eine verständliche Zusammenfassung mit Verkaufsargumenten schreiben.</p>`}
        ${a && aiEnabled() ? postButton(ctx, `/admin/leads/${lead.id}/ki`, lead.ai_summary ? 'Neu erstellen' : 'KI-Auswertung erstellen', { cls: 'btn', busy: 'KI schreibt …' }) : ''}
      </section>

      <section class="card" id="ansprache">
        <h2>Ansprache vorbereiten</h2>
        <p class="muted small">⚖️ Werbe-E-Mails an Firmen ohne vorherige Einwilligung sind in Deutschland und Österreich nicht erlaubt. Am besten wirkt (und rechtlich sicher ist) der <strong>persönliche Besuch</strong> mit ausgedrucktem Website-Check – oder ein Brief.</p>
        <form method="post" action="/admin/leads/${lead.id}/ansprache" class="inline-form">
          ${csrfField(ctx)}
          <select name="art">${Object.entries(OUTREACH_KINDS).map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select>
          <button class="btn" data-busy="Schreibe …">Text erstellen</button>
        </form>
        ${lead.outreach_text ? html`<textarea class="copy" rows="18" readonly onclick="this.select()">${lead.outreach_text}</textarea>` : ''}
      </section>
    </div>
    <div>
      <section class="card" id="notiz">
        <h2>Gesprächsnotiz</h2>
        <p class="muted">Halte gleich nach dem Besuch fest, was wichtig war. Nennst du einen Tag für den nächsten Kontakt, wird daraus die Wiedervorlage.</p>
        <form method="post" action="/admin/leads/${lead.id}/notiz" class="form">${csrfField(ctx)}
          <textarea name="text" rows="4" required aria-label="Gesprächsnotiz" placeholder="Frau Huber ist die Chefin, Termine stehen noch im Buch. Nächste Woche Donnerstag wieder melden."></textarea>
          <div class="actions">${micButton('text')}<button class="btn primary" data-busy="Speichere …">Notiz speichern</button></div>
        </form>
      </section>
      <section class="card">
        <h2>Daten & Status</h2>
        ${leadForm(ctx, lead, `/admin/leads/${lead.id}`)}
      </section>
      <section class="card">
        ${postButton(ctx, `/admin/leads/${lead.id}/loeschen`, 'Lead löschen', { cls: 'btn danger small', confirm: 'Lead endgültig löschen?' })}
        <p class="muted small">Quelle: ${LEAD_SOURCES[lead.source] || lead.source} · angelegt ${formatTimestampDE(lead.created_at, s.default_timezone)}</p>
      </section>
    </div>
  </div>`;
  sendHtml(ctx.res, page(ctx, { title: 'Lead', active: 'leads', body, actions }));
}

function update(ctx) {
  const id = Number(ctx.params.id);
  const d = leadData(ctx.body);
  if (!d.name) return redirectMsg(ctx.res, `/admin/leads/${id}`, 'Name fehlt', 'err');
  const before = get('SELECT website FROM leads WHERE id = ?', id);
  updateRow('leads', id, d, ['name', 'category', 'phone', 'email', 'website', 'street', 'postcode', 'city', 'instagram', 'status', 'next_action_at', 'notes']);
  if (before && before.website !== d.website) run('UPDATE leads SET analysis_queued = 1 WHERE id = ?', id);
  redirectMsg(ctx.res, `/admin/leads/${id}`, 'Gespeichert');
}

async function analyze(ctx) {
  const id = Number(ctx.params.id);
  try {
    await analyzeLead(id);
    redirectMsg(ctx.res, `/admin/leads/${id}`, 'Website geprüft');
  } catch (err) {
    redirectMsg(ctx.res, `/admin/leads/${id}`, err.message, 'err');
  }
}

async function aiSummary(ctx) {
  const id = Number(ctx.params.id);
  const lead = get('SELECT * FROM leads WHERE id = ?', id);
  const a = lead && parseAnalysis(lead);
  if (!a) return redirectMsg(ctx.res, `/admin/leads/${id}`, 'Bitte zuerst die Website prüfen', 'err');
  try {
    const text = await summarizeAnalysis(lead, a);
    run("UPDATE leads SET ai_summary = ?, updated_at = datetime('now') WHERE id = ?", text, id);
    redirectMsg(ctx.res, `/admin/leads/${id}`, 'KI-Auswertung erstellt');
  } catch (err) {
    redirectMsg(ctx.res, `/admin/leads/${id}`, err.message, 'err');
  }
}

async function outreach(ctx) {
  const id = Number(ctx.params.id);
  const lead = get('SELECT * FROM leads WHERE id = ?', id);
  if (!lead) return redirect(ctx.res, '/admin/leads');
  const kind = OUTREACH_KINDS[str(ctx.body.art)] ? str(ctx.body.art) : 'besuch';
  const text = await generateOutreach(kind, lead, parseAnalysis(lead), getSettings());
  run("UPDATE leads SET outreach_text = ?, updated_at = datetime('now') WHERE id = ?", text, id);
  redirect(ctx.res, `/admin/leads/${id}#ansprache`);
}

function toClient(ctx) {
  const id = Number(ctx.params.id);
  try {
    const clientId = convertLead(id);
    redirectMsg(ctx.res, `/admin/kunden/${clientId}`, 'Kunde in Probezeit angelegt. Bitte Leistungen, Preise und Öffnungszeiten prüfen.');
  } catch (err) {
    redirectMsg(ctx.res, `/admin/leads/${id}`, err.message, 'err');
  }
}

function remove(ctx) {
  run('DELETE FROM leads WHERE id = ?', Number(ctx.params.id));
  redirectMsg(ctx.res, '/admin/leads', 'Lead gelöscht');
}

/** Druckbarer Website-Check als "Leave-behind" fuer den Besuch. */
function report(ctx) {
  const lead = get('SELECT * FROM leads WHERE id = ?', Number(ctx.params.id));
  const a = lead && parseAnalysis(lead);
  if (!a) return redirectMsg(ctx.res, `/admin/leads/${ctx.params.id}`, 'Bitte zuerst die Website prüfen', 'err');
  const s = getSettings();
  const order = ['chance', 'kritisch', 'wichtig', 'tipp'];
  const findings = [...(a.findings || [])].sort((x, y) => order.indexOf(x.level) - order.indexOf(y.level));
  const score = a.hasWebsite ? a.webScore : null;
  const out = html`<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Website-Check ${lead.name}</title><link rel="stylesheet" href="/assets/report.css"></head>
<body>
<div class="noprint bar"><button onclick="window.print()">Drucken / als PDF speichern</button> <a href="/admin/leads/${lead.id}">← zurück</a></div>
<article class="report">
  <header>
    <div>
      <p class="kicker">Kostenloser Website- & Buchungs-Check</p>
      <h1>${lead.name}</h1>
      <p>${[lead.street, [lead.postcode, lead.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')}</p>
      <p>${a.hasWebsite ? a.finalUrl || a.inputUrl : 'Keine eigene Website gefunden'}</p>
    </div>
    <div class="gauge ${score === null ? 'none' : score >= 70 ? 'good' : score >= 40 ? 'mid' : 'bad'}">
      <strong>${score === null ? '–' : score}</strong><span>${score === null ? 'keine Website' : 'von 100 Punkten'}</span>
    </div>
  </header>
  <section class="booking ${a.booking?.detected ? 'yes' : 'no'}">
    <h2>Online-Terminbuchung: ${a.booking?.detected ? `vorhanden (${a.booking.provider})` : 'nicht vorhanden'}</h2>
    ${a.booking?.detected ? '' : html`<p>Ihre Kund:innen können aktuell nur telefonisch buchen. Viele möchten das aber abends oder am Wochenende tun – genau dann, wenn niemand ans Telefon geht.</p>`}
  </section>
  <section>
    <h2>Was uns aufgefallen ist</h2>
    <table>
      <thead><tr><th>Befund</th><th>Was das für Sie bedeutet</th><th>Lösung</th></tr></thead>
      <tbody>${findings.map((f) => html`<tr class="lvl-${f.level}"><td><strong>${f.title}</strong><br><small>${LEVEL_LABEL[f.level]}</small></td><td>${f.detail}</td><td>${f.pitch || '–'}</td></tr>`)}</tbody>
    </table>
  </section>
  <section class="offer">
    <h2>Unser Angebot: Ihr digitaler Buchungsassistent</h2>
    <ul>
      <li>Termine rund um die Uhr – direkt auf Ihrer Website, Instagram oder Google-Profil</li>
      <li>Keine Doppelbuchungen, alle Termine automatisch in Ihrem Handy-Kalender</li>
      <li>Automatische Erinnerungen an Ihre Kund:innen → weniger Ausfälle</li>
      <li>Beantwortet Fragen zu Preisen und Öffnungszeiten</li>
      <li>Kein technischer Aufwand für Sie – wir richten alles ein und betreuen es</li>
    </ul>
    <p class="cta"><strong>Monatlich kündbar, ohne Provision</strong> – Einrichtung und Betreuung übernehmen wir.</p>
  </section>
  <footer>
    <strong>${s.agency_name}</strong>${s.owner_name ? html` · ${s.owner_name}` : ''}<br>
    ${[s.agency_phone, s.agency_email, s.agency_website].filter(Boolean).join(' · ')}
    <p class="small">Automatisierte Prüfung der Startseite vom ${formatDateDE(String(a.analyzedAt).slice(0, 10))}. Ohne Gewähr; keine Rechtsberatung.</p>
  </footer>
</article>
</body></html>`;
  sendHtml(ctx.res, out);
}

/** Vorschau: so koennte die neue Website des Betriebs aussehen (zum Zeigen beim Erstgespraech). */
function demoWebsite(ctx) {
  const lead = get('SELECT * FROM leads WHERE id = ?', Number(ctx.params.id));
  if (!lead) return redirectMsg(ctx.res, '/admin/leads', 'Lead nicht gefunden', 'err');
  sendHtml(ctx.res, renderSite(leadSiteData(lead, { theme: ctx.query.get('theme'), back: `/admin/leads/${lead.id}` })));
}
