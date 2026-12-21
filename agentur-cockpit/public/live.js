// Auf jeder Cockpit-Seite: Live-Ereignisse, Hinweise, Klang, Diskret-Modus und Schnellsuche (⌘K bzw. Strg+K).
import { el, price } from '/assets/netz.js';

const cfg = JSON.parse(document.getElementById('cockpit')?.textContent || '{"pages":[]}');
const root = document.documentElement;
const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* privates Fenster */ } },
};

// ---------------------------------------------------------------- Ereignisse
const listeners = new Set();
/** Mithoeren: fn(ereignis) bei jeder Buchung, Absage, Rettung … */
export const onEvent = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
let source = null;
let timer = 0;
let fails = 0;
let last = null;

function receive(event) {
  if (last !== null && event.id <= last && last - event.id < 60) return; // schon gezeigt
  last = event.id;
  for (const fn of listeners) fn(event);
}

/** Manche Tunnel lassen keinen Dauerstrom durch: dann wird alle 8 Sekunden nachgefragt. */
async function ask() {
  try {
    const res = await fetch(`/admin/live/daten?seit=${last ?? 0}`);
    if (!res.ok || !(res.headers.get('content-type') || '').includes('json')) return;
    const data = await res.json();
    if (last === null) last = data.last;
    else if (data.last < last) last = 0;
    data.events.forEach(receive);
  } catch { /* gerade offline */ }
}

function connect() {
  if (document.hidden || source || timer) return;
  if (fails >= 3) {
    ask();
    timer = setInterval(ask, 8000);
    return;
  }
  source = new EventSource('/admin/live/strom');
  source.onopen = () => { fails = 0; };
  source.onmessage = (e) => receive(JSON.parse(e.data));
  source.onerror = () => {
    fails += 1;
    if (fails < 3 && source.readyState !== EventSource.CLOSED) return;
    source.close();
    source = null;
    setTimeout(connect, 1500);
  };
}
function disconnect() {
  source?.close();
  source = null;
  clearInterval(timer);
  timer = 0;
}
document.addEventListener('visibilitychange', () => (document.hidden ? disconnect() : connect()));
addEventListener('pagehide', disconnect);
addEventListener('pageshow', connect);
connect();

// ---------------------------------------------------------------- Klang
let audio = null;
const TONES = { buchung: [0, 7], gerettet: [0, 4, 7, 12], zahlung: [0, 5, 9, 12], blitz: [7, 12], luecke: [3, 0], storno: [3, -2], anfrage: [5, 9], interessent: [0, 4, 9, 14], warteliste: [2, 7], neukunde: [0, 4, 7, 12, 16] };
export const soundOn = () => store.get('ton') === '1';
export function klang(kind, force = false) {
  if (!force && !soundOn()) return;
  audio ||= new (window.AudioContext || window.webkitAudioContext)();
  audio.resume?.();
  (TONES[kind] || TONES.buchung).forEach((step, i) => {
    const t = audio.currentTime + 0.02 + i * 0.11;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.16, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.95);
    gain.connect(audio.destination);
    // Zwei leicht verstimmte Schwingungen klingen waermer als eine
    for (const [type, detune, level] of [['sine', 0, 1], ['triangle', 6, 0.35]]) {
      const osc = audio.createOscillator();
      const part = audio.createGain();
      part.gain.value = level;
      osc.type = type;
      osc.detune.value = detune;
      osc.frequency.value = 523.25 * 2 ** (step / 12);
      osc.connect(part).connect(gain);
      osc.start(t);
      osc.stop(t + 1);
    }
  });
}
export function setSound(on) {
  store.set('ton', on ? '1' : '0');
  if (on) klang('buchung', true);
}

// ---------------------------------------------------------------- Diskret: Namen und Betraege verstecken
export const discreet = () => root.dataset.diskret === '1';
export function setDiscreet(on) {
  if (on) root.dataset.diskret = '1';
  else delete root.dataset.diskret;
  store.set('diskret', on ? '1' : '0');
  dispatchEvent(new Event('diskret'));
}

// ---------------------------------------------------------------- Hinweise
const PLUS = new Set(['buchung', 'gerettet', 'zahlung']);
export const amount = (e) => (e.cents > 0 && PLUS.has(e.type) ? `+${price(e.cents)}` : '');
export const link = (e) => (e.leadId ? `/admin/leads/${e.leadId}` : e.clientId ? `/admin/kunden/${e.clientId}${['luecke', 'blitz', 'gerettet', 'warteliste'].includes(e.type) ? '#retter' : ''}` : '/admin/buchungen');
let stack = null;
export function toast({ type = 'info', title, name = '', text = '', cents = 0, url = '' }) {
  stack ||= document.body.appendChild(el('div', { class: 'hinweise', role: 'status', 'aria-live': 'polite' }));
  const plus = amount({ type, cents });
  const card = el(url ? 'a' : 'div', { class: `hinweis ${type}`, href: url || null },
    el('strong', {}, title), plus ? el('b', { class: 'geheim' }, plus) : null,
    name || text ? el('span', {}, name ? el('i', { class: 'geheim' }, name) : null, name && text ? ' · ' : '', text) : null);
  stack.append(card);
  while (stack.children.length > 4) stack.firstElementChild.remove();
  const bye = () => { card.classList.add('weg'); setTimeout(() => card.remove(), 350); };
  setTimeout(bye, 8000);
}
if (document.body.dataset.modus !== 'voll') onEvent((e) => toast({ ...e, url: link(e) }));
onEvent((e) => klang(e.type));

// ---------------------------------------------------------------- Schnellsuche
let box = null;
const plain = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function build() {
  const field = el('input', { type: 'search', placeholder: 'Kunde, Lead, Bereich oder Aktion …', 'aria-label': 'Suchen', autocomplete: 'off', spellcheck: 'false' });
  const list = el('div', { class: 'treffer', role: 'listbox' });
  box = el('dialog', { class: 'palette', 'aria-label': 'Schnellsuche' }, field, list);
  document.body.append(box);
  let items = [];
  let active = 0;
  let ticket = 0;

  const local = [
    { group: 'Aktionen', title: 'Vorführung starten', sub: 'Live-Show beim Kunden', url: '/admin/show' },
    ...cfg.pages,
    { group: 'Aktionen', title: 'Hell oder dunkel', sub: 'Design wechseln', run: () => { root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'; store.set('theme', root.dataset.theme); } },
    { group: 'Aktionen', title: 'Diskret-Modus', sub: 'Namen und Beträge verstecken oder zeigen', run: () => setDiscreet(!discreet()) },
    { group: 'Aktionen', title: 'Ton', sub: 'Klang bei neuen Buchungen ein oder aus', run: () => { setSound(!soundOn()); toast({ title: soundOn() ? 'Ton ist an' : 'Ton ist aus' }); } },
  ];
  const go = (item) => {
    if (!item) return;
    box.close();
    if (item.run) item.run();
    else location.href = item.url;
  };
  function show(hits) {
    items = hits;
    active = Math.min(active, Math.max(0, hits.length - 1));
    let group = '';
    list.replaceChildren(...hits.flatMap((item, i) => {
      const row = el('button', { type: 'button', role: 'option', 'aria-selected': String(i === active), on: { click: () => go(item), pointermove: () => mark(i) } }, el('strong', {}, item.title), item.sub ? el('small', {}, item.sub) : null);
      if (item.group === group) return [row];
      group = item.group;
      return [el('p', {}, group), row];
    }), hits.length ? '' : el('p', { class: 'nix' }, 'Nichts gefunden.'));
  }
  function mark(i) {
    active = i;
    [...list.querySelectorAll('button')].forEach((b, k) => b.setAttribute('aria-selected', String(k === i)));
  }
  function find() {
    const words = plain(field.value).split(/\s+/).filter(Boolean);
    const hits = local.filter((x) => words.every((w) => plain(`${x.title} ${x.sub || ''}`).includes(w)));
    const near = words.length ? hits.slice(0, 7) : [...hits.filter((x) => x.group === 'Aktionen'), ...hits.filter((x) => x.group !== 'Aktionen')];
    active = 0;
    show(near);
    const mine = ++ticket;
    if (!words.length) return;
    setTimeout(async () => {
      if (mine !== ticket) return;
      const res = await fetch(`/admin/suche?q=${encodeURIComponent(field.value)}`).catch(() => null);
      const data = res?.ok ? await res.json().catch(() => null) : null;
      if (mine === ticket && data) show([...data.hits, ...near]);
    }, 110);
  }
  field.addEventListener('input', find);
  box.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!items.length) return;
      mark((active + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length);
      list.querySelectorAll('button')[active].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      go(items[active]);
    }
  });
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
  box.fresh = () => { field.value = ''; find(); field.focus(); };
}

export function palette() {
  if (!box) build();
  if (box.open) return box.close();
  box.showModal();
  box.fresh();
}
addEventListener('keydown', (e) => {
  if ((mac ? e.metaKey : e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    palette();
  }
});
document.querySelectorAll('[data-taste]').forEach((k) => { k.textContent = mac ? '⌘K' : 'Strg K'; });
document.querySelectorAll('[data-suche]').forEach((b) => b.addEventListener('click', palette));

// Fuer das Mac- und Windows-Programm (Tastenkuerzel aus dem Menue)
window.cockpit = { palette, toast, setDiscreet, discreet };
