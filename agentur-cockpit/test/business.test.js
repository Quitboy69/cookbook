// Geschaeftslogik aus dem Businessplan: Leistungskatalog, Angebote, Rechnungen, Anfragen,
// Automationen, Social Media, Aufgaben, Websites und Exporte.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'cockpit-business-'));

const { all, get, insertRow, run, tx } = await import('../src/db.js');
const { today } = await import('../src/lib/dates.js');
const { createClient } = await import('../src/services/clients.js');
const { financeSummary } = await import('../src/services/billing.js');
const catalog = await import('../src/services/catalog.js');
const { InquiryError, categorize, receiveInquiry, templateReply, validateInquiry } = await import('../src/services/inquiries.js');
const { planCalc } = await import('../src/services/analytics.js');
const { track, workflowStats, formatDuration } = await import('../src/services/automations.js');
const { HEAT_HOURS, growth, postingHeatmap, statsFor, upsertSocialStats } = await import('../src/services/social.js');
const { TASK_TEMPLATES, applyTemplate, createTask, listTasks } = await import('../src/services/tasks.js');
const { renderSite } = await import('../src/views/site.js');
const { clientSiteData, leadSiteData, splitList } = await import('../src/services/sites.js');
const { letterHead, recipientBlock } = await import('../src/views/letter.js');
const { select } = await import('../src/views/layout.js');
const { toCsv } = await import('../src/routes/admin-business.js');

catalog.ensureDefaultProducts();
const productBy = (re) => catalog.products().find((p) => re.test(p.name));

test('Leistungskatalog enthaelt die Preise aus dem Businessplan', () => {
  const list = catalog.products();
  for (const area of ['buchung', 'website', 'automation', 'social', 'it']) assert.ok(list.some((p) => p.area === area), area);
  assert.equal(productBy(/website.*799|professionelle/i).price_cents, 79900);
  const social = list.filter((p) => p.area === 'social').map((p) => p.price_cents).sort((a, b) => a - b);
  assert.deepEqual(social.slice(0, 3), [29900, 59900, 99900]);
  // ein zweiter Aufruf legt nichts doppelt an
  const before = list.length;
  catalog.ensureDefaultProducts();
  assert.equal(catalog.products().length, before);
});

test('Angebot annehmen: Lead wird Kunde, Monatliches ins Abo, Einmaliges als offene Rechnung', () => {
  const leadId = insertRow('leads', { name: 'Elektro Blitz', category: 'elektriker', city: 'Graz', source: 'manuell' });
  const bot = productBy(/buchungsbot/i);
  const chatbot = productBy(/chatbot/i);
  const items = [
    { product_id: bot.id, area: bot.area, name: bot.name, billing: 'monatlich', price_cents: 4900, qty: 1 },
    { product_id: chatbot.id, area: chatbot.area, name: chatbot.name, billing: 'einmalig', price_cents: 45000, qty: 1 },
    { name: 'Einrichtung', billing: 'einmalig', price_cents: 5000, qty: 2 },
  ];
  assert.deepEqual(catalog.quoteTotals(items), { once: 55000, monthly: 4900 });

  const qid = catalog.createQuote({ leadId, title: 'Angebot Elektro', items });
  const q = get('SELECT * FROM quotes WHERE id = ?', qid);
  assert.match(q.number, /^AN-\d{4}-0001$/);
  assert.equal(catalog.nextQuoteNumber(), q.number.replace(/0001$/, '0002'));

  const { clientId, invoiceId } = catalog.acceptQuote(qid);
  const client = get('SELECT * FROM clients WHERE id = ?', clientId);
  assert.equal(client.name, 'Elektro Blitz');
  assert.equal(get('SELECT client_id FROM leads WHERE id = ?', leadId).client_id, clientId);
  const defaultPrice = client.monthly_price_cents - 4900;
  assert.ok(defaultPrice >= 0);
  assert.equal(catalog.clientItems(clientId).length, 1);

  const inv = get('SELECT * FROM payments WHERE id = ?', invoiceId);
  assert.equal(inv.amount_cents, 55000);
  assert.equal(inv.open, 1);
  assert.equal(JSON.parse(inv.items_json).length, 2);

  // nochmal annehmen aendert nichts (kein doppeltes Paket)
  catalog.acceptQuote(qid);
  assert.equal(catalog.clientItems(clientId).length, 1);
  assert.equal(get('SELECT COUNT(*) AS n FROM payments WHERE client_id = ?', clientId).n, 1);

  // offene Rechnung zaehlt erst nach Zahlung als Umsatz
  const before = financeSummary().year;
  assert.equal(catalog.settleInvoice(invoiceId, today()), true);
  assert.equal(catalog.settleInvoice(invoiceId, today()), false);
  assert.equal(financeSummary().year, before + 55000);

  // Paket entfernen senkt den Monatspreis wieder
  const item = catalog.clientItems(clientId)[0];
  catalog.removeMonthlyItem(clientId, item.id);
  assert.equal(get('SELECT monthly_price_cents FROM clients WHERE id = ?', clientId).monthly_price_cents, defaultPrice);
});

test('Transaktionen sind verschachtelbar, ein Fehler rollt alles zurueck', () => {
  const count = () => get('SELECT COUNT(*) AS n FROM expenses').n;
  const start = count();
  assert.throws(() =>
    tx(() => {
      insertRow('expenses', { spent_on: today(), category: 'software', description: 'außen', amount_cents: 100 });
      tx(() => insertRow('expenses', { spent_on: today(), category: 'software', description: 'innen', amount_cents: 100 }));
      throw new Error('kaputt');
    }),
  );
  assert.equal(count(), start);
  // innerer Fehler, aeusserer faengt ab: nur der innere Teil wird verworfen
  tx(() => {
    insertRow('expenses', { spent_on: today(), category: 'software', description: 'bleibt', amount_cents: 100 });
    try {
      tx(() => {
        insertRow('expenses', { spent_on: today(), category: 'software', description: 'weg', amount_cents: 100 });
        throw new Error('innen kaputt');
      });
    } catch {
      // erwartet
    }
  });
  assert.deepEqual(
    all('SELECT description FROM expenses').map((r) => r.description),
    ['bleibt'],
  );
  run('DELETE FROM expenses');
});

test('Paket-Empfehlung passt zur Branche und zum Website-Check', () => {
  const names = (lead, a) => catalog.recommendPackages(lead, a).map((r) => `${r.product.area}:${r.product.name}`);
  const friseur = names({ category: 'friseur' }, { hasWebsite: false, booking: { detected: false } });
  assert.ok(friseur.some((n) => n.startsWith('buchung:')));
  assert.ok(friseur.some((n) => n.startsWith('website:')));
  assert.ok(friseur.some((n) => n.startsWith('social:')));

  const elektriker = names({ category: 'elektriker', instagram: 'x' }, { hasWebsite: true, reachable: true, webScore: 90, phoneLink: true, booking: { detected: false } });
  assert.ok(!elektriker.some((n) => n.startsWith('buchung:')), 'Handwerk bekommt Anfragen-Automation statt Terminbuchung');
  assert.ok(elektriker.some((n) => n.startsWith('automation:')));

  const schwach = names({ category: 'friseur', instagram: 'x' }, { hasWebsite: true, reachable: true, webScore: 40, phoneLink: true, booking: { detected: true } });
  assert.deepEqual(schwach, [`website:${productBy(/professionelle/i).name}`]);
  assert.ok(catalog.recommendPackages({ category: 'friseur' }, null).length <= 4);
});

test('Planrechner wie im Businessplan', () => {
  assert.deepEqual(planCalc([{ count: 2, price_cents: 79900, billing: 'einmalig' }]), { monthly: 0, yearly: 159800, once: 159800 });
  const saas = planCalc([{ count: 100, price_cents: 3900, billing: 'monatlich' }]);
  assert.equal(saas.monthly, 390000);
  assert.equal(saas.yearly, 390000 * 12);
});

test('Anfragen pruefen und kategorisieren', () => {
  assert.throws(() => validateInquiry({ name: '', message: 'Hallo zusammen' }), InquiryError);
  assert.throws(() => validateInquiry({ name: 'Eva', message: 'Hallo zusammen' }), /E-Mail oder Telefon/);
  assert.throws(() => validateInquiry({ name: 'Eva', message: 'Hallo zusammen', email: 'kein-mail' }), /ungültig/);
  assert.deepEqual(validateInquiry({ name: ' Eva ', nachricht: 'Bitte Rückruf', telefon: '0664 1' }), { name: 'Eva', message: 'Bitte Rückruf', email: '', phone: '0664 1' });

  assert.deepEqual(categorize('NOTFALL: Stromausfall, heute noch!'), { category: 'notfall', urgent: true });
  assert.equal(categorize('Was kostet ein Kostenvoranschlag für das Bad?').category, 'angebot');
  assert.equal(categorize('Hätten Sie nächste Woche einen Termin?').category, 'termin');
  assert.equal(categorize('Guten Tag').category, 'frage');

  const reply = templateReply({ name: 'Salon', contact_person: 'Maria', phone: '0316 1' }, { name: 'Eva Muster', category: 'termin' });
  assert.match(reply, /^Hallo Eva,/);
  assert.match(reply, /Terminanfrage/);
  assert.match(reply, /Maria\nTel\. 0316 1$/);
});

test('Anfrage speichern: Kategorie, Dringlichkeit und Antwortentwurf', async () => {
  const cid = createClient({ name: 'Installateur Wasser', category: 'installateur', city: 'Linz' });
  const id = await receiveInquiry(get('SELECT * FROM clients WHERE id = ?', cid), { name: 'Max', message: 'Rohrbruch im Keller, bitte dringend!', phone: '0664 2' }, { source: 'website' });
  const inq = get('SELECT * FROM inquiries WHERE id = ?', id);
  assert.equal(inq.category, 'notfall');
  assert.equal(inq.urgent, 1);
  assert.equal(inq.status, 'neu');
  assert.match(inq.reply_draft, /dringend/);
});

test('Automationen protokollieren Erfolg, Fehler und Dauer', async () => {
  assert.equal(await track('lead', 'test', () => 42), 42);
  await assert.rejects(track('lead', 'test', () => Promise.reject(new Error('API down'))), /API down/);
  const stat = workflowStats().lead;
  assert.equal(stat.runs, 2);
  assert.equal(stat.ok, 1);
  const failed = get("SELECT * FROM executions WHERE workflow = 'lead' AND status = 'fehler'");
  assert.equal(failed.detail, 'API down');
  assert.equal(formatDuration(90 * 60_000), '1 Std. 30 Min.');
  assert.equal(formatDuration(3 * 86_400_000 + 2 * 3_600_000), '3 Tg. 2 Std.');
});

test('Social Media: Kennzahlen zusammenfuehren, Wachstum, Posting-Zeiten', () => {
  const cid = createClient({ name: 'Salon Social', category: 'friseur' });
  upsertSocialStats(cid, '2026-10', 'instagram', { followers: 800, reach: 5000 });
  upsertSocialStats(cid, '2026-11', 'instagram', { followers: 1000, reach: 6000 });
  upsertSocialStats(cid, '2026-11', 'instagram', { engagement: 300 }); // ergaenzt, ueberschreibt nichts
  const nov = statsFor(cid).find((s) => s.month === '2026-11');
  assert.equal(nov.followers, 1000);
  assert.equal(nov.engagement, 300);
  const g = growth(cid).find((x) => x.platform === 'instagram');
  assert.equal(Math.round(g.followersDelta), 25);
  const heat = postingHeatmap(cid);
  assert.equal(Object.keys(heat.grid).length, 7);
  assert.ok(Object.values(heat.grid).every((row) => row.length === HEAT_HOURS.length));
  assert.equal(heat.own, 0); // ohne eigene Beitraege: Richtwerte
});

test('Checklisten: Gruendung Oesterreich und 30-Tage-Startplan', () => {
  assert.equal(applyTemplate('gruendung', null, today()), TASK_TEMPLATES.gruendung.items.length);
  const n = applyTemplate('startplan', 123, null);
  assert.equal(n, TASK_TEMPLATES.startplan.items.length);
  const tasks = listTasks({ area: 'gruendung' });
  const gewerbe = tasks.find((t) => /Gewerbe anmelden/.test(t.title));
  assert.match(gewerbe.details, /automatischen Datenverarbeitung/);
  assert.ok(tasks.every((t) => t.title.length <= 120), 'kurze Titel, Details im Detailfeld');
  assert.ok(listTasks().every((t) => t.client_id === null), 'Agentur-Checklisten haengen an keinem Kunden');
  const id = createTask({ title: 'Server neu starten', area: 'quatsch', priority: 'hoch' });
  const t = get('SELECT * FROM tasks WHERE id = ?', id);
  assert.equal(t.area, 'allgemein');
  assert.equal(listTasks()[0].id, id, 'hohe Prioritaet steht oben');
});

test('Kunden-Website: Inhalte werden sicher ausgegeben', () => {
  const cid = createClient({ name: 'Salon <script>alert(1)</script>', category: 'friseur', city: 'Graz', phone: '0316 123' });
  catalog.setClientMeta(cid, { site_enabled: '1', site_usps: 'Top Service * Parken vor der Tür', site_hero_url: 'javascript:alert(1)' });
  const c = get('SELECT * FROM clients WHERE id = ?', cid);
  const page = String(renderSite(clientSiteData(c)));
  assert.ok(!page.includes('<script>alert(1)</script>'));
  assert.ok(page.includes('Salon &lt;script&gt;'));
  assert.ok(!page.includes('javascript:alert'));
  assert.ok(page.includes('Parken vor der Tür'));
  assert.ok(page.includes(`/w/${c.slug}/anfrage`));
  assert.deepEqual(splitList('A * B\nC'), ['A', 'B', 'C']);

  const demo = String(renderSite(leadSiteData({ id: 1, name: 'Elektro Blitz', category: 'elektriker', city: 'Graz' }, { theme: 'kraftvoll' })));
  assert.match(demo, /Ihr Elektriker in Graz/);
  assert.match(demo, /noindex/);
});

test('Briefkopf laesst leere Felder weg', () => {
  const head = String(letterHead({ agency_name: 'Agentur', agency_street: '', agency_postcode: '', agency_city: 'Graz', owner_name: '', agency_phone: '', agency_email: 'a@b.at' }));
  assert.match(head, /<div class="sender">Agentur · Graz<\/div>/);
  assert.ok(!head.includes('<br><br>'));
  const to = String(recipientBlock({ name: 'Firma', city: 'Wien', postcode: '1010' }));
  assert.equal(to, '<div class="to">Firma<br>1010 Wien</div>');
});

test('Auswahllisten behalten die Reihenfolge', () => {
  const out = String(select('Kunde', 'k', [['', 'Alle'], [2, 'Anna'], [1, 'Bert']], 1));
  assert.ok(out.indexOf('Alle') < out.indexOf('Anna') && out.indexOf('Anna') < out.indexOf('Bert'));
  assert.match(out, /<option value="1" selected>Bert/);
});

test('CSV-Export: Excel-sicher (Formeln, Trennzeichen, Anfuehrungszeichen)', () => {
  const csv = toCsv([
    { name: '=HYPERLINK("x")', note: 'a;b', n: 3 },
    { name: 'Mo "Bart"', note: null, n: 0 },
  ]);
  const [head, r1, r2] = csv.split('\r\n');
  assert.equal(head, 'name,note,n');
  assert.equal(r1, `"'=HYPERLINK(""x"")","a;b",3`);
  assert.equal(r2, '"Mo ""Bart""",,0');
  assert.equal(toCsv([]), '');
});

test('Workflows je Firma: Regel laeuft bei passender Anfrage, Entwurf aus einem Satz', async () => {
  const rules = await import('../src/services/rules.js');
  const cid = createClient({ name: 'Elektro Regel', category: 'elektriker', email: 'chef@example.org' });
  const c = get('SELECT * FROM clients WHERE id = ?', cid);
  assert.throws(() => rules.saveRule(cid, { event: 'anfrage', steps: [] }), /Mindestens einen Schritt/);
  assert.throws(() => rules.saveRule(cid, { event: 'anfrage', steps: [{ type: 'webhook', text: 'http://unsicher' }] }), /https/);
  const id = rules.saveRule(cid, { name: 'Notfall', event: 'anfrage', cond_urgent: 1, steps: [{ type: 'aufgabe', text: 'NOTFALL: {name} anrufen ({telefon})' }, { type: 'mail_betrieb', text: '{nachricht}' }] });
  const tasksOf = () => all('SELECT * FROM tasks WHERE client_id = ?', cid);
  assert.equal(await rules.runRules(c, 'anfrage', { name: 'Eva', phone: '0664 1', message: 'Frage', urgent: false, category: 'frage' }), 0);
  assert.equal(await rules.runRules(c, 'anfrage', { name: 'Eva', phone: '0664 1', message: 'Kein Strom!', urgent: true, category: 'notfall' }), 1);
  assert.equal(tasksOf().length, 1);
  assert.equal(tasksOf()[0].title, 'NOTFALL: Eva anrufen (0664 1)');
  assert.equal(tasksOf()[0].priority, 'hoch');
  assert.ok(get("SELECT 1 AS x FROM outbox WHERE recipient = 'chef@example.org' AND body = 'Kein Strom!'"));
  assert.equal(get("SELECT status FROM executions WHERE workflow = 'regel' AND client_id = ?", cid).status, 'ok');
  // ausgeschaltet -> laeuft nicht
  run('UPDATE rules SET active = 0 WHERE id = ?', id);
  assert.equal(await rules.runRules(c, 'anfrage', { name: 'Eva', message: 'x', urgent: true }), 0);
  const d = rules.draftFromText('Wenn ein Termin storniert wird, dem Betrieb Bescheid geben und Aufgabe anlegen');
  assert.equal(d.event, 'storno');
  assert.deepEqual(d.steps.map((s) => s.type), ['mail_betrieb', 'aufgabe']);
});

test('Workflows: ohne Verbindung geht nichts verloren, ein Fehler stoppt die anderen Schritte nicht', async () => {
  const rules = await import('../src/services/rules.js');
  const cid = createClient({ name: 'Ohne Mail GmbH', category: 'installateur' });
  run('UPDATE clients SET email = NULL, notify_email = NULL WHERE id = ?', cid);
  const c = get('SELECT * FROM clients WHERE id = ?', cid);
  const id = rules.saveRule(cid, { name: 'Melden', event: 'buchung', steps: [{ type: 'mail_betrieb', text: 'x' }, { type: 'telegram', text: 'Neue Buchung von {name}' }] });
  assert.equal(await rules.runRules(c, 'buchung', { name: 'Tom', service: 'Wartung', date: '2026-12-20', start: '09:00' }), 1);
  const ex = get("SELECT * FROM executions WHERE workflow = 'regel' AND client_id = ? ORDER BY id DESC", cid);
  assert.equal(ex.status, 'fehler'); // der Betrieb hat keine E-Mail-Adresse ...
  assert.match(ex.detail, /keine E-Mail-Adresse/);
  assert.equal(ex.mode, 'buchung');
  const tasks = all('SELECT * FROM tasks WHERE client_id = ?', cid);
  assert.equal(tasks.length, 1); // ... die Nachricht kommt trotzdem an: ohne Telegram als Aufgabe im Cockpit
  assert.match(tasks[0].title, /Neue Buchung von Tom/);
  assert.equal(tasks[0].priority, 'hoch');
  // Manuell ausfuehren: markiert, Modus "manuell", Hinweis statt Fehler
  await rules.runRules(c, 'buchung', rules.sampleData(rules.getRule(id)), { only: rules.getRule(id) });
  const manual = get("SELECT * FROM executions WHERE workflow = 'regel' AND client_id = ? ORDER BY id DESC", cid);
  assert.equal(manual.mode, 'manuell');
  assert.equal(manual.status, 'ok');
  assert.match(manual.detail, /Telegram nicht verbunden/);
  assert.match(all('SELECT * FROM tasks WHERE client_id = ? ORDER BY id DESC', cid)[0].title, /^\[Probelauf\]/);
  // Entwurf aus einem Satz bekommt einen kurzen Namen
  assert.equal(rules.draftFromText('Wenn jemand ein Angebot will, dem Kunden bestätigen, Aufgabe anlegen und mir sofort Bescheid geben').name, 'Angebot / Preis: Antwort + Aufgabe + Meldung');
});
