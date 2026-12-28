// End-to-End: echter Server, Login, Kunde anlegen, Buchung ueber die Widget-API, Kill-Switch.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'cockpit-app-'));
process.env.ADMIN_PASSWORD = 'test-passwort-123';

const http = await import('node:http');
const { createApp } = await import('../src/server.js');
const { get } = await import('../src/db.js');
const { addDays, today } = await import('../src/lib/dates.js');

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

async function req(method, url, { form, json, text } = {}) {
  const headers = { cookie };
  let body;
  if (form) {
    headers['content-type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(form).toString();
  } else if (json) {
    headers['content-type'] = 'text/plain';
    body = JSON.stringify(json);
  } else if (text) body = text;
  const res = await fetch(base + url, { method, headers, body, redirect: 'manual' });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  return res;
}

test('Admin ist geschuetzt, Login funktioniert', async () => {
  let res = await req('GET', '/admin');
  assert.equal(res.status, 303);
  assert.match(res.headers.get('location'), /^\/login/);
  res = await req('POST', '/login', { form: { password: 'falsch' } });
  assert.equal(res.status, 401);
  res = await req('POST', '/login', { form: { password: 'test-passwort-123' } });
  assert.equal(res.status, 303);
  res = await req('GET', '/admin');
  assert.equal(res.status, 200);
  csrf = (await res.text()).match(/name="_csrf" value="([^"]+)"/)[1];
  assert.ok(csrf);
});

test('POST ohne CSRF-Token wird abgelehnt', async () => {
  const res = await req('POST', '/admin/kunden/neu', { form: { name: 'Hacker' } });
  assert.equal(res.status, 403);
});

test('Kunde anlegen, Termin buchen, Kill-Switch', async () => {
  let res = await req('POST', '/admin/kunden/neu', { form: { _csrf: csrf, name: 'Testsalon <b>', category: 'friseur', phone: '0123 4567' } });
  assert.equal(res.status, 303);
  const id = Number(res.headers.get('location').match(/kunden\/(\d+)/)[1]);
  const client = get('SELECT * FROM clients WHERE id = ?', id);
  assert.equal(client.status, 'test');

  // Name wird escaped ausgegeben
  const detail = await (await req('GET', `/admin/kunden/${id}`)).text();
  assert.ok(detail.includes('Testsalon &lt;b&gt;'));
  assert.ok(!detail.includes('Testsalon <b>'));

  // Jeden Tag 09-18 Uhr geoeffnet, damit der Test immer freie Zeiten findet
  const hours = Object.fromEntries(['mo', 'di', 'mi', 'do', 'fr', 'sa', 'so'].map((k) => [`h_${k}`, '09:00-18:00']));
  res = await req('POST', `/admin/kunden/${id}`, { form: { _csrf: csrf, section: 'bot', ...hours, capacity: '1', slot_interval: '30', min_notice_hours: '0', max_days_ahead: '30', brand_color: '#112233', timezone: 'Europe/Berlin' } });
  assert.match(res.headers.get('location'), /ok=/);

  const key = client.bot_key;
  const cfg = await (await req('GET', `/api/w/${key}/config`)).json();
  assert.equal(cfg.active, true);
  assert.ok(cfg.services.length > 0);
  const service = cfg.services[0];

  const date = addDays(today('Europe/Berlin'), 2);
  const slots = await (await req('GET', `/api/w/${key}/slots?service=${service.id}&date=${date}`)).json();
  assert.ok(slots.slots.includes('09:00'));

  const booking = { service_id: service.id, date, start: '09:00', customer_name: 'Erika Muster', customer_phone: '0170 1234567', consent: true };
  res = await req('POST', `/api/w/${key}/buchen`, { json: booking });
  assert.equal(res.status, 200);
  const ok = await res.json();
  assert.equal(ok.ok, true);
  assert.match(ok.booking.cancelUrl, /\/storno\//);

  // gleicher Slot nochmal -> abgelehnt
  res = await req('POST', `/api/w/${key}/buchen`, { json: { ...booking, customer_name: 'Zweite Person' } });
  assert.equal(res.status, 409);

  // Kalender-Abo enthaelt den Termin
  const ics = await (await req('GET', `/kalender/${client.calendar_token}.ics`)).text();
  assert.match(ics, /Erika Muster/);

  // Pausieren -> Buchung gesperrt
  res = await req('POST', `/admin/kunden/${id}/status`, { form: { _csrf: csrf, status: 'pausiert' } });
  assert.equal(res.status, 303);
  const paused = await (await req('GET', `/api/w/${key}/config`)).json();
  assert.equal(paused.active, false);
  res = await req('POST', `/api/w/${key}/buchen`, { json: { ...booking, start: '10:00' } });
  assert.equal(res.status, 403);
  const page = await (await req('GET', `/b/${client.slug}`)).text();
  assert.match(page, /derzeit nicht verfügbar/);

  // Zahlung -> Bot laeuft wieder, Rechnung abrufbar
  res = await req('POST', `/admin/kunden/${id}/zahlung`, { form: { _csrf: csrf, monate: '1', methode: 'ueberweisung' } });
  assert.equal(res.status, 303);
  assert.equal((await (await req('GET', `/api/w/${key}/config`)).json()).active, true);
  const payment = get('SELECT * FROM payments WHERE client_id = ?', id);
  assert.match(payment.invoice_no, /^RE-\d{4}-0001$/);
  assert.equal((await req('GET', `/admin/rechnung/${payment.id}`)).status, 200);

  // Storno durch Endkunden
  const token = ok.booking.cancelUrl.split('/storno/')[1];
  res = await req('POST', `/storno/${token}`);
  assert.equal(res.status, 200);
  assert.equal(get('SELECT status FROM bookings WHERE cancel_token = ?', token).status, 'storniert');
});

test('Markierte Adresse aus einem anderen Programm füllt das Lead-Formular', async () => {
  const value = (html, name) => html.match(new RegExp(`name="${name}"[^>]*value="([^"]*)"`))?.[1] ?? html.match(new RegExp(`value="([^"]*)"[^>]*name="${name}"`))?.[1];
  const page = await (await req('GET', `/admin/leads/neu?text=${encodeURIComponent('Salon Mitte, Stadtplatz 12, 4600 Wels, 07242 123456')}`)).text();
  assert.deepEqual(['name', 'street', 'postcode', 'city', 'phone'].map((n) => value(page, n)), ['Salon Mitte', 'Stadtplatz 12', '4600', 'Wels', '07242 123456']);
  assert.equal(value(await (await req('GET', '/admin/leads/neu?text=Barbershop%20Klinge')).text(), 'name'), 'Barbershop Klinge');
});

test('Alle Admin-Seiten laden', async () => {
  for (const url of ['/admin', '/admin/leads', '/admin/leads/suche', '/admin/leads/neu', '/admin/kunden', '/admin/buchungen', '/admin/finanzen', '/admin/protokoll', '/admin/einstellungen']) {
    const res = await req('GET', url);
    assert.equal(res.status, 200, url);
  }
});
