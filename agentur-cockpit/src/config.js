import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const env = process.env;

/** Laeuft das Cockpit als Desktop-Programm (Agentur-Cockpit.exe)? */
export const DESKTOP = env.COCKPIT_DESKTOP === '1';

function findRoot() {
  try {
    return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  } catch {
    // Als Einzeldatei (exe) gebuendelt: es gibt keinen Quellordner.
    return path.dirname(process.execPath);
  }
}
export const ROOT = findRoot();

function defaultDataDir() {
  if (env.DATA_DIR) return path.resolve(ROOT, env.DATA_DIR);
  // Desktop: Daten im Benutzerordner, damit sie Updates der exe ueberleben.
  if (DESKTOP) return path.join(os.homedir(), 'Agentur-Cockpit', 'daten');
  return path.join(ROOT, 'data');
}

const dataDir = defaultDataDir();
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

/**
 * Zugangsdaten, die du entweder in der .env (Server) oder bequem im Cockpit
 * unter Einstellungen -> Verbindungen pflegst. Die .env hat immer Vorrang.
 */
export const SETTING_ENV = {
  base_url: 'BASE_URL',
  gemini_api_key: 'GEMINI_API_KEY',
  gemini_model: 'GEMINI_MODEL',
  smtp_host: 'SMTP_HOST',
  smtp_port: 'SMTP_PORT',
  smtp_secure: 'SMTP_SECURE',
  smtp_user: 'SMTP_USER',
  smtp_pass: 'SMTP_PASS',
  smtp_from: 'SMTP_FROM',
  telegram_bot_token: 'TELEGRAM_BOT_TOKEN',
  telegram_chat_id: 'TELEGRAM_CHAT_ID',
  stripe_webhook_secret: 'STRIPE_WEBHOOK_SECRET',
};

let settingsLookup = () => '';
/** settings.js meldet hier, wie gespeicherte Einstellungen gelesen werden. */
export function setSettingsLookup(fn) {
  settingsLookup = fn;
}

/** Ist dieser Wert fest in der .env gesetzt (und damit im Cockpit nicht aenderbar)? */
export function setByEnv(settingKey) {
  const name = SETTING_ENV[settingKey];
  return Boolean(name && env[name] !== undefined && env[name] !== '');
}

function value(settingKey, fallback = '') {
  if (setByEnv(settingKey)) return env[SETTING_ENV[settingKey]];
  let v = '';
  try {
    v = settingsLookup(settingKey);
  } catch {
    v = '';
  }
  return v !== undefined && v !== null && v !== '' ? String(v) : fallback;
}

const isFalse = (v) => v === '0' || v === 'false';

/** Zeigt diese Adresse nur auf den eigenen Computer? */
export function isLocalUrl(url) {
  try {
    const host = new URL(url).hostname;
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.local');
  } catch {
    return true;
  }
}

let runtimeBase = '';
let runtimeLive = false;
/**
 * Vom Online-Schalter: oeffentliche Adresse und ob sie gerade erreichbar ist. Links in E-Mails nutzen die eigene
 * Adresse auch dann, wenn der Computer kurz offline ist. Eine Domain aus den Einstellungen hat Vorrang.
 */
export function setRuntimeBase(url, live = Boolean(url)) {
  runtimeBase = String(url || '').replace(/\/+$/, '');
  runtimeLive = Boolean(runtimeBase && live);
}
const fixedBase = () => {
  const fixed = value('base_url').trim().replace(/\/+$/, '');
  return fixed && !isLocalUrl(fixed) ? fixed : '';
};
/** Erreichen fremde Handys die oeffentliche Adresse gerade? Eine fest eingetragene Domain gilt als erreichbar. */
export const baseIsLive = () => Boolean(fixedBase()) || runtimeLive;

export const config = {
  port: Number(env.PORT || 3000),
  host: env.HOST || '127.0.0.1',
  get baseUrl() {
    const fixed = value('base_url').trim().replace(/\/+$/, '');
    if (fixed && !isLocalUrl(fixed)) return fixed;
    return runtimeBase || fixed || `http://localhost:${this.port}`;
  },
  trustProxy: env.TRUST_PROXY === '1' || env.TRUST_PROXY === 'true',
  dataDir,
  dbFile: path.join(dataDir, 'cockpit.db'),
  adminPassword: env.ADMIN_PASSWORD || '',
  sessionSecret: sessionSecret(),
  gemini: {
    get apiKey() {
      return value('gemini_api_key');
    },
    get model() {
      return value('gemini_model', 'gemini-flash-lite-latest');
    },
    baseUrl: env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com',
  },
  smtp: {
    get host() {
      return value('smtp_host');
    },
    get port() {
      return Number(value('smtp_port', '465')) || 465;
    },
    get secure() {
      return !isFalse(value('smtp_secure', '1'));
    },
    get user() {
      return value('smtp_user');
    },
    get pass() {
      return value('smtp_pass');
    },
    get from() {
      return value('smtp_from') || value('smtp_user');
    },
  },
  telegram: {
    get token() {
      return value('telegram_bot_token');
    },
    get chatId() {
      return value('telegram_chat_id');
    },
  },
  get stripeWebhookSecret() {
    return value('stripe_webhook_secret');
  },
  overpassUrls: (env.OVERPASS_URLS ||
    'https://overpass-api.de/api/interpreter,https://overpass.kumi.systems/api/interpreter,https://overpass.private.coffee/api/interpreter')
    .split(',').map((s) => s.trim()).filter(Boolean),
  nominatimUrl: (env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org').replace(/\/+$/, ''),
  // Neutraler Name fuer Anfragen an OpenStreetMap (deren Regeln verlangen eine App-Kennung).
  userAgent: env.HTTP_USER_AGENT || 'Agentur-Cockpit/0.1 (self-hosted)',
  jobsEnabled: env.JOBS !== '0',
};

/** Zeigt die oeffentliche Adresse nur auf diesen PC (Kunden-Bots dann nicht erreichbar)? */
export const baseUrlIsLocal = () => isLocalUrl(config.baseUrl);
