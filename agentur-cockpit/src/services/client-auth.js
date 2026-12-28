// Zugang zur Kunden-App: Jede Firma bekommt vom Cockpit Benutzername + Passwort.
// Eigene Tabelle und eigenes Cookie – eine App-Anmeldung ist nie eine Cockpit-Anmeldung.
import { createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';
import { get, run } from '../db.js';
import { useSecureCookie } from '../lib/auth.js';
import { parseCookies } from '../lib/http.js';

const COOKIE = 'kunden_app';
const SESSION_DAYS = 30;
export const APP_MIN_PASSWORD = 8;
// ohne leicht verwechselbare Zeichen (0/O, 1/l/I)
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

function hash(password, salt = randomBytes(16).toString('base64url')) {
  return `scrypt$${salt}$${scryptSync(String(password), salt, 32).toString('base64url')}`;
}

function matches(password, stored) {
  const [scheme, salt, digest] = String(stored || '').split('$');
  if (scheme !== 'scrypt' || !salt || !digest) return false;
  const a = Buffer.from(hash(password, salt));
  const b = Buffer.from(stored);
  return a.length === b.length && timingSafeEqual(a, b);
}

const DUMMY = hash('kein-zugang');

export function generatePassword() {
  const part = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  return `${part()}-${part()}-${part()}`;
}

export const loginInfo = (clientId) => get('SELECT client_id, username, created_at, last_login FROM client_logins WHERE client_id = ?', clientId);

/** Zugangsdaten neu erzeugen. Das Passwort gibt es nur hier im Klartext – gespeichert wird nur der Hash. */
export function createLogin(client) {
  const password = generatePassword();
  run('DELETE FROM client_sessions WHERE client_id = ?', client.id);
  run(
    `INSERT INTO client_logins (client_id, username, password_hash) VALUES (?, ?, ?)
     ON CONFLICT(client_id) DO UPDATE SET username = excluded.username, password_hash = excluded.password_hash, created_at = datetime('now'), last_login = NULL`,
    client.id,
    client.slug,
    hash(password),
  );
  return { username: client.slug, password };
}

export function removeLogin(clientId) {
  run('DELETE FROM client_sessions WHERE client_id = ?', clientId);
  run('DELETE FROM client_logins WHERE client_id = ?', clientId);
}

/** Benutzername + Passwort pruefen. Gibt die Firma zurueck oder null. */
export function authenticate(username, password) {
  const row = get('SELECT * FROM client_logins WHERE username = ?', String(username || '').trim().toLowerCase());
  const ok = matches(password, row?.password_hash || DUMMY); // auch ohne Treffer rechnen: gleiche Antwortzeit
  if (!row || !ok) return null;
  run("UPDATE client_logins SET last_login = datetime('now') WHERE client_id = ?", row.client_id);
  return get('SELECT * FROM clients WHERE id = ?', row.client_id);
}

export function changePassword(clientId, current, next, keepSession) {
  const row = get('SELECT password_hash FROM client_logins WHERE client_id = ?', clientId);
  if (!row || !matches(current, row.password_hash)) throw new Error('Das aktuelle Passwort stimmt nicht.');
  if (String(next).length < APP_MIN_PASSWORD) throw new Error(`Das neue Passwort braucht mindestens ${APP_MIN_PASSWORD} Zeichen.`);
  run('UPDATE client_logins SET password_hash = ? WHERE client_id = ?', hash(next), clientId);
  run('DELETE FROM client_sessions WHERE client_id = ? AND id != ?', clientId, keepSession || '');
}

const sign = (id) => createHmac('sha256', config.sessionSecret).update(`app:${id}`).digest('base64url');

export function createAppSession(res, req, clientId) {
  const id = randomBytes(24).toString('base64url');
  run('INSERT INTO client_sessions (id, client_id, expires_at) VALUES (?, ?, ?)', id, clientId, Date.now() + SESSION_DAYS * 86400_000);
  run('DELETE FROM client_sessions WHERE expires_at < ?', Date.now());
  const parts = [`${COOKIE}=${id}.${sign(id)}`, 'Path=/app', 'HttpOnly', 'SameSite=Lax', `Max-Age=${SESSION_DAYS * 86400}`];
  if (useSecureCookie(req)) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
  return id;
}

/** Angemeldete Firma zu dieser Anfrage: { id, clientId } oder null. */
export function appSession(req) {
  const [id, sig] = String(parseCookies(req)[COOKIE] || '').split('.');
  if (!id || !sig) return null;
  const expected = sign(id);
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  const row = get('SELECT client_id, expires_at FROM client_sessions WHERE id = ?', id);
  if (!row || row.expires_at < Date.now()) return null;
  return { id, clientId: row.client_id };
}

export function destroyAppSession(req, res) {
  const s = appSession(req);
  if (s) run('DELETE FROM client_sessions WHERE id = ?', s.id);
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/app; HttpOnly; SameSite=Lax; Max-Age=0`);
}

export const appCsrf = (sessionId) => createHmac('sha256', config.sessionSecret).update(`app-csrf:${sessionId}`).digest('base64url');

export function appCsrfValid(sessionId, token) {
  if (!sessionId || typeof token !== 'string') return false;
  const expected = appCsrf(sessionId);
  return token.length === expected.length && timingSafeEqual(Buffer.from(token), Buffer.from(expected));
}

// Einmal-Anmeldung per QR-Code: gilt 20 Minuten und genau einmal, liegt nur im Arbeitsspeicher.
const starts = new Map();
const START_MS = 20 * 60_000;

export function createAppStart(clientId) {
  const token = randomBytes(18).toString('base64url');
  for (const [key, s] of starts) if (s.until < Date.now() || s.clientId === clientId) starts.delete(key);
  starts.set(token, { clientId, until: Date.now() + START_MS });
  return token;
}
export const peekAppStart = (token) => {
  const s = starts.get(String(token));
  return s && s.until > Date.now() ? get('SELECT * FROM clients WHERE id = ?', s.clientId) || null : null;
};
/** Einloesen: gibt die Firma zurueck, danach ist der Code wertlos. */
export function useAppStart(token) {
  const client = peekAppStart(token);
  starts.delete(String(token));
  return client;
}
