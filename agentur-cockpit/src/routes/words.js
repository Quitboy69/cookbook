// Uebersetzungen fuer den Browser: nur die Texte, die dort auch vorkommen (Liste: src/i18n/browser.js, erzeugt mit `npm run i18n`).
import { createHash } from 'node:crypto';
import { BROWSER } from '../i18n/browser.js';
import { WORDS } from '../i18n/index.js';
import { send, sendNotFound } from '../lib/http.js';
import { isLang, lang } from '../lib/i18n.js';

/** { 'deutscher Text': 'Uebersetzung' } fuer `widget` (Buchungsassistent) oder `pages` (alle anderen Seiten) */
export const browserTexts = (name, code = lang()) => Object.fromEntries(BROWSER[name].map((key) => [key, WORDS[code]?.[key]]).filter(([, text]) => text !== undefined));

const files = new Map();
function file(code) {
  if (!files.has(code)) {
    const data = `export default ${JSON.stringify(browserTexts('pages', code))};\n`;
    files.set(code, { data, etag: `"${createHash('sha256').update(data).digest('base64url').slice(0, 20)}"` });
  }
  return files.get(code);
}

export function registerWords(r) {
  r.get('/worte/:code.js', (ctx) => {
    const { code } = ctx.params;
    if (!isLang(code)) return sendNotFound(ctx.res);
    const { data, etag } = file(code);
    const headers = { 'Cache-Control': 'no-cache', ETag: etag };
    if (ctx.req.headers['if-none-match'] === etag) return send(ctx.res, 304, '', headers);
    send(ctx.res, 200, data, { ...headers, 'Content-Type': 'text/javascript; charset=utf-8' });
  });
}
