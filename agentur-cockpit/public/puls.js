// Stadtpuls: die Stadt bei Nacht, in der jede Buchung aufleuchtet – als Vollbild und klein auf der Uebersicht.
import { mountCity } from '/assets/city.js';
import { el, price } from '/assets/netz.js';
import { amount, discreet, onEvent, setDiscreet, setSound, soundOn } from '/assets/live.js';
import { count, t } from '/assets/worte.js';

const state = JSON.parse(document.getElementById('puls-daten').textContent);
const desk = document.body.dataset.modus === 'tisch'; // Schreibtischhintergrund: nur Stadt und Karte
const full = desk || document.body.dataset.modus === 'voll';
const $ = (id) => document.getElementById(id);
const saved = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, v); } catch { /* privates Fenster */ } };
const COLORS = { hot: '#ff4fa3', warm: '#a78bfa', cold: '#6a5a9a' };
let city = null;
let shops = state.shops;
let showLeads = desk ? false : full ? saved('puls-leads', '0') === '1' : true;
let guided = desk || saved('puls-regie', '1') === '1';

// ---------------------------------------------------------------- Stadt
const label = (s) => (discreet() ? s.category || t('Betrieb') : s.name);
const markers = () => shops.filter((s) => s.lat !== null).map((s) => ({ id: s.id, lat: s.lat, lon: s.lon, color: s.color, icon: s.icon, label: label(s), dim: !s.running, big: s.gaps > 0 }));
const lights = () => (showLeads ? state.leads.map((l) => ({ ...l, id: `l${l.id}`, lead: l, color: l.checked || !l.site ? COLORS.hot : l.score >= 60 ? COLORS.warm : COLORS.cold, power: 0.28 + Math.min(1, l.score / 100) * 0.5, height: 22 + l.score * 0.35 })) : []);

function redraw() {
  city?.setShops(markers());
  city?.setPoints(lights());
}

const canvas = $('stadt');
mountCity(canvas, {
  url: '/api/heute/stadt',
  idle: desk ? 80 : 0, // im Hintergrund genuegen 12 Bilder pro Sekunde
  shops: markers(),
  start: { dist: full ? 1150 : 980, pitch: full ? 0.56 : 0.5 },
  fit: full ? (innerWidth > 1000 ? { left: 0.07, right: 0.74, top: 0.2, bottom: 0.68 } : { left: 0.07, right: 0.93, top: 0.2, bottom: 0.44 }) : innerWidth > 900 ? { left: 0.47, right: 0.95, top: 0.2, bottom: 0.88 } : { left: 0.06, right: 0.94, top: 0.06, bottom: 0.44 },
  wheel: full,
  touchAction: full ? 'none' : 'pan-y',
  onPick: (s) => pick(s),
  onLost: () => document.body.classList.add('ohne-stadt'),
}).then((c) => {
  city = c;
  if (!c) return document.body.classList.add('ohne-stadt');
  redraw();
}).catch(() => document.body.classList.add('ohne-stadt'));

// ---------------------------------------------------------------- Zahlen
const shown = { ...state.numbers };
const FORMAT = { rescued: (v) => price(v).replace(/,\d\d/, ''), mrr: (v) => price(v).replace(/,\d\d/, '') };
function numbers(next) {
  for (const [key, value] of Object.entries(next)) {
    const node = $(`z-${key}`);
    if (!node || shown[key] === value) continue;
    const from = shown[key];
    shown[key] = value;
    const t0 = performance.now();
    node.closest('div')?.classList.add('neu');
    setTimeout(() => node.closest('div')?.classList.remove('neu'), 1600);
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 900);
      node.textContent = (FORMAT[key] || String)(Math.round(from + (value - from) * (1 - (1 - k) ** 3)));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}

let busy = 0;
async function refresh() {
  clearTimeout(busy);
  busy = setTimeout(async () => {
    const res = await fetch('/admin/live/daten?seit=999999999').catch(() => null);
    if (!res?.ok) return;
    const data = await res.json().catch(() => null);
    if (!data) return;
    const before = JSON.stringify(markers());
    shops = data.shops;
    numbers(data.numbers);
    if (JSON.stringify(markers()) !== before) redraw();
    band(data.time);
  }, 350);
}
setInterval(() => { if (!document.hidden) refresh(); }, 60_000);

// ---------------------------------------------------------------- Feed
const feed = $('feed');
const ago = (at) => {
  const min = Math.round((Date.now() - at) / 60_000);
  return min < 1 ? t('gerade eben') : min < 60 ? t`vor ${min} Min.` : min < 1440 ? t`vor ${Math.round(min / 60)} Std.` : min < 2880 ? t('gestern') : t`vor ${Math.round(min / 1440)} Tagen`;
};
let events = state.feed;
function entry(e) {
  const plus = amount(e);
  return el('a', { class: `er ${e.type}`, href: e.url }, el('strong', {}, e.title), plus ? el('b', { class: 'geheim' }, plus) : null,
    el('span', {}, el('i', { class: 'geheim' }, discreet() ? '' : e.name || ''), e.text ? ` ${e.text}` : ''), el('time', { 'data-at': e.at }, ago(e.at)));
}
function list() {
  if (!feed) return;
  feed.replaceChildren(...events.slice(0, full ? 7 : 5).map(entry));
  if (!events.length) feed.append(el('p', { class: 'leer' }, t('Sobald jemand bucht, leuchtet es hier auf.')));
}
list();
setInterval(() => document.querySelectorAll('[data-at]').forEach((node) => { node.textContent = ago(Number(node.dataset.at)); }), 30_000);
addEventListener('diskret', () => { list(); redraw(); buttons(); hideCard(); });

onEvent((e) => {
  events = [e, ...events].slice(0, 12);
  if (feed) {
    const row = entry(e);
    row.classList.add('frisch');
    feed.querySelector('.leer')?.remove();
    feed.prepend(row);
    while (feed.children.length > (full ? 7 : 5)) feed.lastElementChild.remove();
  }
  const shop = shops.find((s) => s.id === e.clientId);
  const text = discreet() ? '' : amount(e) || (e.type === 'luecke' ? t('Ersatz gesucht') : '');
  const light = () => city?.pulse({ id: e.clientId, kind: e.type, color: e.type === 'interessent' ? '#73b2ff' : undefined, text, power: e.type === 'gerettet' || e.type === 'zahlung' ? 1.35 : 1 });
  // Im Vollbild fliegt die Kamera zum Betrieb, bevor es dort aufleuchtet
  if (full && guided && city && shop?.lat && !touched()) {
    city.flyTo({ lat: shop.lat, lon: shop.lon, dist: 520, pitch: 0.5, ms: 1500 }).then(() => { light(); card(shop, desk ? e : null); });
    out = true;
    tourAt = Date.now() + (desk ? 12_000 : 9000);
  } else light();
  refresh();
});

// ---------------------------------------------------------------- Karte zu Betrieb oder Lead
const box = $('karte');
let lastTouch = 0;
const touched = () => Date.now() - lastTouch < 30_000;
canvas.addEventListener('pointerdown', () => { lastTouch = Date.now(); });
canvas.addEventListener('wheel', () => { lastTouch = Date.now(); }, { passive: true });
function hideCard() { if (box) box.hidden = true; }
function card(s, event = null) {
  if (!box || !s) return;
  const n = s.today.length;
  box.style.setProperty('--m', s.color);
  box.replaceChildren(el('span', { class: 'zeichen', 'aria-hidden': 'true' }, s.icon), el('div', {}, el('h2', {}, event ? [event.title, discreet() ? '' : amount(event)].filter(Boolean).join(' ') : label(s)), event ? el('p', {}, [label(s), event.text].filter(Boolean).join(' · ')) : null,
    el('p', {}, [n ? count(n, 'Termin heute', 'Termine heute') : t('Heute noch keine Termine'), s.next ? t`nächster um ${s.next}` : '', s.waiting ? t`${s.waiting} auf der Warteliste` : '', s.running ? '' : t('pausiert')].filter(Boolean).join(' · ')),
    discreet() || desk ? null : el('a', { href: `/admin/kunden/${s.id}` }, t('Öffnen'))));
  box.hidden = false;
}
function leadCard(l) {
  if (!box) return void (location.href = `/admin/leads/${l.id}`);
  box.style.setProperty('--m', COLORS.hot);
  box.replaceChildren(el('span', { class: 'zeichen', 'aria-hidden': 'true' }, l.icon), el('div', {}, el('h2', {}, l.name),
    el('p', {}, [l.street, l.site ? '' : t('keine Website'), l.checked ? t('keine Online-Buchung') : '', l.score ? t`Chance ${l.score}` : ''].filter(Boolean).join(' · ')),
    el('a', { href: `/admin/leads/${l.id}` }, t('Lead öffnen')), el('a', { href: `/admin/show/neu?lead=${l.id}` }, t('Vorführen'))));
  box.hidden = false;
}
function pick(s) {
  lastTouch = Date.now();
  if (!s) return hideCard();
  if (s.lead) {
    if (discreet()) return;
    city.flyTo({ lat: s.lat, lon: s.lon, dist: 340, pitch: 0.5, ms: 1700 });
    return leadCard(s.lead);
  }
  const shop = shops.find((x) => x.id === s.id);
  if (!full) return void (location.href = `/admin/kunden/${s.id}`);
  city.flyTo({ lat: s.lat, lon: s.lon, dist: 380, pitch: 0.5, ms: 1900 });
  card(shop);
}

// ---------------------------------------------------------------- Kamerafahrt: reihum alle Betriebe besuchen
let tourAt = Date.now() + 9000;
let turn = 0;
let out = false;
if (full) {
  setInterval(() => {
    if (!guided || !city || document.hidden || touched() || Date.now() < tourAt) return;
    const stops = shops.filter((s) => s.lat !== null && s.running);
    if (desk && !out) return;
    if (out || !stops.length) {
      out = false;
      hideCard();
      city.home(3600);
      tourAt = Date.now() + 14_000;
      return;
    }
    const s = stops[turn++ % stops.length];
    out = true;
    tourAt = Date.now() + 12_000;
    city.flyTo({ lat: s.lat, lon: s.lon, dist: 400, pitch: 0.46, ms: 4200 }).then((ok) => { if (ok) card(s); });
  }, 1000);
}

// ---------------------------------------------------------------- Tagesband
const holder = $('band');
const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
function band(time) {
  if (!holder) return;
  const rows = shops.filter((s) => s.today.length).slice(0, 12);
  const all = rows.flatMap((s) => s.today.flat().map(minutes));
  const from = Math.floor(Math.min(480, minutes(time) - 60, ...all) / 60) * 60, to = Math.ceil(Math.max(1140, minutes(time) + 60, ...all) / 60) * 60;
  const at = (m) => `${(Math.max(0, Math.min(1, (m - from) / (to - from))) * 100).toFixed(2)}%`;
  const hours = [];
  for (let h = from / 60; h < to / 60; h += 2) hours.push(el('small', { style: { left: at(h * 60) } }, `${h}`));
  holder.replaceChildren(...hours, el('div', { class: 'reihen' }, rows.map((s, i) => s.today.map(([a, b]) => el('i', { class: b <= time ? 'vorbei' : a <= time ? 'jetzt' : '', style: { left: at(minutes(a)), width: `calc(${at(minutes(b))} - ${at(minutes(a))} - 2px)`, top: `${(i / rows.length) * 100}%`, height: `calc(${100 / rows.length}% - 2px)`, '--m': s.color } })))), el('b', { style: { left: at(minutes(time)) } }));
}
band(state.time);

// ---------------------------------------------------------------- Uhr und Knoepfe
const clock = $('uhr');
if (clock) {
  const start = minutes(state.time);
  const t0 = Date.now();
  let day = state.date;
  setInterval(() => {
    const m = Math.floor(start + (Date.now() - t0) / 60_000) % 1440;
    const text = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    if (text === clock.textContent) return;
    clock.textContent = text;
    if (text === '00:00' && day === state.date) { day = ''; location.reload(); } // neuer Tag: neue Zahlen und neues Datum
    band(text);
  }, 1000);
}

const pressed = { leads: () => showLeads, regie: () => guided, diskret: discreet, ton: soundOn, voll: () => Boolean(document.fullscreenElement) };
function buttons() {
  document.querySelectorAll('[data-tu]').forEach((b) => b.setAttribute('aria-pressed', String(pressed[b.dataset.tu]())));
}
let awake = null;
const act = {
  leads() { showLeads = !showLeads; save('puls-leads', showLeads ? '1' : '0'); redraw(); },
  regie() { guided = !guided; save('puls-regie', guided ? '1' : '0'); lastTouch = 0; if (!guided) { hideCard(); city?.home(2200); } else tourAt = 0; },
  diskret() { setDiscreet(!discreet()); },
  ton() { setSound(!soundOn()); },
  async voll() {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen?.().catch(() => {});
  },
};
document.addEventListener('fullscreenchange', async () => {
  buttons();
  if (document.fullscreenElement) awake = await navigator.wakeLock?.request('screen').catch(() => null);
  else await awake?.release?.().catch(() => {});
});
document.querySelectorAll('[data-tu]').forEach((b) => b.addEventListener('click', async () => { await act[b.dataset.tu](); buttons(); }));
if (full && !desk) {
  buttons();
  const KEYS = { l: 'leads', k: 'regie', d: 'diskret', t: 'ton', f: 'voll' };
  addEventListener('keydown', async (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    const name = KEYS[e.key.toLowerCase()];
    if (name) { await act[name](); buttons(); }
  });
  // Ruhe im Bild: Bedienung blendet aus, wenn sich die Maus nicht bewegt
  let idle = 0;
  const wake = () => { document.body.classList.remove('ruhe'); clearTimeout(idle); idle = setTimeout(() => document.body.classList.add('ruhe'), 4500); };
  for (const name of ['pointermove', 'pointerdown', 'keydown']) addEventListener(name, wake, { passive: true });
  wake();
}
