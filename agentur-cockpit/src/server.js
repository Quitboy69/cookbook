import http from 'node:http';
import path from 'node:path';
import { ROOT, config } from './config.js';
import {
  MIN_PASSWORD_LENGTH,
  createSession,
  csrfToken,
  csrfValid,
  destroySession,
  getSessionId,
  passwordConfigured,
  passwordFromEnv,
  passwordMatches,
  setAdminPassword,
  useLoginTicket,
} from './lib/auth.js';
import { html } from './lib/html.js';
import { CORS_HEADERS, HttpError, Router, clientIp, parseBody, parseCookies, rateLimit, readBody, readBuffer, redirect, redirectMsg, sendHtml, sendJson, sendNotFound, serveStatic } from './lib/http.js';
import { LANGS, LANG_COOKIE, acceptedLang, isLang, tr, withLang } from './lib/i18n.js';
import { signal } from './lib/live.js';
import { SHELL } from './lib/shell.js';
import { registerBusiness } from './routes/admin-business.js';
import { registerCalendar } from './routes/admin-calendar.js';
import { registerClientExtras } from './routes/admin-client-extras.js';
import { registerAutomations } from './routes/admin-automations.js';
import { registerClients } from './routes/admin-clients.js';
import { registerClientApp } from './routes/client-app.js';
import { registerPwa } from './routes/pwa.js';
import { registerFinance } from './routes/admin-finance.js';
import { registerHome } from './routes/admin-home.js';
import { registerLeads } from './routes/admin-leads.js';
import { registerLive } from './routes/admin-live.js';
import { registerOnline } from './routes/admin-online.js';
import { registerMain } from './routes/admin-main.js';
import { registerPublic } from './routes/public.js';
import { registerPublicNet } from './routes/public-net.js';
import { registerRetter } from './routes/admin-retter.js';
import { registerScan } from './routes/admin-scan.js';
import { registerWords } from './routes/words.js';
import { registerShow } from './routes/admin-show.js';
import { registerSocial } from './routes/admin-social.js';
import { landingEnabled, registerPublicSite } from './routes/public-site.js';
import { startJobs } from './services/jobs.js';
import { fromInternet, resumeTunnel } from './services/tunnel.js';
import { getSettings, saveInternalSettings, saveSettings } from './settings.js';
import { loginPage, setupPage } from './views/layout.js';

const PUBLIC_DIR = path.join(ROOT, 'public');

export function buildRouter() {
  const r = new Router();
  registerPublic(r);
  registerPublicSite(r);
  registerPublicNet(r);
  registerHome(r);
  registerMain(r);
  registerLeads(r);
  registerClients(r);
  registerFinance(r);
  registerBusiness(r);
  registerCalendar(r);
  registerSocial(r);
  registerClientExtras(r);
  registerAutomations(r);
  registerRetter(r);
  registerLive(r);
  registerScan(r);
  registerShow(r);
  registerOnline(r);
  registerPwa(r);
  registerClientApp(r);
  registerWords(r);

  // Sprache waehlen (Anmeldung, Einstellungen, Buchungsseiten): merkt sich nur dieses Geraet.
  // Im Mac- und Windows-Programm folgen auch Menue, Bon und Mitteilungen.
  r.get('/sprache/:code', (ctx) => {
    const { code } = ctx.params;
    const back = String(ctx.query.get('zurueck') || '');
    if (isLang(code)) ctx.res.setHeader('Set-Cookie', `${LANG_COOKIE}=${code}; Path=/; Max-Age=31536000; SameSite=Lax`);
    if (SHELL && LANGS[code]?.ui && isLocalSetupRequest(ctx.req)) {
      saveInternalSettings({ ui_lang: code });
      signal('sprache');
    }
    redirect(ctx.res, /^\/(?![/\\])/.test(back) ? back : '/login');
  });

  r.get('/login', (ctx) => {
    if (!passwordConfigured()) return redirect(ctx.res, '/einrichtung');
    if (getSessionId(ctx.req)) return redirect(ctx.res, '/admin');
    sendHtml(ctx.res, loginPage(ctx, '', safeNext(ctx)));
  });
  r.post('/login', (ctx) => {
    if (!passwordConfigured()) return redirect(ctx.res, '/einrichtung');
    // Aus dem Internet zusaetzlich eine Obergrenze fuer alle zusammen: Durchprobieren von vielen Adressen aus lohnt sich nicht
    if (!rateLimit(`login:${clientIp(ctx.req)}`, 10, 15 * 60_000) || (fromInternet(ctx.req) && !rateLimit('login:internet', 100, 60 * 60_000))) {
      return sendHtml(ctx.res, loginPage(ctx, 'Zu viele Versuche. Bitte 15 Minuten warten.', safeNext(ctx)), 429);
    }
    if (!passwordMatches(ctx.body.password || '')) return sendHtml(ctx.res, loginPage(ctx, 'Falsches Passwort.', safeNext(ctx)), 401);
    createSession(ctx.res, ctx.req);
    redirect(ctx.res, safeNext(ctx) || '/admin');
  });

  // Erster Start ohne Passwort (Desktop-Version): Passwort direkt am PC festlegen.
  r.get('/einrichtung', (ctx) => {
    if (passwordConfigured()) return redirect(ctx.res, '/login');
    if (!isLocalSetupRequest(ctx.req)) return sendHtml(ctx.res, setupBlocked(), 403);
    sendHtml(ctx.res, setupPage());
  });
  r.post('/einrichtung', (ctx) => {
    if (passwordConfigured()) return redirect(ctx.res, '/login');
    if (!isLocalSetupRequest(ctx.req)) return sendHtml(ctx.res, setupBlocked(), 403);
    const password = String(ctx.body.password || '');
    if (password !== String(ctx.body.password2 || '')) return sendHtml(ctx.res, setupPage('Die Passwörter stimmen nicht überein.'), 400);
    if (password.length < MIN_PASSWORD_LENGTH) return sendHtml(ctx.res, setupPage(`Bitte mindestens ${MIN_PASSWORD_LENGTH} Zeichen.`), 400);
    setAdminPassword(password);
    const name = String(ctx.body.agency_name || '').trim().slice(0, 120);
    if (name) saveSettings({ agency_name: name });
    createSession(ctx.res, ctx.req);
    redirectMsg(ctx.res, '/admin', 'Willkommen! Dein Cockpit ist eingerichtet.');
  });
  // Mac- und Windows-Programm: nach Touch ID oder Kennwort am Geraet ohne weiteres Passwort hinein
  if (SHELL) {
    r.get('/programm/:token', (ctx) => {
      if (!isLocalSetupRequest(ctx.req) || !useLoginTicket(ctx.params.token)) return redirect(ctx.res, '/login');
      if (!getSessionId(ctx.req)) createSession(ctx.res, ctx.req);
      const target = String(ctx.query.get('ziel') || '');
      redirect(ctx.res, /^\/admin(\/|$|\?|#)/.test(target) ? target : '/admin');
    });
  }
  r.post('/logout', (ctx) => {
    destroySession(ctx.req, ctx.res);
    redirect(ctx.res, '/login');
  });
  return r;
}

function safeNext(ctx) {
  const next = String(ctx.query.get('next') || '');
  return next.startsWith('/admin') && !next.startsWith('//') ? next : '';
}

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/**
 * Die Ersteinrichtung ist nur direkt an diesem PC erlaubt: Verbindung von localhost,
 * nicht ueber einen Proxy, mit lokalem Host-Namen und ohne fremde Herkunftsseite.
 * Auf einem Server setzt du das Passwort stattdessen in der .env.
 */
function isLocalSetupRequest(req) {
  if (config.trustProxy) return false;
  if (!LOOPBACK.has(req.socket.remoteAddress)) return false;
  if (req.headers['x-forwarded-for'] || req.headers.forwarded || req.headers['cf-connecting-ip']) return false;
  const host = String(req.headers.host || '').replace(/:\d+$/, '');
  if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) return false;
  const origin = req.headers.origin;
  if (origin && origin !== 'null') {
    try {
      const o = new URL(origin);
      if (o.host !== req.headers.host) return false;
    } catch {
      return false;
    }
  }
  return true;
}

function setupBlocked() {
  return html`<!DOCTYPE html><meta charset="utf-8"><title>Einrichtung</title><div style="font-family:sans-serif;padding:2rem;max-width:40rem"><h1>Noch kein Passwort festgelegt</h1><p>Die Ersteinrichtung geht nur direkt an dem Computer, auf dem das Cockpit läuft (Adresse <code>http://localhost</code>). Auf einem Server trägst du <code>ADMIN_PASSWORD</code> in die Datei <code>.env</code> ein und startest neu.</p></div>`;
}

function notFound(res) {
  sendNotFound(res);
}

const COCKPIT_PATHS = /^\/(admin|login|logout|einrichtung|programm)(\/|$)/;

/** Ueber den Online-Zugang sind nur die oeffentlichen Seiten erreichbar, das Cockpit erst nach Freigabe. true = beantwortet */
function internetGuard(req, res, pathname) {
  if (!fromInternet(req)) return false;
  if (/\.trycloudflare\.com$/i.test(String(req.headers.host || ''))) res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (getSettings().online_cockpit === '1') return false;
  const start = pathname === '/' && !landingEnabled();
  if (!start && !COCKPIT_PATHS.test(pathname)) return false;
  const text = start
    ? ['Hier läuft die Terminbuchung', 'Bitte öffnen Sie den Link oder den QR-Code, den Sie von Ihrem Betrieb bekommen haben.']
    : ['Nicht über das Internet erreichbar', 'Dieser Bereich öffnet sich nur an dem Computer, auf dem das Programm läuft. Dort lässt er sich unter „Online-Zugang“ freigeben.'];
  sendHtml(res, html`<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${text[0]}</title><link rel="stylesheet" href="/assets/public.css"></head><body><div class="wrap"><main class="pcard" style="margin-top:4rem"><h1>${text[0]}</h1><p>${text[1]}</p></main></div></body></html>`, start ? 200 : 403);
  return true;
}

const UI_PATHS = /^\/(admin|login|logout|einrichtung|app|sprache|fern)(\/|$)/;

/** Cockpit und Kunden-App: gewaehlte Sprache, sonst Deutsch. Buchungsseiten: gewaehlt, sonst die des Browsers. */
function requestLang(req, url) {
  const chosen = parseCookies(req)[LANG_COOKIE];
  if (UI_PATHS.test(url.pathname)) return isLang(chosen) && LANGS[chosen].ui ? chosen : 'de';
  const asked = url.searchParams.get('lang');
  return isLang(asked) ? asked : isLang(chosen) ? chosen : acceptedLang(req.headers['accept-language']);
}

export function createApp() {
  const router = buildRouter();

  return function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    if (!UI_PATHS.test(url.pathname)) res.setHeader('Vary', 'Accept-Language, Cookie');
    return withLang(requestLang(req, url), () => respond(req, res, url));
  };

  async function respond(req, res, url) {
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
      if (internetGuard(req, res, pathname)) return;
      if (pathname === '/') return redirect(res, landingEnabled() ? '/agentur' : '/admin');
      if (pathname === '/admin/') return redirect(res, '/admin');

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
        const photo = isAdmin && pathname === '/admin/einlesen/bild';
        if (photo) ctx.file = await readBuffer(req, 30_000_000);
        else ctx.rawBody = await readBody(req, pathname.startsWith('/webhooks/') ? 2_000_000 : 300_000);
        ctx.body = photo || pathname.startsWith('/webhooks/') ? {} : await parseBody(req, ctx.rawBody);
        if (isAdmin && !csrfValid(ctx.sessionId, ctx.body._csrf || req.headers['x-csrf'])) {
          return sendHtml(res, html`<p>Sicherheits-Token ungültig. Bitte Seite neu laden und erneut versuchen.</p>`, 403);
        }
      }
      await match.handler(ctx);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) console.error(`[${req.method} ${pathname}]`, err);
      if (res.headersSent) return res.end();
      if (isApi) return sendJson(res, { error: tr(status === 500 ? 'Interner Fehler' : err.message) }, status, CORS_HEADERS);
      sendHtml(res, html`<!DOCTYPE html><meta charset="utf-8"><title>Fehler</title><div style="font-family:sans-serif;padding:2rem"><h1>Fehler ${status}</h1><p>${status === 500 ? 'Es ist ein Fehler aufgetreten. Details stehen im Server-Log.' : err.message}</p><p><a href="javascript:history.back()">Zurück</a></p></div>`, status);
    }
  }
}

export function startServer({ port = config.port, host = config.host, jobs = config.jobsEnabled, onListening, onError } = {}) {
  const server = http.createServer(createApp());
  server.requestTimeout = 120_000;
  let stopJobs = () => {};
  if (onError) server.on('error', onError);
  server.listen(port, host, () => {
    const addr = server.address();
    if (onListening) onListening(addr.port);
    else {
      console.log(`\n  Agentur-Cockpit läuft:  http://${host === '0.0.0.0' ? 'localhost' : host}:${addr.port}/admin`);
      console.log(`  Öffentliche Adresse:    ${config.baseUrl}\n`);
    }
    if (jobs) stopJobs = startJobs();
    resumeTunnel();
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
  if (!passwordConfigured()) {
    if (config.host !== '127.0.0.1' && config.host !== 'localhost') {
      console.error('\n  ✖ ADMIN_PASSWORD fehlt.\n    Führe einmal "npm run setup" aus (erstellt die Datei .env mit einem sicheren Passwort).\n');
      process.exit(1);
    }
    console.log(`\n  Noch kein Passwort: Öffne http://localhost:${config.port}/einrichtung und lege eins fest.`);
  } else if (passwordFromEnv() && config.adminPassword.length < 10) {
    console.warn('  ⚠ Dein ADMIN_PASSWORD ist kurz. Empfohlen: mindestens 12 Zeichen.');
  }
  startServer();
}
