// Installierbares Cockpit (iPhone-Home-Bildschirm, Mac-Dock, Android): Symbole und App-Beschreibung.
// iPhone: in Safari oeffnen -> Teilen -> "Zum Home-Bildschirm". Die Kunden-App (/app) bleibt eine normale Webseite.
import { ICONS } from '../lib/app-icons.js';
import { send, sendNotFound } from '../lib/http.js';
import { getSettings } from '../settings.js';

const png = new Map(Object.entries(ICONS).map(([k, v]) => [`${k}.png`, Buffer.from(v, 'base64')]));

function manifest(ctx) {
  const s = getSettings();
  const data = {
    id: '/admin',
    name: `${s.agency_name} · Cockpit`,
    short_name: 'Cockpit',
    description: 'Firmen, Termine, Automationen und Abrechnung an einem Ort.',
    lang: 'de',
    start_url: '/admin',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#0d1020',
    theme_color: '#0d1020',
    icons: [192, 512].flatMap((size) => ['any', 'maskable'].map((purpose) => ({ src: `/icons/cockpit-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose }))),
  };
  send(ctx.res, 200, JSON.stringify(data), { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'no-cache' });
}

export function registerPwa(r) {
  r.get('/manifest.webmanifest', manifest);
  r.get('/icons/:file', (ctx) => {
    const buf = png.get(ctx.params.file);
    if (!buf) return sendNotFound(ctx.res);
    send(ctx.res, 200, buf, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=604800' });
  });
}
