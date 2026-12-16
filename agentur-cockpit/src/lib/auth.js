import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';
import { get, run } from '../db.js';
import { parseCookies } from './http.js';

const COOKIE = 'cockpit_session';
const SESSION_DAYS = 30;

export function passwordMatches(input) {
  if (!config.adminPassword) return false;
  // Beide Werte gleich lang hashen -> Vergleich in konstanter Zeit
  const salt = 'agentur-cockpit';
  const a = scryptSync(String(input), salt, 32);
  const b = scryptSync(config.adminPassword, salt, 32);
  return timingSafeEqual(a, b);
}

function sign(value) {
  return createHmac('sha256', config.sessionSecret).update(value).digest('base64url');
}

export function createSession(res) {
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
  if (config.secureCookies) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
  return id;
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
