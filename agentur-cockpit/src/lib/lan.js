import os from 'node:os';
import { baseUrlIsLocal, config } from '../config.js';

const PRIVATE = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/;
const rank = (ip) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 2);

/** Private IPv4-Adressen dieses PCs im Heimnetz (z. B. 192.168.1.23) – fuer den Handy-Zugriff im WLAN. */
export function lanAddresses() {
  const all = new Set();
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if ((a.family === 'IPv4' || a.family === 4) && !a.internal && !a.address.startsWith('169.254.')) all.add(a.address);
    }
  }
  const home = [...all].filter((ip) => PRIVATE.test(ip)).sort((a, b) => rank(a) - rank(b));
  // Heimnetze nutzen fast immer 192.168.x / 10.x / 172.16-31.x – sonst eben die vorhandene Adresse zeigen
  return home.length ? home : [...all];
}

/** Darf das Cockpit gerade Anfragen aus dem WLAN annehmen? */
const lanOpen = () => process.env.COCKPIT_LAN === '1' || config.host === '0.0.0.0';

/**
 * Unter welcher Adresse erreicht ein fremdes Handy dieses Cockpit?
 * domain/tunnel: von ueberall, wlan: nur im selben WLAN, null: gar nicht.
 */
export function reachable() {
  if (!baseUrlIsLocal()) return { kind: /\.trycloudflare\.com$/.test(new URL(config.baseUrl).hostname) ? 'tunnel' : 'domain', url: config.baseUrl };
  const ip = lanOpen() ? lanAddresses()[0] : null;
  return ip ? { kind: 'wlan', url: `http://${ip}:${config.port}` } : null;
}

/** Anfang von Links in einer Antwort: im WLAN die Adresse, unter der gerade aufgerufen wird. */
export function linkBase(req) {
  if (!baseUrlIsLocal()) return config.baseUrl;
  const host = String(req?.headers?.host || '');
  return /^(\d{1,3}\.){3}\d{1,3}(:\d+)?$/.test(host) ? `http://${host}` : config.baseUrl;
}
