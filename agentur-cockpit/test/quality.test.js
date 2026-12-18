// Regressionstests aus dem Komplett-Check (Browser-Durchlauf aller Seiten und Buttons).
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'cockpit-quality-'));
process.env.ADMIN_PASSWORD = 'test-passwort-123';

const http = await import('node:http');
const { createApp } = await import('../src/server.js');
const { all, get } = await import('../src/db.js');
const { sourceLabel } = await import('../src/services/bookings.js');

let server;
let base;
const admin = { cookie: '', csrf: '' };

before(async () => {
  server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

async function req(method, url, form) {
  const headers = { cookie: admin.cookie };
  let body;
  if (form) {
    headers['content-type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams({ _csrf: admin.csrf, ...form }).toString();
  }
  const res = await fetch(base + url, { method, headers, body, redirect: 'manual' });
  const set = res.headers.get('set-cookie');
  if (set) admin.cookie = set.split(';')[0];
  return res;
}

test('Anmelden und eine Firma anlegen', async () => {
  assert.equal((await req('POST', '/login', { password: 'test-passwort-123' })).status, 303);
  admin.csrf = (await (await req('GET', '/admin')).text()).match(/name="_csrf" value="([^"]+)"/)[1];
  await req('POST', '/admin/kunden/neu', { name: 'Friseur Haarscharf', category: 'friseur', city: 'Graz', phone: '0316 1', email: 'salon@example.org' });
  assert.equal(all('SELECT id FROM clients').length, 1);
});

test('IT-Inventar ohne Kunde: klare Meldung statt Serverfehler', async () => {
  const res = await req('POST', '/admin/it-inventar', { client_id: '', kind: 'lizenz', name: 'M365' });
  assert.equal(res.status, 303);
  assert.match(decodeURIComponent(res.headers.get('location')), /Kunden wählen/);
  assert.equal(get('SELECT COUNT(*) AS n FROM it_assets').n, 0);
  const c = get('SELECT id FROM clients');
  assert.equal((await req('POST', '/admin/it-inventar', { client_id: String(c.id), kind: 'lizenz', name: 'M365' })).status, 303);
  assert.equal(get('SELECT COUNT(*) AS n FROM it_assets').n, 1);
  assert.match(await (await req('GET', '/admin/aufgaben')).text(), /<select name="client_id" required>/);
});

test('Unbekannte Adresse: gestaltete 404-Seite mit Titel', async () => {
  const res = await fetch(base + '/gibt-es-nicht');
  assert.equal(res.status, 404);
  const t = await res.text();
  assert.match(t, /<title>Seite nicht gefunden<\/title>/);
  assert.match(t, /<meta name="viewport"/);
});

test('Buchungsquelle wird verstaendlich angezeigt', () => {
  assert.equal(sourceLabel('admin'), 'im Cockpit eingetragen');
  assert.equal(sourceLabel('betrieb'), 'vom Betrieb (Kunden-App)');
  assert.equal(sourceLabel('seite'), 'Online (Buchungsseite)');
  assert.equal(sourceLabel('unbekannt'), 'unbekannt');
});

test('Langsame Aktionen zeigen eine Ladeanzeige, Buttons werden gegen Doppelklick gesperrt', async () => {
  const page = await (await req('GET', '/admin/leads/suche')).text();
  assert.match(page, /data-busy="Suche läuft/);
  assert.match(page, /addEventListener\('submit'/);
});
