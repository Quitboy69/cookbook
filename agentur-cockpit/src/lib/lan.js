import os from 'node:os';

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
