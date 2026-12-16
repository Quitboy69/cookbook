import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const env = process.env;
const port = Number(env.PORT || 3000);
const dataDir = path.resolve(ROOT, env.DATA_DIR || 'data');
if (!existsSync(dataDir)) mkdirSync(dataDir, { recursive: true });

function sessionSecret() {
  if (env.SESSION_SECRET && env.SESSION_SECRET.length >= 16) return env.SESSION_SECRET;
  // Kein Secret gesetzt: einmalig erzeugen und im Datenordner merken,
  // damit Logins einen Neustart ueberleben.
  const file = path.join(dataDir, '.session-secret');
  if (existsSync(file)) return readFileSync(file, 'utf8').trim();
  const secret = randomBytes(32).toString('hex');
  writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

const baseUrl = (env.BASE_URL || `http://localhost:${port}`).replace(/\/+$/, '');

export const config = {
  port,
  host: env.HOST || '127.0.0.1',
  baseUrl,
  secureCookies: baseUrl.startsWith('https://'),
  trustProxy: env.TRUST_PROXY === '1' || env.TRUST_PROXY === 'true',
  dataDir,
  dbFile: path.join(dataDir, 'cockpit.db'),
  adminPassword: env.ADMIN_PASSWORD || '',
  sessionSecret: sessionSecret(),
  gemini: {
    apiKey: env.GEMINI_API_KEY || '',
    model: env.GEMINI_MODEL || 'gemini-flash-lite-latest',
    baseUrl: env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com',
  },
  smtp: {
    host: env.SMTP_HOST || '',
    port: Number(env.SMTP_PORT || 465),
    secure: env.SMTP_SECURE !== '0' && env.SMTP_SECURE !== 'false',
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
    from: env.SMTP_FROM || env.SMTP_USER || '',
  },
  telegram: {
    token: env.TELEGRAM_BOT_TOKEN || '',
    chatId: env.TELEGRAM_CHAT_ID || '',
  },
  stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET || '',
  overpassUrls: (env.OVERPASS_URLS ||
    'https://overpass-api.de/api/interpreter,https://overpass.kumi.systems/api/interpreter,https://overpass.private.coffee/api/interpreter')
    .split(',').map((s) => s.trim()).filter(Boolean),
  nominatimUrl: (env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org').replace(/\/+$/, ''),
  // Neutraler Name fuer Anfragen an OpenStreetMap (deren Regeln verlangen eine App-Kennung).
  userAgent: env.HTTP_USER_AGENT || 'Agentur-Cockpit/0.1 (self-hosted)',
  jobsEnabled: env.JOBS !== '0',
};
