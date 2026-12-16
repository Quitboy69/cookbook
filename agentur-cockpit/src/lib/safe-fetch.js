import dns from 'node:dns/promises';
import net from 'node:net';

/** Blockiert Anfragen an interne Adressen (Schutz, falls jemand eine boese URL in OSM eintraegt). */
export function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    return /^(fc|fd|fe8|fe9|fea|feb)/.test(lower);
  }
  return true;
}

export async function assertPublicUrl(url) {
  const u = new URL(url);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Nur http/https erlaubt');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) throw new Error('Interne Adresse');
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new Error('Interne Adresse blockiert');
}

const BROWSER_UA =
  'Mozilla/5.0 (compatible; AgenturCockpit-WebsiteCheck/0.1)';

/**
 * Laedt eine Seite mit Zeitlimit, Groessenlimit und geprueften Weiterleitungen.
 * Gibt { ok, status, finalUrl, contentType, body, bytes, ms, redirects } zurueck.
 */
export async function safeFetch(url, { timeoutMs = 15000, maxBytes = 3_000_000, maxRedirects = 5, checkHost = true } = {}) {
  const started = Date.now();
  let current = url;
  const redirects = [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    for (let i = 0; i <= maxRedirects; i++) {
      if (checkHost) await assertPublicUrl(current);
      const res = await fetch(current, {
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
          'Accept-Language': 'de-DE,de;q=0.9,en;q=0.5',
        },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        const next = new URL(res.headers.get('location'), current).toString();
        redirects.push(next);
        current = next;
        await res.body?.cancel();
        continue;
      }
      const contentType = res.headers.get('content-type') || '';
      const chunks = [];
      let bytes = 0;
      if (res.body) {
        const reader = res.body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.length;
          if (bytes > maxBytes) {
            await reader.cancel();
            break;
          }
          chunks.push(value);
        }
      }
      const buf = Buffer.concat(chunks);
      const charset = (contentType.match(/charset=([\w-]+)/i) || [])[1]?.toLowerCase();
      let body;
      try {
        body = new TextDecoder(charset && charset !== 'utf8' ? charset : 'utf-8').decode(buf);
      } catch {
        body = buf.toString('utf8');
      }
      return { ok: res.ok, status: res.status, finalUrl: current, contentType, body, bytes, ms: Date.now() - started, redirects };
    }
    throw new Error('Zu viele Weiterleitungen');
  } finally {
    clearTimeout(timer);
  }
}
