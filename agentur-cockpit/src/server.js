import http from 'node:http';
import path from 'node:path';
import { ROOT, config } from './config.js';
import { csrfToken, csrfValid, createSession, destroySession, getSessionId, passwordMatches } from './lib/auth.js';
import { html } from './lib/html.js';
import { CORS_HEADERS, HttpError, Router, clientIp, parseBody, rateLimit, readBody, redirect, sendHtml, sendJson, serveStatic } from './lib/http.js';
import { registerClients } from './routes/admin-clients.js';
import { registerFinance } from './routes/admin-finance.js';
import { registerLeads } from './routes/admin-leads.js';
import { registerMain } from './routes/admin-main.js';
import { registerPublic } from './routes/public.js';
import { startJobs } from './services/jobs.js';
import { loginPage } from './views/layout.js';

const PUBLIC_DIR = path.join(ROOT, 'public');

export function buildRouter() {
  const r = new Router();
  registerPublic(r);
  registerMain(r);
  registerLeads(r);
  registerClients(r);
  registerFinance(r);

  r.get('/login', (ctx) => {
    if (getSessionId(ctx.req)) return redirect(ctx.res, '/admin');
    sendHtml(ctx.res, loginPage());
  });
  r.post('/login', (ctx) => {
    if (!rateLimit(`login:${clientIp(ctx.req)}`, 10, 15 * 60_000)) {
      return sendHtml(ctx.res, loginPage('Zu viele Versuche. Bitte 15 Minuten warten.'), 429);
    }
    if (!passwordMatches(ctx.body.password || '')) return sendHtml(ctx.res, loginPage('Falsches Passwort.'), 401);
    createSession(ctx.res);
    const next = String(ctx.query.get('next') || '');
    redirect(ctx.res, next.startsWith('/admin') ? next : '/admin');
  });
  r.post('/logout', (ctx) => {
    destroySession(ctx.req, ctx.res);
    redirect(ctx.res, '/login');
  });
  return r;
}

function notFound(res) {
  sendHtml(res, html`<!DOCTYPE html><meta charset="utf-8"><title>Nicht gefunden</title><p style="font-family:sans-serif;padding:2rem">Seite nicht gefunden.</p>`, 404);
}

export function createApp() {
  const router = buildRouter();

  return async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname;
    const isApi = pathname.startsWith('/api/');
    try {
      if ((req.method === 'GET' || req.method === 'HEAD') && pathname === '/widget.js') {
        if (serveStatic(res, PUBLIC_DIR, 'widget.js', { cors: true })) return;
      }
      if ((req.method === 'GET' || req.method === 'HEAD') && pathname.startsWith('/assets/')) {
        if (serveStatic(res, PUBLIC_DIR, pathname.slice('/assets/'.length))) return;
        return notFound(res);
      }
      if (pathname === '/' || pathname === '/admin/') return redirect(res, '/admin');

      const match = router.match(req.method, pathname);
      if (!match) return isApi ? sendJson(res, { error: 'Nicht gefunden' }, 404, CORS_HEADERS) : notFound(res);
      if (match.methodNotAllowed) return sendJson(res, { error: 'Methode nicht erlaubt' }, 405);

      const ctx = { req, res, params: match.params, query: url.searchParams, body: {}, rawBody: null };
      const isAdmin = pathname === '/admin' || pathname.startsWith('/admin/') || pathname === '/logout';

      if (isAdmin || pathname === '/login') {
        res.setHeader('X-Frame-Options', 'DENY');
      }
      if (isAdmin) {
        const sid = getSessionId(req);
        if (!sid) {
          if (req.method === 'GET') return redirect(res, `/login?next=${encodeURIComponent(pathname + url.search)}`);
          return redirect(res, '/login');
        }
        ctx.sessionId = sid;
        ctx.csrf = csrfToken(sid);
      }

      if (req.method === 'POST') {
        ctx.rawBody = await readBody(req, pathname.startsWith('/webhooks/') ? 2_000_000 : 300_000);
        ctx.body = pathname.startsWith('/webhooks/') ? {} : await parseBody(req, ctx.rawBody);
        if (isAdmin && !csrfValid(ctx.sessionId, ctx.body._csrf)) {
          return sendHtml(res, html`<p>Sicherheits-Token ungültig. Bitte Seite neu laden und erneut versuchen.</p>`, 403);
        }
      }
      await match.handler(ctx);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) console.error(`[${req.method} ${pathname}]`, err);
      if (res.headersSent) return res.end();
      if (isApi) return sendJson(res, { error: status === 500 ? 'Interner Fehler' : err.message }, status, CORS_HEADERS);
      sendHtml(res, html`<!DOCTYPE html><meta charset="utf-8"><title>Fehler</title><div style="font-family:sans-serif;padding:2rem"><h1>Fehler ${status}</h1><p>${status === 500 ? 'Da ist etwas schiefgelaufen. Details stehen im Server-Log.' : err.message}</p><p><a href="javascript:history.back()">Zurück</a></p></div>`, status);
    }
  };
}

export function startServer({ port = config.port, host = config.host, jobs = config.jobsEnabled } = {}) {
  const server = http.createServer(createApp());
  server.requestTimeout = 120_000;
  let stopJobs = () => {};
  server.listen(port, host, () => {
    const addr = server.address();
    console.log(`\n  Agentur-Cockpit läuft:  http://${host === '0.0.0.0' ? 'localhost' : host}:${addr.port}/admin`);
    console.log(`  Öffentliche Adresse:    ${config.baseUrl}\n`);
    if (jobs) stopJobs = startJobs();
  });
  const shutdown = () => {
    stopJobs();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
  return server;
}

// Direkt gestartet (npm start)?
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(ROOT, 'src/server.js')) {
  if (!config.adminPassword) {
    console.error('\n  ✖ ADMIN_PASSWORD fehlt.\n    Führe einmal "npm run setup" aus (erstellt die Datei .env mit einem sicheren Passwort).\n');
    process.exit(1);
  }
  if (config.adminPassword.length < 10) {
    console.warn('  ⚠ Dein ADMIN_PASSWORD ist kurz. Empfohlen: mindestens 12 Zeichen.');
  }
  startServer();
}
