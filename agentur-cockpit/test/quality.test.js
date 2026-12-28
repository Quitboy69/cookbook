// Regressionstests aus dem Komplett-Check (Browser-Durchlauf aller Seiten und Buttons).
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'cockpit-quality-'));
process.env.ADMIN_PASSWORD = 'test-passwort-123';

const http = await import('node:http');
const { createApp } = await import('../src/server.js');
const { all, get } = await import('../src/db.js');
const { sourceLabel } = await import('../src/lib/sources.js');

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

test('Leere Felder erscheinen nie als Text „null“ (Buchung ohne Vorschlag in der Nähe)', async () => {
  const dir = new URL('../public/', import.meta.url);
  const read = (name) => readFileSync(new URL(name, dir), 'utf8');
  const { inhalt } = await import(`data:text/javascript,${encodeURIComponent(read('netz.js').replace(/^import .*$/m, 'const count = String, t = String;'))}`);
  assert.deepEqual(inhalt(['Text', null, [undefined, false, '', ['Zahl', 0]]]), ['Text', 'Zahl', 0]);
  assert.match(read('heute.js'), /sheet\.replaceChildren\(.*\.\.\.inhalt\(content\)\);/);

  // Der Browser schreibt null als Wort auf die Seite. Deshalb darf kein direkt eingesetzter Teil leer sein.
  const parts = (code, from) => {
    const list = [];
    let [depth, quote, start] = [0, '', from];
    for (let i = from; i < code.length; i++) {
      const c = code[i];
      if (quote) {
        if (c === '\\') i++;
        else if (c === quote) quote = '';
      } else if ('\'"`'.includes(c)) quote = c;
      else if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c) && !depth--) return [...list, code.slice(start, i).trim()];
      else if (c === ',' && !depth) { list.push(code.slice(start, i).trim()); start = i + 1; }
    }
    return list;
  };
  for (const name of readdirSync(dir).filter((f) => f.endsWith('.js'))) {
    const code = read(name);
    for (const m of code.matchAll(/\.(?:replaceChildren|append|prepend|after|before|replaceWith)\(/g)) {
      const empty = parts(code, m.index + m[0].length).filter((p) => /(?:^|[:?|&]\s*)(?:null|undefined|false)$/.test(p));
      assert.deepEqual(empty, [], `${name}, Zeile ${code.slice(0, m.index).split('\n').length}`);
    }
  }
});

test('Langsame Aktionen zeigen eine Ladeanzeige, Buttons werden gegen Doppelklick gesperrt', async () => {
  const page = await (await req('GET', '/admin/leads/suche')).text();
  assert.match(page, /data-busy="Suche läuft/);
  assert.match(page, /addEventListener\('submit'/);
});

test('iPhone-App: Cockpit installierbar (Manifest, Symbol, Vollbild), Tab-Leiste mit „Mehr“', async () => {
  const m = await fetch(base + '/manifest.webmanifest');
  assert.equal(m.status, 200);
  assert.match(m.headers.get('content-type'), /manifest\+json/);
  const man = await m.json();
  assert.equal(man.start_url, '/admin');
  assert.equal(man.display, 'standalone');
  const icon = await fetch(base + man.icons[0].src);
  assert.equal(icon.headers.get('content-type'), 'image/png');
  assert.equal((await fetch(base + '/icons/cockpit-180.png')).status, 200);
  const dash = await (await req('GET', '/admin')).text();
  assert.match(dash, /rel="manifest" href="\/manifest\.webmanifest"/);
  assert.match(dash, /apple-mobile-web-app-capable/);
  assert.match(dash, /viewport-fit=cover/);
  assert.match(dash, /class="tabbar"[\s\S]*href="\/admin\/mehr"/);
  const more = await (await req('GET', '/admin/mehr')).text();
  for (const href of ['/admin/finanzen', '/admin/kalender', '/admin/anfragen', '/admin/einstellungen', '/logout']) assert.ok(more.includes(href), href);
  // Website-Vorschau: Weg zurück ins Cockpit (in der App gibt es keine Browser-Zurück-Taste)
  const c = get('SELECT id FROM clients');
  assert.match(await (await req('GET', `/admin/kunden/${c.id}/website`)).text(), new RegExp(`href="/admin/kunden/${c.id}" class="pv-back"`));
});

test('Kunden-App der Betriebe bleibt wie vorher: keine Cockpit-App-Daten, kein eigenes Manifest', async () => {
  const app = await (await fetch(base + '/app')).text();
  assert.match(app, /Anmelden/);
  assert.doesNotMatch(app, /rel="manifest"|apple-mobile-web-app|viewport-fit=cover|class="tabbar"/);
  assert.equal((await fetch(base + '/app/manifest.webmanifest')).status, 404);
});
