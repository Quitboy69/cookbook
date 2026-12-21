// Vorfuehrung: vom Lead ueber die Szenen bis zur Unterschrift – mit den echten Ablaeufen dahinter.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'cockpit-show-'));
process.env.ADMIN_PASSWORD = 'test-passwort-123';
delete process.env.SMTP_HOST;

const http = await import('node:http');
const { createApp } = await import('../src/server.js');
const { all, get, insertRow, run } = await import('../src/db.js');
const { addDays, addMonths, today } = await import('../src/lib/dates.js');
const { serviceState, financeSummary } = await import('../src/services/billing.js');
const catalog = await import('../src/services/catalog.js');
const { SERVICE_TEMPLATES, convertLead, createClient } = await import('../src/services/clients.js');
const { pulseData } = await import('../src/services/pulse.js');
const show = await import('../src/services/show.js');
const { setRuntimeBase } = await import('../src/config.js');

// Tests brauchen kein Internet: Alles ausser dem eigenen Server schlaegt sofort fehl
const realFetch = globalThis.fetch;
globalThis.fetch = (url, options) => (String(url).startsWith('http://127.0.0.1') ? realFetch(url, options) : Promise.reject(new Error('kein Internet im Test')));

let server, base, cookie;
async function req(url, { method = 'GET', form, json, as = cookie, headers = {} } = {}) {
  const res = await fetch(base + url, {
    method, redirect: 'manual',
    headers: { cookie: as || '', ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : json ? { 'content-type': 'application/json' } : {}), ...headers },
    body: form ? new URLSearchParams(form) : json ? JSON.stringify(json) : undefined,
  });
  const text = await res.text();
  return { status: res.status, location: decodeURIComponent(res.headers.get('location') || ''), text, json: () => JSON.parse(text), set: res.headers.get('set-cookie') || '', type: res.headers.get('content-type') || '' };
}
const lead = (more = {}) => insertRow('leads', { name: 'Friseur Huber', category: 'friseur', city: 'Wels', street: 'Rainerstraße 12', lat: 48.1571, lon: 14.0262, lead_score: 90, has_booking: 0, status: 'neu', ...more });
const make = (more = {}, leadRow = null) => {
  const d = show.showDraft(leadRow, more.category);
  return show.showClient(show.saveShow({ ...d, name: 'Studio Muster', ...more }));
};
const SIGN = 'M10 20Q20 5 40 22L60 30L90 12L120 40';
const bookingPackage = () => catalog.products().find((p) => /buchungsbot/i.test(p.name));

before(async () => {
  server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  cookie = (await req('/login', { method: 'POST', form: { password: 'test-passwort-123' }, as: '' })).set.split(';')[0];
});
after(() => server.close());

test('Jede Branche: voller Beispieltag, Absage, drei Angebote, Zusage – mit normalen, kurzen und langen Öffnungszeiten', () => {
  const week = (h) => Object.fromEntries(['mo', 'di', 'mi', 'do', 'fr', 'sa', 'so'].map((d) => [d, h]));
  for (const category of Object.keys(SERVICE_TEMPLATES)) {
    for (const hours of [undefined, week('08:00-12:00, 13:30-19:00'), week('14:00-18:30')]) {
      const c = make({ category, ...(hours ? { hours } : {}) });
      const st = show.showState(c);
      const where = `${category} ${hours?.mo || 'Standard'}`;
      assert.ok(st.day.date > today(), where);
      assert.ok(st.bookings.length >= 1 && st.victim, `${where}: Termin, der absagt`);
      assert.ok(st.day.free >= 1, `${where}: freier Platz zum Selbstbuchen`);
      const sorted = [...st.bookings].sort((a, b) => a.start.localeCompare(b.start));
      sorted.forEach((b, i) => i && assert.ok(b.start >= sorted[i - 1].end, `${where}: Termine überschneiden sich`));
      show.moveShow(c, { to: 3, step: 1 });
      const mid = show.showState(c);
      assert.equal(mid.victim.cancelled, true, where);
      assert.equal(mid.offers.filter((o) => o.status === 'offen').length, 3, `${where}: drei Angebote`);
      show.moveShow(c, { dir: 1 });
      const end = show.showState(c);
      assert.deepEqual([end.step, end.rescue.simulated, end.bookings.filter((b) => b.kind === 'gerettet').length], [2, true, 1], where);
      assert.ok(show.deleteShow(c.id));
    }
  }
  assert.equal(get('SELECT COUNT(*) AS n FROM clients').n, 0);
  assert.equal(get('SELECT COUNT(*) AS n FROM bookings').n, 0);
});

test('Vorführungen zählen nirgends mit und löschen sich nach 30 Tagen', () => {
  const c = make();
  show.moveShow(c, { to: 3, step: 2 });
  const p = pulseData();
  assert.deepEqual([p.numbers.running, p.numbers.today, p.numbers.rescued, p.shops.length], [0, 0, 0, 0]);
  assert.equal(financeSummary().total, 0);
  assert.equal(show.cleanupShows(addDays(today(), 29)), 0);
  assert.equal(show.cleanupShows(addDays(today(), 31)), 1);
  assert.equal(show.showClient(c.id), null);
});

test('Eigene Zahlen: Absagen × Preis × 52 ÷ 12, und ab wann sich das Angebot deckt', () => {
  const c = make();
  show.setNumbers(c, { absagen: 3 });
  show.setNumbers(c, { preis: 45 });
  const st = show.showState(c);
  assert.deepEqual(st.calc, { absagen: 3, preis: 45, monat: 585, jahr: 7020 });
  show.toggleItem(c, bookingPackage().id, true);
  assert.deepEqual([show.showState(c).offer.monthly, show.showState(c).offer.cover], [4900, 2]);
  show.setNumbers(c, { absagen: -5, preis: 'abc' });
  assert.deepEqual(show.showState(c).calc, { absagen: 0, preis: 0, monat: 0, jahr: 0 });
  show.deleteShow(c.id);
});

test('Unterschrift: Lead wird Kunde, Preis stimmt, erster Monat ist verrechnet, kein Gratis-Zeitraum', () => {
  const id = lead();
  const row = get('SELECT * FROM leads WHERE id = ?', id);
  const c = make({ name: 'Friseur Huber', email: 'huber@example.org' }, row);
  assert.equal(c.lead_id, id);
  assert.deepEqual([c.lat, c.lon], [48.1571, 14.0262], 'Lage vom Lead übernommen');
  assert.throws(() => show.signShow(c, { name: 'Maria Huber', path: SIGN }), /mindestens eine Leistung/);
  show.toggleItem(c, bookingPackage().id, true);
  assert.throws(() => show.signShow(c, { name: 'M', path: SIGN }), /Nachnamen/);
  assert.throws(() => show.signShow(c, { name: 'Maria Huber', path: 'M0 0"><script>alert(1)</script>' }), /unterschreiben/);
  const r = show.signShow(c, { name: 'Maria Huber', path: SIGN, netz: true });
  const k = get('SELECT * FROM clients WHERE id = ?', r.clientId);
  assert.deepEqual([k.status, k.monthly_price_cents, k.paid_until, k.contact_person], ['aktiv', 4900, addDays(today(), 14), 'Maria Huber']);
  assert.deepEqual([catalog.clientMeta(k.id).demo, catalog.clientMeta(k.id).netz], [undefined, '1']);
  assert.equal(get('SELECT COUNT(*) AS n FROM bookings WHERE client_id = ?', k.id).n, 0, 'Beispieltermine sind weg');
  assert.equal(get('SELECT COUNT(*) AS n FROM waitlist WHERE client_id = ?', k.id).n, 0);
  const l = get('SELECT * FROM leads WHERE id = ?', id);
  assert.deepEqual([l.status, l.client_id], ['gewonnen', k.id]);
  const inv = get('SELECT * FROM payments WHERE id = ?', r.invoiceId);
  assert.deepEqual([inv.amount_cents, inv.open, inv.period_from, inv.period_to], [4900, 1, today(), addDays(addMonths(today(), 1), -1)]);
  catalog.settleInvoice(inv.id);
  assert.equal(get('SELECT paid_until FROM clients WHERE id = ?', k.id).paid_until, inv.period_to, 'bezahlt bis Ende des ersten Monats');
  const q = get('SELECT * FROM quotes WHERE client_id = ?', k.id);
  assert.deepEqual([q.status, q.signed_name, q.signature], ['angenommen', 'Maria Huber', SIGN]);
  assert.equal(financeSummary().mrr, 4900);
  assert.ok(r.username && r.password.length >= 8);
  // Buehne zeigt die letzte Szene noch, danach ist es ein normaler Kunde
  assert.equal(show.showState(show.showClient(k.id)).scenes[show.showState(show.showClient(k.id)).scene].key, 'start');
  assert.throws(() => show.signShow(show.showClient(k.id), { name: 'Maria Huber', path: SIGN }), /abgeschlossen/);
});

test('Angebot ohne Vorführung annehmen: Startpreis und Angebot werden nicht zusammengezählt', () => {
  const p = bookingPackage();
  const item = { product_id: p.id, area: p.area, name: p.name, billing: 'monatlich', price_cents: 4900, qty: 1 };
  const direct = catalog.acceptQuote(catalog.createQuote({ leadId: lead({ name: 'A' }), title: 'A', items: [item] })).clientId;
  assert.equal(get('SELECT monthly_price_cents AS c FROM clients WHERE id = ?', direct).c, 4900);
  const trial = convertLead(lead({ name: 'B' }));
  catalog.acceptQuote(catalog.createQuote({ clientId: trial, title: 'B', items: [item] }));
  assert.equal(get('SELECT monthly_price_cents AS c FROM clients WHERE id = ?', trial).c, 4900);
  // Wer schon zahlt, bekommt die Zusatzleistung obendrauf
  const old = createClient({ name: 'C', category: 'friseur', monthly_price_cents: 4900 });
  insertRow('payments', { client_id: old, amount_cents: 4900, paid_at: today(), method: 'bar' });
  catalog.acceptQuote(catalog.createQuote({ clientId: old, title: 'C', items: [{ ...item, area: 'social', price_cents: 29900 }] }));
  assert.equal(get('SELECT monthly_price_cents AS c FROM clients WHERE id = ?', old).c, 34800);
});

test('Lead direkt umwandeln, obwohl es eine Vorführung gibt: kein doppelter Kunde', () => {
  const id = lead({ name: 'Kosmetik Lotus', category: 'kosmetik' });
  const c = make({ name: 'Kosmetik Lotus', category: 'kosmetik' }, get('SELECT * FROM leads WHERE id = ?', id));
  assert.equal(convertLead(id), c.id);
  assert.equal(catalog.clientMeta(c.id).demo, undefined);
  assert.equal(get('SELECT COUNT(*) AS n FROM clients WHERE lead_id = ?', id).n, 1);
  assert.equal(serviceState(get('SELECT * FROM clients WHERE id = ?', c.id)).status, 'test');
  assert.equal(all('SELECT * FROM bookings WHERE client_id = ?', c.id).length, 0);
  run('DELETE FROM clients WHERE id = ?', c.id);
});

const csrfOf = async (page = '/admin/show') => (await req(page)).text.match(/name="_csrf" value="([^"]+)"/)[1];

test('Seiten der Vorführung: anlegen, blättern, rechnen, Codes, Fernbedienung, Unterschrift, App', async () => {
  const leadId = lead({ name: 'Studio Seitentest', phone: '07242 1234' });
  const _csrf = await csrfOf();
  const formPage = await req(`/admin/show/neu?lead=${leadId}`);
  assert.equal(formPage.status, 200);
  assert.match(formPage.text, /Studio Seitentest/);
  assert.equal((await req('/admin/show/neu?branche=friseur')).status, 200);
  assert.equal((await req('/admin/show', { as: '' })).status, 303, 'nur angemeldet');
  assert.equal((await req('/admin/show/neu', { method: 'POST', form: { name: 'x' } })).status, 403, 'nur mit gültigem Formular');

  const d = show.showDraft(get('SELECT * FROM leads WHERE id = ?', leadId));
  const form = { _csrf, lead_id: leadId, name: 'Studio Seitentest', category: 'friseur', city: 'Wels', street: 'Rainerstraße 12', contact_person: 'Maria Muster', [`p_${bookingPackage().id}`]: '1' };
  for (const [k, v] of Object.entries(d.hours)) form[`h_${k}`] = v;
  d.services.forEach((x, i) => Object.assign(form, { [`s_name_${i}`]: x.name, [`s_min_${i}`]: x.minutes, [`s_preis_${i}`]: '30,00' }));
  const bad = await req('/admin/show/neu', { method: 'POST', form: { ...form, h_mo: 'ab neun' } });
  assert.match(bad.location, /err=.*Montag/);
  const made = await req('/admin/show/neu', { method: 'POST', form });
  assert.match(made.location, /\/admin\/show\/\d+\/bereit/);
  const id = Number(made.location.match(/show\/(\d+)/)[1]);
  const ready = await req(`/admin/show/${id}/bereit`);
  assert.match(ready.text, /Handys erreichen diesen Computer nicht/);
  const stagePage = await req(`/admin/show/${id}`);
  assert.equal(stagePage.status, 200);
  assert.match(stagePage.text, /noindex/);
  assert.equal((await req(`/admin/show/${id}/stadt`)).status, 503, 'ohne Internet: Nachthimmel statt Stadt');
  const post = (path, json) => req(`/admin/show/${id}/${path}`, { method: 'POST', json: { ...json, _csrf } });
  assert.equal((await req(`/admin/show/${id}/schritt`, { method: 'POST', json: { richtung: 'weiter' } })).status, 403);
  let st = (await post('schritt', { szene: 1 })).json();
  assert.equal(st.scenes[st.scene].key ?? st.scenes[st.scene].id, 'luecken');
  st = (await post('zahlen', { absagen: 4, preis: 45 })).json();
  assert.equal(st.calc.monat, 780);
  assert.equal((await req(`/admin/show/${id}/qr/buchen.svg`)).status, 404, 'kein Code, solange kein Handy den Computer erreicht');
  assert.ok(!st.links.buchen);

  setRuntimeBase('https://probe.trycloudflare.com');
  try {
    st = (await req(`/admin/show/${id}/stand`)).json();
    assert.match(st.links.buchen, /^https:\/\/probe\.trycloudflare\.com\/b\//);
    const code = await req(`/admin/show/${id}/qr/buchen.svg`);
    assert.match(code.type, /svg/);
    // Buchungsseite einer Vorführung: gekennzeichnet und nicht für Suchmaschinen
    const shopPage = await req(new URL(st.links.buchen).pathname, { as: '' });
    assert.match(shopPage.text, /Alle Buchungen hier sind Beispiele/);
    assert.match(shopPage.text, /noindex, nofollow/);
    // Fernbedienung: ohne Anmeldung, nur blättern
    const token = (await req(`/admin/show/${id}/bereit`)).text.match(/\/fern\/([\w-]+)/)?.[1] || show.remoteToken(id);
    assert.equal((await req(`/fern/${token}`, { as: '' })).status, 200);
    assert.equal((await req('/fern/falsch', { as: '' })).status, 404);
    const before = (await req(`/fern/${token}/stand`, { as: '' })).json();
    const after = (await req(`/fern/${token}`, { as: '', method: 'POST', json: { richtung: 'weiter' } })).json();
    assert.ok(after.rev > before.rev && after.say !== '', 'blättert');
    assert.equal(JSON.stringify(after).includes('passwort'), false, 'keine Zugangsdaten auf der Fernbedienung');

    st = (await post('schritt', { szene: 5, schritt: 1 })).json();
    const quoteUrl = new URL(st.links.angebot).pathname;
    const quote = await req(quoteUrl, { as: '' });
    assert.match(quote.text, /Kostenpflichtig beauftragen/);
    assert.match(quote.text, /§ 6 Abs\. 1 Z 27 UStG/, 'österreichischer Hinweis für Kleinunternehmer');
    const unsigned = await req(quoteUrl, { as: '', method: 'POST', form: { name: 'Maria Muster', pfad: '' } });
    assert.match(unsigned.text, /class="an-fehler"/);
    const signed = await req(quoteUrl, { as: '', method: 'POST', form: { name: 'Maria Muster', pfad: SIGN } });
    assert.match(signed.text, /das Angebot ist unterschrieben/);
    const start = new URL(signed.text.match(/href="([^"]+\/app\/start\/[^"]+)"/)[1]).pathname;
    // Anmeldung per Code: einmal
    assert.match((await req(start, { as: '' })).text, /Zu meiner App/);
    const used = await req(start, { as: '', method: 'POST', form: {} });
    assert.equal(used.location, '/app');
    const app = await req('/app', { as: used.set.split(';')[0] });
    assert.match(app.text, /Studio Seitentest/);
    assert.match(app.text, /https:\/\/probe\.trycloudflare\.com\/b\//);
    assert.equal((await req(start, { as: '', method: 'POST', form: {} })).status, 410, 'zweites Mal: abgelaufen');
    // Unterschrift und Bild bleiben beim Angebot
    const q = get('SELECT * FROM quotes WHERE lead_id = ? ORDER BY id DESC', leadId);
    assert.equal(q.status, 'angenommen');
    const inCockpit = await req(`/admin/angebote/${q.id}`);
    assert.match(inCockpit.text, /Angenommen und unterschrieben/);
    assert.ok(inCockpit.text.includes(SIGN), 'Unterschrift ist zu sehen');
    assert.match((await req(quoteUrl, { as: '' })).text, /Unterschrieben/);
    const c = get('SELECT * FROM clients WHERE id = ?', id);
    assert.equal(c.status, 'aktiv');
    const invoice = get('SELECT * FROM payments WHERE client_id = ?', id);
    const printed = await req(`/admin/rechnung/${invoice.id}`);
    assert.match(printed.text, /erster Monat/);
    assert.match(printed.text, /Leistungszeitraum/);
    const standee = await req(`/admin/kunden/${id}/aufsteller`);
    assert.match(standee.text, /gilt nur vorübergehend/, 'warnt vor dem Drucken einer Adresse auf Zeit');
  } finally {
    setRuntimeBase(null);
  }
});

test('Später entscheiden: Angebot bleibt offen, Erinnerung in drei Tagen, Löschen räumt auf', async () => {
  const leadId = lead({ name: 'Studio Später' });
  const c = make({ name: 'Studio Später', category: 'friseur', lead_id: leadId, items: [{ id: bookingPackage().id, cents: 4900 }] }, get('SELECT * FROM leads WHERE id = ?', leadId));
  const _csrf = await csrfOf();
  const res = (await req(`/admin/show/${c.id}/spaeter`, { method: 'POST', json: { _csrf } })).json();
  assert.equal(res.ok, true);
  const q = get('SELECT * FROM quotes WHERE lead_id = ?', leadId);
  assert.equal(q.status, 'gesendet');
  assert.equal(get('SELECT status FROM leads WHERE id = ?', leadId).status, 'interessiert');
  const gone = await req(`/admin/show/${c.id}/loeschen`, { method: 'POST', form: { _csrf } });
  assert.match(gone.location, /\/admin\/show\?/);
  assert.equal(get('SELECT 1 AS x FROM clients WHERE id = ?', c.id), undefined);
  assert.ok(get('SELECT 1 AS x FROM quotes WHERE id = ?', q.id), 'das übergebene Angebot bleibt');
});

test('Texte in Angeboten: interne Hinweise erreichen den Betrieb nicht, auch nicht aus alten Angeboten', () => {
  for (const p of catalog.DEFAULT_PRODUCTS) assert.doesNotMatch(p[4], /Spanne|laut Plan|beherrschst|Startkapital/, p[1]);
  const old = 'Beantwortet Kundenfragen rund um die Uhr (Öffnungszeiten, Preise, FAQ). Spanne laut Plan: 300–600 €.';
  assert.doesNotMatch(catalog.publicText(old), /Spanne/);
  assert.equal(catalog.publicText('Eigener Text'), 'Eigener Text');
  const [item] = catalog.quoteItems({ items_json: JSON.stringify([{ name: 'KI-Chatbot', description: old, price_cents: 45000, billing: 'einmalig' }]) });
  assert.doesNotMatch(item.description, /Spanne/);
});
