// Kleine Helfer fuer die Kundenseiten: Element bauen, Preis, Konfetti, Angebot im Blick behalten.
import { count, t } from '/assets/worte.js';

/** Nur was wirklich da ist: Der Browser wuerde ein leeres Feld sonst als Text „null“ auf die Seite schreiben. */
export const inhalt = (list) => list.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== '');

export function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'on') for (const [name, fn] of Object.entries(v)) node.addEventListener(name, fn);
    else if (k === 'style') for (const [name, value] of Object.entries(v)) node.style.setProperty(name, value);
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...inhalt(kids));
  return node;
}

export const price = (cents) => (cents === null || cents === undefined ? t('Preis auf Anfrage') : cents === 0 ? t('kostenlos') : `${(cents / 100).toFixed(2).replace('.', ',')} €`);

/** "45 Min." / "2 Std. 10 Min." */
export const dauer = (min) => (min < 60 ? t`${min} Min.` : min % 60 ? t`${Math.floor(min / 60)} Std. ${min % 60} Min.` : t`${min / 60} Std.`);

/** "noch 45 Minuten" / "noch 2 Std. 10 Min." */
export function restZeit(min) {
  if (min < 1) return t('gleich');
  if (min < 60) return t`noch ${count(min, 'Minute', 'Minuten')}`;
  if (min >= 1440) return t`noch ${count(Math.floor(min / 1440), 'Tag', 'Tage')}`;
  return t`noch ${dauer(min)}`;
}

/** Konfetti ueber der ganzen Seite, raeumt sich selbst weg. */
export function konfetti({ x = 0.5, y = 0.42, menge = 130 } = {}) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('canvas');
  const dpr = Math.min(2, devicePixelRatio || 1);
  c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2147483600';
  c.width = innerWidth * dpr;
  c.height = innerHeight * dpr;
  // Ein offenes <dialog> liegt ueber allem – dann muss das Konfetti hinein
  (document.querySelector('dialog[open]') || document.body).append(c);
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  const colors = ['#ff4fa3', '#a78bfa', '#ffd28a', '#2ee6a0', '#fff6ea'];
  const bits = Array.from({ length: menge }, (_, i) => {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.1;
    const v = 420 + Math.random() * 620;
    return { x: innerWidth * x, y: innerHeight * y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: Math.random() * 6, s: 5 + Math.random() * 7, c: colors[i % colors.length], w: 4 + Math.random() * 8 };
  });
  let last = performance.now();
  const end = last + 3200;
  const step = (now) => {
    const dt = Math.min(0.04, (now - last) / 1000);
    last = now;
    g.clearRect(0, 0, innerWidth, innerHeight);
    g.globalAlpha = Math.min(1, (end - now) / 700);
    for (const b of bits) {
      b.vx *= 1 - 1.4 * dt;
      b.vy = b.vy * (1 - 1.1 * dt) + 1150 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.r += b.w * dt;
      g.save();
      g.translate(b.x, b.y);
      g.rotate(b.r);
      g.scale(1, Math.cos(b.r * 1.7));
      g.fillStyle = b.c;
      g.fillRect(-b.s / 2, -b.s / 3, b.s, b.s * 0.66);
      g.restore();
    }
    if (now < end) requestAnimationFrame(step);
    else c.remove();
  };
  requestAnimationFrame(step);
}

/** Offene Zusage-Seite: Restzeit anzeigen und merken, wenn jemand anderes schneller war. */
export function wacheAngebot(token) {
  const frist = document.querySelector('.nz-frist[data-min]');
  const opened = Date.now();
  if (frist) {
    const total = Number(frist.dataset.min);
    const show = el('span');
    frist.append(' · ', show);
    const tick = () => {
      const left = total - Math.floor((Date.now() - opened) / 60_000);
      show.textContent = restZeit(Math.max(0, left));
      if (left < 0) location.reload();
    };
    tick();
    setInterval(tick, 20_000);
  }
  const check = async () => {
    if (document.hidden) return;
    try {
      const { state } = await (await fetch(`/api/retten/${encodeURIComponent(token)}`)).json();
      if (state !== 'offen') location.reload();
    } catch {
      // kurz offline – beim naechsten Mal wieder versuchen
    }
  };
  const timer = setInterval(check, 8000);
  document.addEventListener('visibilitychange', check);
  document.querySelector('form')?.addEventListener('submit', (e) => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', check);
    const b = e.target.querySelector('button');
    b.textContent = t('Einen Moment …');
    setTimeout(() => (b.disabled = true), 0);
  });
}
