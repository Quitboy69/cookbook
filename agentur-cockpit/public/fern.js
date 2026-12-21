// Fernbedienung: grosse Knoepfe, Stichworte, Zeit. Fragt nach, statt eine Verbindung offen zu halten – das klappt auch unterwegs.
import { el } from '/assets/netz.js';
import { t } from '/assets/worte.js';

let state = JSON.parse(document.getElementById('fern-daten').textContent);
const base = location.pathname;
const $ = (id) => document.getElementById(id);
const main = document.querySelector('main');
let offset = Date.now() - state.now;
let lost = 0;

function draw(next) {
  if (next.error) return over(next.error);
  if (next.rev < state.rev) return;
  const changed = next.scene !== state.scene || next.step !== state.step;
  state = next;
  offset = Date.now() - state.now;
  render(changed);
}
function render(changed) {
  $('f-titel').textContent = state.title;
  $('f-sag').textContent = state.say;
  $('f-tipp').textContent = state.tip;
  $('f-punkte').replaceChildren(...state.scenes.map((title, i) => el('li', {}, el('button', { type: 'button', 'aria-label': title, disabled: i === state.scenes.length - 1 && !state.last, 'aria-current': i === state.scene ? 'step' : null, on: { click: () => send({ szene: i }) } }, String(i + 1)))));
  const dials = $('f-regler');
  dials.hidden = state.key !== 'luecken';
  const dial = (name, label, step, unit) => el('div', {}, el('span', {}, label), el('button', { type: 'button', on: { click: () => send({ [name]: Math.max(0, state.calc[name] - step) }) } }, '−'), el('output', {}, `${state.calc[name]}${unit}`), el('button', { type: 'button', on: { click: () => send({ [name]: state.calc[name] + step }) } }, '+'));
  dials.replaceChildren(dial('absagen', t('Absagen pro Woche'), 1, ''), dial('preis', t('Preis pro Termin'), 5, ' €'));
  $('f-einwand').querySelector('dl').replaceChildren(...state.objections.flatMap(([q, a]) => [el('dt', {}, q), el('dd', {}, a)]));
  if (changed) {
    main.scrollTo(0, 0);
    main.animate([{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' });
  }
}
function over(text) {
  main.replaceChildren(el('p', { id: 'f-sag' }, text));
  document.querySelector('footer').hidden = true;
}
async function call(path, options) {
  const res = await fetch(base + path, options).catch(() => null);
  lost = res ? 0 : lost + 1;
  document.body.classList.toggle('weg', lost > 2);
  const data = await res?.json().catch(() => null);
  if (data) draw(data);
}
const send = (body) => {
  navigator.vibrate?.(12);
  return call('', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
};
document.querySelectorAll('[data-tu]').forEach((b) => b.addEventListener('click', () => send({ richtung: b.dataset.tu })));
addEventListener('keydown', (e) => {
  const dir = ['ArrowRight', 'PageDown', ' '].includes(e.key) ? 'weiter' : ['ArrowLeft', 'PageUp'].includes(e.key) ? 'zurueck' : null;
  if (dir && !e.repeat && !e.target.closest('button,summary')) (e.preventDefault(), send({ richtung: dir }));
});
setInterval(() => { if (!document.hidden) call('/stand'); }, 1500);
setInterval(() => {
  const s = state.startedAt ? Math.max(0, Math.floor((Date.now() - offset - state.startedAt) / 1000)) : 0;
  $('f-zeit').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}, 500);
const stayAwake = () => navigator.wakeLock?.request('screen').catch(() => {});
stayAwake();
document.addEventListener('visibilitychange', () => { if (!document.hidden) stayAwake(); });
render(false);
