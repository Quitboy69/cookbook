// Desktop-Start ohne .env: Ersteinrichtung, Zugangsdaten im Cockpit, Passwortwechsel.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'cockpit-setup-'));
delete process.env.ADMIN_PASSWORD;
delete process.env.GEMINI_API_KEY;
delete process.env.BASE_URL;

const http = await import('node:http');
const { createApp } = await import('../src/server.js');
const { config } = await import('../src/config.js');

let server;
let base;
let cookie = '';
let csrf = '';

before(async () => {
  server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

async function req(method, url, { form, headers = {} } = {}) {
  const h = { cookie, ...headers };
  let body;
  if (form) {
    h['content-type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(form).toString();
  }
  const res = await fetch(base + url, { method, headers: h, body, redirect: 'manual' });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  return res;
}

async function readCsrf(url = '/admin/einstellungen') {
  const res = await req('GET', url);
  assert.equal(res.status, 200);
  const text = await res.text();
  csrf = text.match(/name="_csrf" value="([^"]+)"/)[1];
  return text;
}

test('Ohne Passwort fuehrt der Login zur Einrichtung', async () => {
  let res = await req('GET', '/login');
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), '/einrichtung');
  res = await req('GET', '/einrichtung');
  assert.equal(res.status, 200);
  assert.match(await res.text(), /Passwort/);
});

test('Einrichtung von fremder Seite oder ueber Proxy wird abgelehnt', async () => {
  const form = { password: 'geheim-12345', password2: 'geheim-12345', agency_name: 'X' };
  let res = await req('POST', '/einrichtung', { form, headers: { origin: 'https://evil.example' } });
  assert.equal(res.status, 403);
  res = await req('POST', '/einrichtung', { form, headers: { 'x-forwarded-for': '203.0.113.9' } });
  assert.equal(res.status, 403);
  res = await req('POST', '/einrichtung', { form: { ...form, password2: 'anders-12345' } });
  assert.equal(res.status, 400);
  res = await req('POST', '/einrichtung', { form: { ...form, password: 'kurz', password2: 'kurz' } });
  assert.equal(res.status, 400);
});

test('Einrichtung setzt Passwort und meldet an', async () => {
  let res = await req('POST', '/einrichtung', { form: { password: 'geheim-12345', password2: 'geheim-12345', agency_name: 'Testagentur' } });
  assert.equal(res.status, 303);
  assert.match(res.headers.get('location'), /^\/admin\?ok=/);
  const text = await readCsrf('/admin');
  assert.match(text, /Testagentur/);
  assert.match(text, /nur auf diesem Computer/);
  // Danach ist die Einrichtung gesperrt
  res = await req('GET', '/einrichtung');
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), '/login');
});

test('Zugangsdaten im Cockpit speichern – Geheimes wird nicht angezeigt', async () => {
  await readCsrf();
  let res = await req('POST', '/admin/einstellungen/verbindungen', {
    form: { _csrf: csrf, base_url: 'https://termine.beispiel.at/', gemini_api_key: 'AIza-geheim-123', smtp_host: '', gemini_model: '' },
  });
  assert.equal(res.status, 303);
  assert.equal(config.baseUrl, 'https://termine.beispiel.at');
  assert.equal(config.gemini.apiKey, 'AIza-geheim-123');
  assert.equal(config.gemini.model, 'gemini-flash-lite-latest');
  const page = await readCsrf();
  assert.ok(!page.includes('AIza-geheim-123'));
  assert.match(page, /gespeichert – leer lassen/);

  // Leeres Feld behaelt den Schluessel, Haken entfernt ihn
  await req('POST', '/admin/einstellungen/verbindungen', { form: { _csrf: csrf, base_url: 'https://termine.beispiel.at', gemini_api_key: '' } });
  assert.equal(config.gemini.apiKey, 'AIza-geheim-123');
  await req('POST', '/admin/einstellungen/verbindungen', { form: { _csrf: csrf, base_url: '', gemini_api_key: '', clear_gemini_api_key: '1' } });
  assert.equal(config.gemini.apiKey, '');
  assert.match(config.baseUrl, /^http:\/\/localhost:/);

  // Ungueltige Adresse wird abgelehnt
  res = await req('POST', '/admin/einstellungen/verbindungen', { form: { _csrf: csrf, base_url: 'javascript:alert(1)' } });
  assert.match(res.headers.get('location'), /err=/);
  assert.match(config.baseUrl, /^http:\/\/localhost:/);
});

test('Passwort aendern', async () => {
  await readCsrf();
  let res = await req('POST', '/admin/einstellungen/passwort', { form: { _csrf: csrf, current: 'falsch', password: 'neues-pass-999', password2: 'neues-pass-999' } });
  assert.match(res.headers.get('location'), /err=/);
  res = await req('POST', '/admin/einstellungen/passwort', { form: { _csrf: csrf, current: 'geheim-12345', password: 'neues-pass-999', password2: 'neues-pass-999' } });
  assert.match(res.headers.get('location'), /ok=/);
  cookie = '';
  res = await req('POST', '/login', { form: { password: 'geheim-12345' } });
  assert.equal(res.status, 401);
  res = await req('POST', '/login?next=/admin/leads', { form: { password: 'neues-pass-999' } });
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), '/admin/leads');
});
