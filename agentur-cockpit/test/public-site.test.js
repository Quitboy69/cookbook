// End-to-End fuer die oeffentlichen Teile: Kunden-Website mit Anfrageformular, Widget-API,
// Webhooks (n8n/Make/Zapier), Kunden-Portal, Kill-Switch und CSV-Export.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'cockpit-public-'));
process.env.ADMIN_PASSWORD = 'test-passwort-123';

const http = await import('node:http');
const { createApp } = await import('../src/server.js');
const { all, get } = await import('../src/db.js');
const { webhookToken } = await import('../src/services/automations.js');
const { clientMeta } = await import('../src/services/catalog.js');

let server;
let base;
let cookie = '';
let csrf = '';
let client;
let other;

before(async () => {
  server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

async function req(method, url, { form, json, anonymous = false } = {}) {
  const headers = anonymous ? {} : { cookie };
  let body;
  if (form) {
    headers['content-type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(form).toString();
  } else if (json) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(json);
  }
  const res = await fetch(base + url, { method, headers, body, redirect: 'manual' });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie && !anonymous) cookie = setCookie.split(';')[0];
  return res;
}

const inquiries = (clientId) => all('SELECT * FROM inquiries WHERE client_id = ? ORDER BY id', clientId);

test('Login und zwei Kunden anlegen', async () => {
  let res = await req('POST', '/login', { form: { password: 'test-passwort-123' } });
  assert.equal(res.status, 303);
  csrf = (await (await req('GET', '/admin')).text()).match(/name="_csrf" value="([^"]+)"/)[1];
  for (const name of ['Salon Web', 'Andere Firma']) {
    res = await req('POST', '/admin/kunden/neu', { form: { _csrf: csrf, name, category: 'friseur', city: 'Graz', phone: '0316 1', email: 'salon@example.org' } });
    assert.equal(res.status, 303);
  }
  [client, other] = all('SELECT * FROM clients ORDER BY id');
});

test('Kunden-Website: erst nach Freischaltung sichtbar, Titelbild nur per https', async () => {
  assert.equal((await req('GET', `/w/${client.slug}`, { anonymous: true })).status, 404);

  let res = await req('POST', `/admin/kunden/${client.id}/website`, { form: { _csrf: csrf, site_enabled: '1', site_hero_url: 'http://unsicher.example/bild.jpg' } });
  assert.match(res.headers.get('location'), /err=/);
  res = await req('POST', `/admin/kunden/${client.id}/website`, {
    form: { _csrf: csrf, site_enabled: '1', site_theme: 'elegant', site_tagline: 'Schöne Haare in Graz', site_usps: 'Parkplatz * Barrierefrei' },
  });
  assert.match(res.headers.get('location'), /ok=/);
  assert.equal(clientMeta(client.id).site_theme, 'elegant');

  res = await req('GET', `/w/${client.slug}`, { anonymous: true });
  assert.equal(res.status, 200);
  const page = await res.text();
  assert.match(page, /Schöne Haare in Graz/);
  assert.match(page, /t-elegant/);
  assert.ok(page.includes(`/w/${client.slug}/anfrage`));
});

test('Anfrageformular: Einwilligung, Pruefung, Honeypot, Kategorie', async () => {
  const form = { name: 'Eva', email: 'eva@example.org', message: 'Hätten Sie morgen einen Termin frei?' };
  let res = await req('POST', `/w/${client.slug}/anfrage`, { form, anonymous: true });
  assert.equal(res.status, 400, 'ohne Einwilligung');
  res = await req('POST', `/w/${client.slug}/anfrage`, { form: { ...form, consent: '1', email: '', phone: '' }, anonymous: true });
  assert.equal(res.status, 400, 'ohne Kontaktweg');
  assert.match(await res.text(), /E-Mail oder Telefon/);
  res = await req('POST', `/w/${client.slug}/anfrage`, { form: { ...form, consent: '1', website: 'spam.example' }, anonymous: true });
  assert.equal(res.status, 303, 'Honeypot tut so, als ob');
  assert.equal(inquiries(client.id).length, 0);

  res = await req('POST', `/w/${client.slug}/anfrage`, { form: { ...form, consent: '1' }, anonymous: true });
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), `/w/${client.slug}?gesendet=1#kontakt`);
  const [inq] = inquiries(client.id);
  assert.equal(inq.category, 'termin');
  assert.equal(inq.source, 'website');
  // Eingangsbestaetigung an die Person + Uebersicht an den Betrieb (ohne SMTP nur protokolliert)
  const outbox = all('SELECT recipient FROM outbox').map((o) => o.recipient);
  assert.ok(outbox.includes('eva@example.org'));
  assert.ok(outbox.includes('salon@example.org'));
  assert.equal(get("SELECT COUNT(*) AS n FROM executions WHERE workflow = 'anfrage' AND status = 'ok'").n, 1);
});

test('Widget-API fuer Anfragen (JSON, CORS)', async () => {
  let res = await req('POST', `/api/w/${client.bot_key}/anfrage`, { json: { name: 'Tom', phone: '0664 3', message: 'Was kostet eine Dauerwelle?' }, anonymous: true });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  const { ok, id } = await res.json();
  assert.equal(ok, true);
  assert.equal(get('SELECT category FROM inquiries WHERE id = ?', id).category, 'angebot');
  res = await req('POST', `/api/w/${client.bot_key}/anfrage`, { json: { name: 'Tom' }, anonymous: true });
  assert.equal(res.status, 400);
  assert.equal((await req('POST', '/api/w/gibtsnicht/anfrage', { json: { name: 'x' }, anonymous: true })).status, 404);
});

test('Webhooks: nur mit geheimem Token, legen Leads, Anfragen, Tickets und Daten an', async () => {
  const token = webhookToken();
  assert.ok(token.length >= 20);
  assert.equal((await req('POST', '/hook/falsch/lead', { json: { name: 'X' }, anonymous: true })).status, 404);
  assert.equal((await req('POST', `/hook/${token.slice(0, -1)}x/lead`, { json: { name: 'X' }, anonymous: true })).status, 404);

  let res = await req('POST', `/hook/${token}/lead`, { json: { name: 'Café Neu', website: 'cafe-neu.example', branche: 'restaurant', ort: 'Wien' }, anonymous: true });
  assert.equal(res.status, 200);
  const lead = get('SELECT * FROM leads WHERE id = ?', (await res.json()).id);
  assert.equal(lead.website, 'https://cafe-neu.example');
  assert.equal(lead.category, 'restaurant');
  assert.equal(lead.analysis_queued, 1);
  assert.equal((await req('POST', `/hook/${token}/lead`, { json: {}, anonymous: true })).status, 400);

  res = await req('POST', `/hook/${token}/anfrage`, { json: { client: client.slug, name: 'Lisa', email: 'lisa@example.org', message: 'Notfall: Termin heute noch?' }, anonymous: true });
  assert.equal(res.status, 200);
  assert.equal(get('SELECT urgent FROM inquiries WHERE id = ?', (await res.json()).id).urgent, 1);
  assert.equal((await req('POST', `/hook/${token}/anfrage`, { json: { client: 'unbekannt', name: 'L', message: 'Hallo Welt', phone: '1' }, anonymous: true })).status, 400);

  res = await req('POST', `/hook/${token}/ticket`, { json: { client: client.bot_key, title: 'Drucker geht nicht', priority: 'hoch' }, anonymous: true });
  assert.equal(res.status, 200);
  const task = get('SELECT * FROM tasks WHERE id = ?', (await res.json()).id);
  assert.equal(task.client_id, client.id);
  assert.equal(task.priority, 'hoch');

  res = await req('POST', `/hook/${token}/kunde`, { json: { client: client.slug, phone: '0316 999', email: 'kein-mail' }, anonymous: true });
  assert.equal(res.status, 400);
  res = await req('POST', `/hook/${token}/kunde`, { json: { client: client.slug, phone: '0316 999', status: 'aktiv' }, anonymous: true });
  assert.deepEqual((await res.json()).updated, ['phone']);
  const updated = get('SELECT phone, status FROM clients WHERE id = ?', client.id);
  assert.equal(updated.phone, '0316 999');
  assert.equal(updated.status, 'test', 'Status laesst sich per Webhook nicht aendern');

  res = await req('POST', `/hook/${token}/daten`, { json: { client: client.slug, month: '2026-11', platform: 'instagram', followers: 1200, reach: '8000' }, anonymous: true });
  assert.equal(res.status, 200);
  const stats = get("SELECT * FROM social_stats WHERE client_id = ? AND month = '2026-11'", client.id);
  assert.equal(stats.followers, 1200);
  assert.equal(stats.reach, 8000);
  assert.equal((await req('POST', `/hook/${token}/daten`, { json: { client: client.slug, platform: 'myspace' }, anonymous: true })).status, 400);
});

test('Kunden-Portal: eigener Link, nur eigene Anfragen, nicht einbettbar', async () => {
  assert.equal((await req('GET', '/portal/zu-kurz', { anonymous: true })).status, 404);
  await req('POST', `/admin/kunden/${client.id}/portal`, { form: { _csrf: csrf } });
  await req('POST', `/admin/kunden/${other.id}/portal`, { form: { _csrf: csrf } });
  const token = clientMeta(client.id).portal_token;
  assert.ok(token.length >= 20);

  let res = await req('GET', `/portal/${token}`, { anonymous: true });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  const page = await res.text();
  assert.match(page, /Eva/);
  assert.match(page, /Hallo Eva/, 'Antwortentwurf sichtbar');

  const [inq] = inquiries(client.id);
  res = await req('POST', `/portal/${token}/anfrage/${inq.id}`, { form: { status: 'erledigt' }, anonymous: true });
  assert.equal(res.status, 303);
  assert.equal(get('SELECT status FROM inquiries WHERE id = ?', inq.id).status, 'erledigt');

  // Portal eines anderen Kunden kann fremde Anfragen nicht aendern
  const otherToken = clientMeta(other.id).portal_token;
  await req('POST', `/portal/${otherToken}/anfrage/${inq.id}`, { form: { status: 'neu' }, anonymous: true });
  assert.equal(get('SELECT status FROM inquiries WHERE id = ?', inq.id).status, 'erledigt');
});

test('Kill-Switch: pausierter Kunde -> Website, Portal und API gesperrt', async () => {
  const token = clientMeta(client.id).portal_token;
  let res = await req('POST', `/admin/kunden/${client.id}/status`, { form: { _csrf: csrf, status: 'pausiert' } });
  assert.equal(res.status, 303);
  assert.equal((await req('GET', `/w/${client.slug}`, { anonymous: true })).status, 503);
  assert.equal((await req('GET', `/portal/${token}`, { anonymous: true })).status, 403);
  res = await req('POST', `/api/w/${client.bot_key}/anfrage`, { json: { name: 'Tom', phone: '1', message: 'Hallo, Termin?' }, anonymous: true });
  assert.equal(res.status, 403);
  res = await req('POST', `/w/${client.slug}/anfrage`, { form: { name: 'Eva', phone: '1', message: 'Noch eine Frage', consent: '1' }, anonymous: true });
  assert.equal(res.status, 503);
});

test('CSV-Export nur angemeldet, mit BOM fuer Excel', async () => {
  const anon = await req('GET', '/admin/export/anfragen.csv', { anonymous: true });
  assert.equal(anon.status, 303);
  const res = await req('GET', '/admin/export/anfragen.csv');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/csv/);
  const buf = Buffer.from(await res.arrayBuffer());
  assert.deepEqual([...buf.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.match(buf.toString('utf8'), /Eva/);
});

test('Agentur-Landingpage: ohne Freischaltung nur fuer dich als Vorschau', async () => {
  assert.equal((await req('GET', '/agentur', { anonymous: true })).status, 404);
  assert.equal((await req('GET', '/check', { anonymous: true })).status, 404);
  const res = await req('GET', '/agentur');
  assert.equal(res.status, 200);
  assert.match(await res.text(), /Website-Check/);
  const check = await req('POST', '/check', { form: { name: 'Test', url: 'nicht eine url', consent: '1' } });
  assert.equal(check.status, 400);
});
