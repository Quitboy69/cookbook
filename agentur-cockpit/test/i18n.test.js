// Sprachen: Zu jedem Text gibt es eine passende Uebersetzung, und auf keiner Seite bleibt einer deutsch, der es nicht soll.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'cockpit-i18n-'));
process.env.ADMIN_PASSWORD = 'test-passwort-123';
delete process.env.SMTP_HOST;

const http = await import('node:http');
const { allTexts, gaps, keysOf, sourceFiles } = await import('../scripts/i18n.mjs');
const { BROWSER } = await import('../src/i18n/browser.js');
const { WORDS } = await import('../src/i18n/index.js');
const { LANGS, acceptedLang, collectMissing, count, missing, t, tr, withLang } = await import('../src/lib/i18n.js');
const { createApp } = await import('../src/server.js');
const { get, insertRow, run } = await import('../src/db.js');
const { addDays, formatDateDE, today, weekdayKey } = await import('../src/lib/dates.js');
const { recordPayment } = await import('../src/services/billing.js');
const { cancelBooking, createBooking } = await import('../src/services/bookings.js');
const catalog = await import('../src/services/catalog.js');
const auth = await import('../src/services/client-auth.js');
const { SERVICE_TEMPLATES, createClient, welcome } = await import('../src/services/clients.js');
const { receiveInquiry } = await import('../src/services/inquiries.js');
const { joinWaitlist, saveRetterConfig } = await import('../src/services/retter.js');
const { PRESETS, saveRule } = await import('../src/services/rules.js');
const show = await import('../src/services/show.js');
const social = await import('../src/services/social.js');
const { applyTemplate, TASK_TEMPLATES } = await import('../src/services/tasks.js');
const { saveSettings } = await import('../src/settings.js');

const realFetch = globalThis.fetch;
globalThis.fetch = (url, options) => (String(url).startsWith('http://127.0.0.1') ? realFetch(url, options) : Promise.reject(new Error('kein Internet im Test')));

const OTHERS = Object.keys(LANGS).filter((code) => code !== 'de');
const FORMS = { bs: 3, ro: 3, uk: 3, ar: 5 };
const marks = (text) => (text.match(/\{\d+\}|<\/?\d+\/?>/g) || []).sort().join(' ');
const texts = await allTexts();

test('Jeder Text hat in jeder Sprache eine Übersetzung', () => {
  for (const code of OTHERS) assert.deepEqual(gaps(texts, code, WORDS[code]), [], `${code}: fehlende Texte zeigt „npm run i18n -- ${code}“`);
});

test('Übersetzungen behalten Platzhalter und Tags und haben alle Mehrzahlformen', () => {
  for (const code of OTHERS) {
    for (const [key, text] of Object.entries(WORDS[code])) {
      const forms = text.split('¦');
      assert.ok(forms.length === 1 || forms.length === (FORMS[code] || 2), `${code}: „${key}“ hat ${forms.length} Mehrzahlformen`);
      for (const form of forms) assert.equal(marks(form), marks(key), `${code}: „${key}“`);
      assert.ok(text === text.trim() && text, `${code}: „${key}“ ist leer oder hat Leerraum am Rand`);
    }
  }
});

test('Die Textliste der Browser-Skripte ist aktuell', () => {
  assert.deepEqual(BROWSER, texts.browser, 'bitte „npm run i18n“ ausführen');
});

test('Übliche Leistungen und die Begrüßung gibt es in jeder Sprache', () => {
  for (const code of OTHERS) {
    for (const [name] of Object.values(SERVICE_TEMPLATES).flat()) assert.ok(WORDS[code][name], `${code}: ${name}`);
    for (const formal of [true, false]) {
      const text = tr(welcome('Salon Huber', formal), code);
      assert.ok(text.includes('Salon Huber') && !text.includes('Willkommen'), `${code}: ${text}`);
    }
  }
});

test('Mehrzahl, Datum und Browser-Sprache', () => {
  assert.equal(withLang('bs', () => [1, 3, 5, 21].map((n) => count(n, 'Tag', 'Tage')).join(', ')), '1 dan, 3 dana, 5 dana, 21 dan');
  assert.equal(withLang('en', () => [1, 4].map((n) => count(n, 'Termin', 'Termine')).join(', ')), '1 appointment, 4 appointments');
  assert.match(withLang('tr', () => formatDateDE('2026-12-22', { weekday: true })), /Sal/);
  assert.equal(withLang('en', () => t` ${3} unbekannte Wörter `), ' 3 unbekannte Wörter ', 'ohne Übersetzung bleibt es deutsch');
  assert.equal(acceptedLang('hr-HR,hr;q=0.9,en;q=0.8'), 'bs');
  assert.equal(acceptedLang('fr-FR,fr;q=0.9,uk;q=0.4,en;q=0.3'), 'uk');
  assert.equal(acceptedLang('fr'), 'de');
  assert.equal(tr('Herr Unbekannt', 'en'), 'Herr Unbekannt', 'Namen bleiben');
});

// ---------------------------------------------------------------------------
// Rundgang: jede Seite mit Inhalt in jeder Sprache
// ---------------------------------------------------------------------------
let server, base, cookie, appCookie;
const page = async (url, lang, as = '') => {
  const res = await realFetch(base + url, { redirect: 'manual', headers: { cookie: `${as}; sprache=${lang}` } });
  return { status: res.status, text: await res.text() };
};
const login = async (url, form) => (await realFetch(base + url, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form) })).headers.get('set-cookie').split(';')[0];
const links = { cockpit: [], app: [], shop: [] };

before(async () => {
  server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  saveSettings({ agency_name: 'Agentur Probe', owner_name: 'Kim Probe', agency_city: 'Wels', agency_street: 'Ringstraße 1', agency_postcode: '4600', agency_email: 'probe@example.org', heute_enabled: '1' });
  cookie = await login('/login', { password: 'test-passwort-123' });

  const open = Object.fromEntries(['mo', 'di', 'mi', 'do', 'fr', 'sa', 'so'].map((d) => [d, '08:00-20:00']));
  const shop = (data) => {
    const id = createClient({ opening_hours: open, street: 'Stadtplatz 3', postcode: '4600', city: 'Wels', phone: '07242 123', email: 'salon@example.org', ...data });
    recordPayment(id, { months: 1, method: 'ueberweisung' });
    catalog.setClientMeta(id, { netz: '1', site_enabled: '1' });
    run('UPDATE clients SET lat = 48.1571, lon = ?, about = ?, faq = ? WHERE id = ?', 14.0262 + id / 500, 'Probetext', 'Parken: Im Hof.', id);
    return get('SELECT * FROM clients WHERE id = ?', id);
  };
  const one = shop({ name: 'Salon Probe', category: 'friseur' });
  const two = shop({ name: 'Werkstatt Probe', category: 'kfz' });
  saveRetterConfig(one, { retter: '1', blitz_prozent: '20', blitz_auto: '1' });
  const service = get('SELECT * FROM services WHERE client_id = ? ORDER BY sort LIMIT 1', one.id);
  const day = addDays(today(one.timezone), 2);
  const person = (n) => ({ customer_name: `Person ${n}`, customer_phone: `0660 12345${n}0`, customer_email: `p${n}@example.org` });
  const booked = [1, 2, 3].map((n) => createBooking(one, { service_id: service.id, date: day, start: `1${n}:00`, ...person(n) }, { source: 'widget' }));
  const waiting = joinWaitlist(one, { service_id: service.id, date_from: day, date_to: day, ...person(5) });
  cancelBooking(booked[2].id ?? booked[2], { by: 'kunde' });
  await new Promise((r) => setTimeout(r, 150));
  const offer = get('SELECT * FROM offers LIMIT 1');

  for (const message of ['Mein Auto springt nicht an, dringend!', 'Was kostet ein Service?', 'Ich bin unzufrieden mit der Arbeit.']) await receiveInquiry(two, { name: 'Person 7', phone: '0660 1234570', message }, { source: 'formular' });
  PRESETS.forEach((p) => saveRule(two.id, p));
  Object.keys(TASK_TEMPLATES).forEach((key) => applyTemplate(key, one.id, today()));
  insertRow('it_assets', { client_id: one.id, kind: 'geraet', name: 'Kasse', expires_on: day });
  insertRow('expenses', { spent_on: today(), category: 'software', description: 'Probe', amount_cents: 900 });
  insertRow('social_competitors', { client_id: one.id, name: 'Mitbewerb', followers: 100 });
  for (const month of ['2026-10', '2026-11']) social.upsertSocialStats(one.id, month, 'instagram', { followers: 100, reach: 500, impressions: 900, engagement: 3 });
  for (const status of Object.keys(social.POST_STATUS)) insertRow('social_posts', { client_id: one.id, title: 'Probe', status, planned_date: day, planned_time: '09:00', reach: 10, likes: 2 });
  insertRow('outbox', { recipient: 'p@example.org', subject: 'Probe', body: 'Probe', status: 'gespeichert' });

  const lead = insertRow('leads', { name: 'Friseur Probe', category: 'friseur', city: 'Wels', phone: '07242 5', status: 'neu', has_booking: 0, lead_score: 80, web_score: 40, analyzed_at: '2026-12-01 10:00:00', analysis_json: JSON.stringify({ hasWebsite: false, reachable: false, booking: { detected: false }, findings: [] }), next_action_at: today() });
  const items = catalog.products().slice(0, 4).map((p) => ({ product_id: p.id, area: p.area, name: p.name, billing: p.billing, price_cents: p.price_cents, qty: 1 }));
  const quotes = [catalog.createQuote({ clientId: one.id, title: 'Probe', items }), catalog.createQuote({ leadId: lead, title: 'Probe', items })];
  run("UPDATE quotes SET status = 'gesendet' WHERE id = ?", quotes[1]);
  const demo = show.saveShow({ ...show.showDraft(null, 'friseur'), name: 'Vorführung Probe', city: 'Wels', street: 'Ringstraße 2' });
  const invoice = get('SELECT id FROM payments LIMIT 1').id;

  const access = auth.createLogin(one);
  appCookie = await login('/app/login', { benutzer: access.username, passwort: access.password });
  const weekday = weekdayKey(day);
  assert.ok(weekday);
  links.cockpit = [
    '/admin', '/admin/anfragen', '/admin/angebote', `/admin/angebote/${quotes[0]}`, `/admin/angebote/${quotes[1]}`, '/admin/angebote/neu', '/admin/aufgaben', '/admin/automationen', `/admin/automationen?kunde=${two.id}`,
    '/admin/automationen/system', '/admin/buchungen', '/admin/buchungen?zeitraum=alle', '/admin/einstellungen', '/admin/finanzen', '/admin/kalender', '/admin/kalender?ansicht=monat', '/admin/kunden', `/admin/kunden/${one.id}`, `/admin/kunden/${two.id}`,
    `/admin/kunden/${one.id}/aufsteller`, `/admin/kunden/${one.id}/website`, '/admin/kunden/neu', '/admin/leads', `/admin/leads/${lead}`, '/admin/leads/neu', '/admin/leads/suche', '/admin/leistungen', '/admin/live', '/admin/live/daten', '/admin/mehr', '/admin/online', '/admin/online/stand',
    '/admin/protokoll', `/admin/rechnung/${invoice}`, '/admin/show', '/admin/show/neu', `/admin/show/${demo}`, `/admin/show/${demo}/anpassen`, `/admin/show/${demo}/bereit`, `/admin/show/${demo}/stand`, `/admin/show/${demo}/stadt`, `/fern/${show.remoteToken(demo)}`,
    '/admin/social', '/admin/social?ansicht=statistik', `/admin/social?kunde=${one.id}`, '/admin/suche?q=probe', '/admin/tour', '/nicht-da', '/admin/kunden/9999',
  ];
  links.app = ['/app', '/app/luecken', '/app/termine', '/app/anfragen', '/app/leistungen', '/app/zeiten', '/app/konto'];
  links.shop = [
    `/b/${one.slug}`, `/b/${two.slug}`, `/b/${one.slug}/impressum`, `/b/${one.slug}/datenschutz`, `/api/w/${one.bot_key}/config`, `/api/w/${one.bot_key}/tage?service=${service.id}`, `/api/w/${one.bot_key}/slots?service=${service.id}&date=${day}`,
    '/heute', '/heute?m=1', '/heute/datenschutz', '/heute.webmanifest', '/api/heute', '/api/heute/stadt', `/warteliste/${waiting.token}`, `/retten/${offer.token}`, `/api/retten/${offer.token}`,
    ...['', '.ics'].map((end) => `/${end ? 'termin' : 'storno'}/${get('SELECT cancel_token FROM bookings WHERE client_id = ? ORDER BY id LIMIT 1', one.id).cancel_token}${end}`), '/termin/gibt-es-nicht.ics', '/b/gibt-es-nicht',
  ];
});
after(() => server.close());

/** Eigene Texte des Programms, die niemand markiert hat. Namen, Eingaben und Kennwoerter wie "widget" duerfen unuebersetzt sein. */
const NAMES = ['Starter', 'Wels'];
const unmarked = new Set(sourceFiles().flatMap((f) => keysOf(path.resolve(import.meta.dirname, '..', f)).loose).filter((text) => /[A-ZÄÖÜ]\p{Ll}|\p{Ll} \p{L}/u.test(text) && !NAMES.includes(text)));

async function walk(urls, lang, as) {
  collectMissing(true);
  const bad = [];
  for (const url of urls) {
    const { status, text } = await page(url, lang, as);
    if (status >= 300 && !(status < 500 && /9999|nicht/.test(url)) && !url.endsWith('/stadt')) bad.push(`${status} ${url}`);
    if (status === 200 && text.startsWith('<!DOCTYPE html>') && !/datenschutz|impressum|rechnung|website$/.test(url)) {
      const head = text.slice(0, 200);
      assert.ok(head.includes(`<html lang="${lang}"`), `${url}: ${head.slice(0, 60)}`);
      assert.equal(head.includes('dir="rtl"'), Boolean(LANGS[lang].rtl), url);
    }
  }
  collectMissing(false);
  assert.deepEqual(bad, [], lang);
  const open = [...missing].filter(([key, kind]) => kind !== 'wert' || unmarked.has(key)).map(([key, kind]) => `${kind}: ${key}`);
  assert.deepEqual(open, [], `${lang}: Diese Texte erscheinen auf Deutsch`);
}

test('Cockpit und Kunden-App: keine Seite mit fehlender Übersetzung', async () => {
  for (const lang of OTHERS.filter((code) => LANGS[code].ui)) {
    await walk(['/login', '/app', '/app/start/gibt-es-nicht'], lang, '');
    await walk(links.cockpit, lang, cookie);
    await walk(links.app, lang, appCookie);
  }
});

test('Seiten für die Kundschaft: alle Sprachen, Arabisch von rechts nach links', async () => {
  for (const lang of OTHERS) await walk(links.shop, lang, '');
});

test('Auf Deutsch ändert sich nichts', async () => {
  for (const url of links.cockpit) {
    const { status, text } = await page(url, 'de', cookie);
    assert.ok(status < 500 || url.endsWith('/stadt'), url);
    if (text.startsWith('<!DOCTYPE html>')) assert.ok(text.includes('<html lang="de"'), url);
  }
});
