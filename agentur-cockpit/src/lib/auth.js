import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';
import { get, run } from '../db.js';
import { saveInternalSettings } from '../settings.js';
import { parseCookies } from './http.js';

const COOKIE = 'cockpit_session';
const SESSION_DAYS = 30;
export const MIN_PASSWORD_LENGTH = 8;

function storedPasswordHash() {
  return get("SELECT value FROM settings WHERE key = 'admin_password_hash'")?.value || '';
}

/** Ist ein Passwort festgelegt (in der .env oder bei der Ersteinrichtung)? */
export function passwordConfigured() {
  return Boolean(config.adminPassword || storedPasswordHash());
}

/** Kommt das Passwort aus der .env (dann ist es im Cockpit nicht aenderbar)? */
export function passwordFromEnv() {
  return Boolean(config.adminPassword);
}

function hashPassword(password, salt = randomBytes(16).toString('base64url')) {
  return `scrypt$${salt}$${scryptSync(String(password), salt, 32).toString('base64url')}`;
}

/** Neues Passwort speichern (Ersteinrichtung oder Aendern in den Einstellungen). */
export function setAdminPassword(password) {
  if (String(password).length < MIN_PASSWORD_LENGTH) throw new Error(`Mindestens ${MIN_PASSWORD_LENGTH} Zeichen.`);
  saveInternalSettings({ admin_password_hash: hashPassword(password) });
}

export function passwordMatches(input) {
  if (config.adminPassword) {
    // Beide Werte gleich lang hashen -> Vergleich in konstanter Zeit
    const salt = 'agentur-cockpit';
    const a = scryptSync(String(input), salt, 32);
    const b = scryptSync(config.adminPassword, salt, 32);
    return timingSafeEqual(a, b);
  }
  const stored = storedPasswordHash();
  const [scheme, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const a = Buffer.from(hashPassword(input, salt));
  const b = Buffer.from(stored);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Alle anderen Anmeldungen beenden (z. B. nach einem Passwortwechsel). */
export function endOtherSessions(keepId) {
  run('DELETE FROM sessions WHERE id != ?', keepId || '');
}

/** Secure-Cookie nur, wenn die Anfrage ueber die oeffentliche https-Adresse kommt (lokal ginge sonst kein Login). */
export function useSecureCookie(req) {
  if (!req || !config.baseUrl.startsWith('https://')) return false;
  try {
    return req.headers.host === new URL(config.baseUrl).host;
  } catch {
    return false;
  }
}

function sign(value) {
  return createHmac('sha256', config.sessionSecret).update(value).digest('base64url');
}

export function createSession(res, req = res.req) {
  const id = randomBytes(24).toString('base64url');
  const expires = Date.now() + SESSION_DAYS * 86400_000;
  run('INSERT INTO sessions (id, expires_at) VALUES (?, ?)', id, expires);
  run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
  const value = `${id}.${sign(id)}`;
  const parts = [
    `${COOKIE}=${value}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_DAYS * 86400}`,
  ];
  if (useSecureCookie(req)) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
  return id;
}

// Einmal-Karte fuer das Mac- und Windows-Programm: Es hat sich vorher am Geraet ausgewiesen (Touch ID oder Kennwort).
const tickets = new Map();
const TICKET_MS = 30_000;
export function createLoginTicket() {
  for (const [key, until] of tickets) if (until < Date.now()) tickets.delete(key);
  const token = randomBytes(24).toString('base64url');
  tickets.set(token, Date.now() + TICKET_MS);
  return token;
}
export function useLoginTicket(token) {
  const until = tickets.get(String(token)) || 0;
  tickets.delete(String(token));
  return until > Date.now();
}

export function getSessionId(req) {
  const value = parseCookies(req)[COOKIE];
  if (!value) return null;
  const [id, sig] = value.split('.');
  if (!id || !sig) return null;
  const expected = sign(id);
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  const row = get('SELECT expires_at FROM sessions WHERE id = ?', id);
  if (!row || row.expires_at < Date.now()) return null;
  return id;
}

export function destroySession(req, res) {
  const id = getSessionId(req);
  if (id) run('DELETE FROM sessions WHERE id = ?', id);
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

export function csrfToken(sessionId) {
  return createHmac('sha256', config.sessionSecret).update('csrf:' + sessionId).digest('base64url');
}

export function csrfValid(sessionId, token) {
  if (!sessionId || typeof token !== 'string') return false;
  const expected = csrfToken(sessionId);
  return token.length === expected.length && timingSafeEqual(Buffer.from(token), Buffer.from(expected));
}

export function randomToken(bytes = 16) {
  return randomBytes(bytes).toString('base64url');
}
