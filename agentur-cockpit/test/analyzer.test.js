import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeHtml, analyzeWebsite, buildFindings, computeLeadScore, detectBookingProvider, extractText } from '../src/services/analyzer.js';

const MODERN = `<!doctype html><html lang="de"><head>
<title>Salon Sonne – Friseur in Linz</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="Ihr Friseur in Linz">
<meta property="og:title" content="Salon Sonne">
<link rel="icon" href="/favicon.ico">
<script type="application/ld+json">{"@type":"HairSalon"}</script>
</head><body>
<h1>Salon Sonne</h1><p>Öffnungszeiten: Mo–Fr 9–18 Uhr. Preise ab 25 €.</p>
<a href="tel:+43732123">Anrufen</a> <a href="https://www.instagram.com/salonsonne">Instagram</a>
<a href="https://www.treatwell.at/ort/salon-sonne/">Online buchen</a>
<a href="/impressum">Impressum</a> <a href="/datenschutz">Datenschutz</a>
<p>&copy; 2026 Salon Sonne</p></body></html>`;

const OLD = `<html><head><title>Haarstudio</title><link href="https://fonts.googleapis.com/css?family=Lato" rel="stylesheet"></head>
<body><table><tr><td><img src="a.jpg"><img src="b.jpg"><img src="c.jpg"><img src="d.jpg">
Termine nur nach telefonischer Vereinbarung.</td></tr></table>
<a href="https://wa.me/43664123">WhatsApp</a> <a href="termine.html">Termin buchen</a> © 2014</body></html>`;

test('moderne Seite mit Treatwell', () => {
  const a = analyzeHtml(MODERN, { url: 'https://salon-sonne.at/', status: 200 });
  assert.equal(a.booking.detected, true);
  assert.equal(a.booking.provider, 'Treatwell');
  assert.equal(a.viewport, true);
  assert.equal(a.https, true);
  assert.equal(a.impressum, true);
  assert.equal(a.datenschutz, true);
  assert.equal(a.phoneLink, true);
  assert.equal(a.structuredData, true);
  assert.equal(a.copyrightYear, 2026);
  assert.equal(a.socials.instagram, 'https://www.instagram.com/salonsonne');
});

test('alte Seite: viele Befunde, WhatsApp, Unterseite als Kandidat', () => {
  const a = analyzeHtml(OLD, { url: 'http://haarstudio.example/', status: 200, responseMs: 4000 });
  assert.equal(a.booking.detected, false);
  assert.equal(a.https, false);
  assert.equal(a.viewport, false);
  assert.equal(a.googleFonts, true);
  assert.equal(a.copyrightYear, 2014);
  assert.ok(a.socials.whatsapp);
  assert.deepEqual(a.bookingCandidates, ['http://haarstudio.example/termine.html']);
  const titles = buildFindings({ ...a, hasWebsite: true }).map((f) => f.title);
  for (const t of ['Keine Online-Terminbuchung', 'Keine sichere Verbindung (HTTPS)', 'Nicht für Smartphones optimiert', 'Google Fonts werden extern geladen']) {
    assert.ok(titles.includes(t), t);
  }
  assert.ok(titles.some((t) => t.startsWith('Wirkt veraltet')));
});

test('Buchungssystem auf Unterseite wird gefunden', async () => {
  const pages = {
    'https://haarstudio.example': { ok: true, status: 200, finalUrl: 'https://haarstudio.example/', contentType: 'text/html', body: OLD.replace('http://', 'https://'), ms: 300, bytes: 900 },
    'https://haarstudio.example/termine.html': { ok: true, status: 200, finalUrl: 'https://haarstudio.example/termine.html', contentType: 'text/html', body: '<iframe src="https://connect.shore.com/widget/haarstudio"></iframe>' },
  };
  const fetcher = async (url) => {
    const p = pages[url.replace(/\/$/, '')] || pages[url];
    if (!p) throw new Error('404 ' + url);
    return p;
  };
  const a = await analyzeWebsite('https://haarstudio.example', { fetcher });
  assert.equal(a.booking.detected, true);
  assert.equal(a.booking.provider, 'Shore');
  assert.equal(computeLeadScore({}, a), 10);
});

test('keine Website / nicht erreichbar', async () => {
  const none = await analyzeWebsite('');
  assert.equal(none.hasWebsite, false);
  assert.equal(computeLeadScore({ phone: '1' }, none), 80);
  const down = await analyzeWebsite('https://kaputt.example', { fetcher: async () => { throw Object.assign(new Error('x'), { cause: { code: 'ENOTFOUND' } }); } });
  assert.equal(down.reachable, false);
  assert.equal(down.error, 'Domain existiert nicht');
  assert.ok(down.findings.some((f) => f.title === 'Website nicht erreichbar'));
});

test('Hilfsfunktionen', () => {
  assert.equal(detectBookingProvider('https://www.planity.com/salon-x'), 'Planity');
  assert.equal(detectBookingProvider('https://example.com'), null);
  assert.equal(extractText('<p>Hallo&nbsp;<b>Welt</b></p><script>x()</script>'), 'Hallo Welt');
});
