import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { Raw } from './html.js';
import { labels, lang, LANGS, tr } from './i18n.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Sehr kleiner Router: route('GET', '/admin/kunden/:id', handler) */
export class Router {
  constructor() {
    this.routes = [];
  }

  add(method, pattern, handler) {
    const keys = [];
    const regex = new RegExp(
      '^' +
        pattern
          .replace(/[.+*?^${}()|[\]\\]/g, (c) => (c === '*' ? '(.*)' : '\\' + c))
          .replace(/:(\w+)/g, (_, key) => {
            keys.push(key);
            return '([^/]+)';
          }) +
        '/?$',
    );
    this.routes.push({ method, regex, keys, handler });
  }

  get(p, h) { this.add('GET', p, h); }
  post(p, h) { this.add('POST', p, h); }
  options(p, h) { this.add('OPTIONS', p, h); }

  match(method, pathname) {
    let pathMatched = false;
    for (const r of this.routes) {
      const m = r.regex.exec(pathname);
      if (!m) continue;
      pathMatched = true;
      if (r.method !== method && !(method === 'HEAD' && r.method === 'GET')) continue;
      const params = {};
      r.keys.forEach((k, i) => {
        try {
          params[k] = decodeURIComponent(m[i + 1]);
        } catch {
          params[k] = m[i + 1];
        }
      });
      return { handler: r.handler, params };
    }
    return pathMatched ? { methodNotAllowed: true } : null;
  }
}

const LOOPBACK_IPS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export function clientIp(req) {
  const remote = req.socket?.remoteAddress || 'unknown';
  if (config.trustProxy) {
    const fwd = req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'];
    if (fwd) return String(fwd).split(',')[0].trim();
  } else if (LOOPBACK_IPS.has(remote) && req.headers['cf-connecting-ip']) {
    // Cloudflare-Tunnel auf demselben PC: der echte Besucher steht in CF-Connecting-IP
    // (nur von diesem PC aus vertrauenswuerdig – Geraete im WLAN koennen das nicht faelschen)
    return String(req.headers['cf-connecting-ip']).trim().slice(0, 64);
  }
  return remote;
}

export async function readBuffer(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, 'Anfrage zu groß');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
export const readBody = async (req, limit = 1_000_000) => (await readBuffer(req, limit)).toString('utf8');

/** Formular- oder JSON-Body als Objekt. */
export async function parseBody(req, raw = null) {
  const text = raw ?? (await readBody(req));
  const type = String(req.headers['content-type'] || '');
  const looksJson = text.trimStart().startsWith('{');
  if (type.includes('application/json') || looksJson) {
    try {
      const data = JSON.parse(text || '{}');
      if (data && typeof data === 'object' && !Array.isArray(data)) return data;
    } catch {
      if (type.includes('application/json')) throw new HttpError(400, 'Ungültiges JSON');
    }
  }
  const out = {};
  for (const [k, v] of new URLSearchParams(text)) {
    if (k in out) out[k] = [].concat(out[k], v);
    else out[k] = v;
  }
  return out;
}

export function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

export function send(res, status, body, headers = {}) {
  if (res.headersSent) return;
  const payload = body instanceof Raw ? body.value : body;
  res.writeHead(status, { ...SECURITY_HEADERS, ...headers });
  res.end(res.req?.method === 'HEAD' ? undefined : payload);
}

export function sendHtml(res, body, status = 200, extra = {}) {
  send(res, status, body, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extra,
  });
}

export function sendJson(res, data, status = 200, extra = {}) {
  send(res, status, JSON.stringify(data), {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extra,
  });
}

export function redirect(res, location, status = 303) {
  send(res, status, '', { Location: location });
}

/** Redirect mit Hinweis-Text (?ok=... oder ?err=...) */
export function redirectMsg(res, location, message, kind = 'ok') {
  const [base, hash] = location.split('#');
  const sep = base.includes('?') ? '&' : '?';
  redirect(res, `${base}${sep}${kind}=${encodeURIComponent(message)}${hash ? '#' + hash : ''}`);
}

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

const MIME = {
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.html': 'text/html; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

/** In der exe stecken die Dateien aus public/ direkt im Programm. */
let embedded = null;
export function useEmbeddedAssets(getAsset) {
  embedded = getAsset;
}

export function serveStatic(res, rootDir, relPath, { cors = false } = {}) {
  if (embedded) {
    const name = path.posix.normalize('/' + relPath).slice(1);
    const data = embedded(name);
    if (!data) return false;
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': MIME[path.extname(name)] || 'application/octet-stream',
      'Cache-Control': 'public, max-age=300',
      ...(cors ? { 'Access-Control-Allow-Origin': '*' } : {}),
    });
    res.end(res.req?.method === 'HEAD' ? undefined : data);
    return true;
  }
  const file = path.resolve(rootDir, '.' + path.posix.normalize('/' + relPath));
  if (!file.startsWith(path.resolve(rootDir) + path.sep) || !existsSync(file) || !statSync(file).isFile()) {
    return false;
  }
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
    'Cache-Control': 'public, max-age=300',
    ...(cors ? { 'Access-Control-Allow-Origin': '*' } : {}),
  });
  if (res.req?.method === 'HEAD') res.end();
  else createReadStream(file).pipe(res);
  return true;
}

/** Einfaches Rate-Limit im Speicher: max `limit` Aufrufe je `windowMs` pro Schluessel. */
const buckets = new Map();
export function rateLimit(key, limit, windowMs) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || b.reset < now) {
    b = { count: 0, reset: now + windowMs };
    buckets.set(key, b);
  }
  b.count++;
  if (buckets.size > 50_000) {
    for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
  }
  return b.count <= limit;
}

export function str(value, max = 500) {
  if (value === undefined || value === null) return '';
  return String(Array.isArray(value) ? value[0] : value).trim().slice(0, max);
}

export function int(value, fallback = 0, { min = -Infinity, max = Infinity } = {}) {
  const n = Number.parseInt(str(value, 20), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

// Einheitliche, schlichte Fehlerseite (404, 429 & Co.) fuer Besucher.
export function sendErrorPage(res, status, title, text) {
  const esc = (v) => String(tr(v)).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  sendHtml(res, `<!DOCTYPE html><html lang="${lang()}"${LANGS[lang()].rtl ? ' dir="rtl"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#0d0719;color:#f4efff}main{max-width:30rem;padding:2rem;text-align:center}b{display:block;font-size:4rem;line-height:1;background:linear-gradient(100deg,#a78bfa,#ff5fae);-webkit-background-clip:text;background-clip:text;color:transparent}p{color:#a99bcb}</style></head>
<body><main><b>${status}</b><h1>${esc(title)}</h1><p>${esc(text)}</p></main></body></html>`, status);
}

export function sendNotFound(res, text = labels('Diese Seite gibt es nicht (mehr). Bitte prüfen Sie die Adresse.')) {
  sendErrorPage(res, 404, 'Seite nicht gefunden', text);
}
