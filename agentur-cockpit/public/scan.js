// Einlesen: Foto der Preisliste (ueber das Mac- oder Windows-Programm) oder kopierter Text -> Leistungen, Oeffnungszeiten, Kontakt.
// Links liegt die Vorlage, rechts druckt sich das Ergebnis als Bon aus und laesst sich vor dem Uebernehmen aendern.
import { klang } from '/assets/klang.js';
import { ruf, zeigen } from '/assets/geraet.js';
import { el } from '/assets/netz.js';
import { labels, t } from '/assets/worte.js';

const cfg = JSON.parse(document.getElementById('cockpit').textContent);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const pause = (ms) => new Promise((r) => { setTimeout(r, still ? 0 : ms); });
const euro = (cents) => (cents === null ? '' : (cents / 100).toFixed(2).replace('.', ','));
const cents = (text) => { const n = Number(String(text).replace(/[^\d.,]/g, '').replace(/\.(?=\d{3})/g, '').replace(',', '.')); return String(text).trim() && Number.isFinite(n) ? Math.round(n * 100) : null; };
const touch = matchMedia('(pointer: coarse)').matches;
const DAYS = labels({ mo: 'Mo', di: 'Di', mi: 'Mi', do: 'Do', fr: 'Fr', sa: 'Sa', so: 'So' });
const CONTACT = labels({ name: 'Name', phone: 'Telefon', email: 'E-Mail', website: 'Website', street: 'Straße & Nr.', postcode: 'PLZ', city: 'Ort' });

let box = null;
let job = null; // { button, wants, run }
let found = null;
const $ = (sel) => box.querySelector(sel);

/** „Mo bis Fr 9:00–18:00, Sa 8:00–13:00“ */
function hoursLine(hours) {
  const groups = [];
  for (const [key, short] of Object.entries(DAYS)) {
    const last = groups.at(-1);
    if (last?.value === hours[key]) last.to = short;
    else groups.push({ from: short, to: short, value: hours[key] });
  }
  return groups.filter((g) => g.value).map((g) => `${g.from === g.to ? t(g.from) : t`${t(g.from)} bis ${t(g.to)}`} ${g.value.replace(/-/g, '–')}`).join(' · ');
}

function build() {
  const file = el('input', { type: 'file', accept: 'image/*,application/pdf', 'aria-label': t('Foto auswählen') });
  box = el('dialog', { class: 'scan', 'aria-labelledby': 'sc-titel' },
    el('header', {}, el('h2', { id: 'sc-titel' }, t('Einlesen')), el('button', { type: 'button', class: 'sc-zu', 'aria-label': t('Schließen'), on: { click: () => box.close() } }, '×')),
    el('div', { class: 'sc-teile' },
      el('div', { class: 'sc-vorlage' },
        cfg.lesen ? el('label', { class: 'sc-ablage' }, file, el('b', {}, touch ? t('Foto aufnehmen oder auswählen') : t('Foto hierher ziehen oder auswählen')), el('span', {}, touch ? t('Preisliste, Schild an der Tür oder Visitenkarte') : t('Preisliste, Schild an der Tür oder Visitenkarte. Einfügen aus der Zwischenablage geht auch.'))) : null,
        el('figure', { hidden: true }, el('div', { class: 'sc-foto' }, el('img', { alt: '' }), el('i', { class: 'sc-licht' }))),
        el('label', { class: 'sc-text' }, el('span', {}, cfg.lesen ? t('Oder Text einfügen, zum Beispiel von der Website') : t('Text einfügen, zum Beispiel von der Website')), el('textarea', { rows: cfg.lesen ? 4 : 10, spellcheck: 'false' })),
        el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn', 'data-text': true, on: { click: readText } }, t('Text einlesen')), el('button', { type: 'button', class: 'btn', hidden: true, 'data-braucht': 'iphone', on: { click: fromPhone } }, t('Mit dem iPhone aufnehmen')), el('button', { type: 'button', class: 'btn', hidden: true, 'data-neu': true, on: { click: reset } }, t('Anderes Foto'))),
        cfg.lesen ? null : el('p', { class: 'sc-tipp' }, t('Fotos liest das Mac- oder Windows-Programm. Am iPhone kannst du den Text im Foto gedrückt halten, kopieren und hier einfügen.'))),
      el('div', { class: 'sc-ergebnis' }, el('div', { class: 'sc-bon', 'aria-live': 'polite' }), el('div', { class: 'sc-optionen' }), el('p', { class: 'sc-fehler', role: 'alert' }), el('button', { type: 'button', class: 'btn primary wide', disabled: true, 'data-nehmen': true, on: { click: take } }, t('Übernehmen')))));
  file.addEventListener('change', async () => {
    const chosen = file.files[0];
    if (!chosen) return;
    // Erst in den Speicher holen, dann das Feld leeren: So laesst sich dieselbe Datei noch einmal waehlen
    const copy = new Blob([await chosen.arrayBuffer()], { type: chosen.type });
    file.value = '';
    readPhoto(copy);
  });
  box.addEventListener('dragover', (e) => { if (cfg.lesen) { e.preventDefault(); box.classList.add('drueber'); } });
  box.addEventListener('dragleave', (e) => { if (!box.contains(e.relatedTarget)) box.classList.remove('drueber'); });
  box.addEventListener('drop', (e) => {
    e.preventDefault();
    box.classList.remove('drueber');
    const image = [...e.dataTransfer.files][0];
    if (image && cfg.lesen) readPhoto(image);
    else if (e.dataTransfer.getData('text')) { $('textarea').value = e.dataTransfer.getData('text'); readText(); }
  });
  box.addEventListener('paste', (e) => {
    const image = [...(e.clipboardData?.files || [])].find((f) => f.type.startsWith('image/'));
    if (image && cfg.lesen) { e.preventDefault(); readPhoto(image); }
  });
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
  document.body.append(box);
  zeigen(box);
}

/** Mac: Kamera des iPhones oeffnen – das Foto kommt ueber bild() zurueck */
function fromPhone(e) {
  const { x, y, width, height } = e.currentTarget.getBoundingClientRect();
  ruf('iphone', { x, y, width, height }).catch(() => {});
}

function reset() {
  found = null;
  if (job) job.run++;
  box.classList.remove('liest', 'fertig');
  $('figure').hidden = true;
  $('[data-neu]').hidden = true;
  if ($('.sc-ablage')) $('.sc-ablage').hidden = false;
  $('.sc-text').hidden = $('[data-text]').hidden = false;
  $('textarea').value = '';
  $('.sc-fehler').textContent = '';
  $('.sc-optionen').replaceChildren();
  $('[data-nehmen]').disabled = true;
  $('[data-nehmen]').textContent = t('Übernehmen');
  $('.sc-bon').replaceChildren(el('p', { class: 'sc-leer' }, job?.wants.includes('leistungen') ? t('Hier erscheinen Leistungen, Dauer und Preis. Du kannst alles noch ändern.') : t('Hier erscheinen Name, Adresse und Telefonnummer. Du kannst alles noch ändern.')));
}

const fail = (text) => { box.classList.remove('liest'); $('.sc-fehler').textContent = text; };
async function ask(url, options) {
  const res = await fetch(url, options).catch(() => null);
  const data = await res?.json().catch(() => null);
  return data || { error: t('Keine Verbindung zum Cockpit. Läuft das Programm noch?') };
}

async function readText() {
  const text = $('textarea').value.trim();
  if (!text) return $('textarea').focus();
  const run = ++job.run;
  $('.sc-fehler').textContent = '';
  const data = await ask('/admin/einlesen', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, category: job.category, _csrf: cfg.csrf }) });
  if (run !== job.run) return;
  if (data.error) return fail(data.error);
  print(data, run);
}

export async function readPhoto(file) {
  const run = ++job.run;
  $('.sc-fehler').textContent = '';
  const img = $('.sc-foto img');
  URL.revokeObjectURL(img.src);
  img.src = URL.createObjectURL(file);
  $('.sc-foto').querySelectorAll('b').forEach((b) => b.remove());
  $('figure').hidden = false;
  $('.sc-ablage').hidden = true;
  $('.sc-text').hidden = $('[data-text]').hidden = true;
  $('[data-neu]').hidden = false;
  $('.sc-bon').replaceChildren(el('p', { class: 'sc-leer' }, t('Der Text wird erkannt …')));
  box.classList.remove('fertig');
  box.classList.add('liest');
  const data = await ask(`/admin/einlesen/bild?branche=${encodeURIComponent(job.category)}`, { method: 'POST', headers: { 'content-type': file.type || 'application/octet-stream', 'x-csrf': cfg.csrf }, body: file });
  if (run !== job.run) return;
  if (data.error) return fail(data.error);
  if (data.image) await new Promise((done) => { img.onload = done; img.onerror = done; img.src = data.image; });
  box.classList.remove('liest');
  $('.sc-foto').append(...data.pieces.map((p) => el('b', { 'data-zeile': p.row, style: { left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: `${p.w * 100}%`, height: `${p.h * 100}%` } })));
  print(data, run);
}

// ---------------------------------------------------------------- Bon
const light = (row) => $('.sc-foto').querySelectorAll(`b[data-zeile="${row}"]`).forEach((b) => b.classList.add('an'));

async function print(data, run) {
  found = data;
  const bon = $('.sc-bon');
  const lines = [];
  const wants = (x) => job.wants.includes(x);
  if (wants('kontakt') && data.contact) lines.push(...Object.entries(CONTACT).filter(([key]) => data.contact[key]).map(([key, label]) => el('div', { class: 'sc-zeile kontakt' }, el('span', {}, t(label)), el('input', { 'data-kontakt': key, value: data.contact[key], 'aria-label': t(label) }))));
  if (wants('leistungen')) lines.push(...data.services.map((s) => {
    const line = el('div', { class: `sc-zeile${s.guessed ? ' geschaetzt' : ''}`, 'data-leistung': true },
      el('input', { type: 'checkbox', checked: true, 'aria-label': t('Übernehmen') }), el('input', { value: s.name, 'data-feld': 'name', 'aria-label': t('Leistung') }),
      el('label', {}, el('input', { value: s.minutes, inputmode: 'numeric', 'data-feld': 'minutes', 'aria-label': t('Minuten') }), ' Min'),
      el('label', {}, el('input', { value: euro(s.cents), inputmode: 'decimal', 'data-feld': 'cents', placeholder: '–', 'aria-label': t('Preis') }), ' €'));
    line.row = s.row;
    return line;
  }));
  const hours = wants('zeiten') && data.hours ? hoursLine(data.hours) : '';
  const options = $('.sc-optionen');
  options.replaceChildren();
  const option = (name, text, on) => options.append(el('label', {}, el('input', { type: 'checkbox', name, checked: on, on: { change: sum } }), el('span', {}, text)));
  if (hours) option('zeiten', t`Öffnungszeiten übernehmen: ${hours}`, true);
  if (wants('leistungen') && wants('kontakt') && data.contact) option('kontakt', t('Leere Kontaktfelder ausfüllen'), true);
  if (lines.length && job.button.dataset.url && wants('leistungen') && data.services.length) option('ersetzen', t('Bisherige Leistungen ersetzen'), job.button.dataset.ersetzen === '1');
  if (!lines.length && !hours) {
    bon.replaceChildren(el('p', { class: 'sc-leer' }, wants('leistungen') ? t('Keine Preise gefunden. Am besten gerade von vorne und bei gutem Licht fotografieren.') : t('Keine Adresse und keine Telefonnummer gefunden.')));
    return sum();
  }
  bon.replaceChildren(el('p', { class: 'sc-kopf' }, job.name || t('Eingelesen')));
  for (const line of lines) {
    if (run !== job.run) return;
    bon.append(line);
    line.scrollIntoView({ block: 'nearest' });
    if (line.row !== undefined) light(line.row);
    if (!still) line.animate([{ clipPath: 'inset(0 0 100% 0)', transform: 'translateY(-10px)' }, { clipPath: 'inset(0)', transform: 'none' }], { duration: 170, easing: 'steps(4, end)' });
    try { klang('druck'); } catch { /* ohne Ton geht es auch */ }
    await pause(lines.length > 16 ? 60 : 105);
  }
  if (data.services.some((s) => s.guessed) && wants('leistungen')) bon.append(el('p', { class: 'sc-fuss' }, t('Unterstrichene Dauer ist geschätzt. Bitte kurz prüfen.')));
  box.classList.add('fertig');
  sum();
}

const picked = () => [...box.querySelectorAll('[data-leistung]')].filter((l) => l.querySelector('[type=checkbox]').checked).map((l) => {
  const value = (name) => l.querySelector(`[data-feld="${name}"]`).value.trim();
  return { name: value('name'), minutes: Number(value('minutes')) || 30, cents: cents(value('cents')) };
}).filter((s) => s.name);
const chosen = (name) => Boolean($(`.sc-optionen [name="${name}"]`)?.checked);

function sum() {
  const n = picked().length;
  const button = $('[data-nehmen]');
  const contact = box.querySelectorAll('[data-kontakt]').length;
  button.disabled = !n && !chosen('zeiten') && !contact;
  button.textContent = n ? (n === 1 ? t('1 Leistung übernehmen') : t`${n} Leistungen übernehmen`) : t('Übernehmen');
}
document.addEventListener('change', (e) => { if (e.target.closest?.('.sc-bon')) sum(); });
// Wer die Dauer aendert, hat sie geprueft
document.addEventListener('input', (e) => { if (e.target.matches?.('.sc-bon [data-feld="minutes"]')) e.target.closest('.sc-zeile').classList.remove('geschaetzt'); });

async function take() {
  const services = picked();
  const hours = chosen('zeiten') ? found.hours : null;
  if (job.button.dataset.url) {
    const data = await ask(job.button.dataset.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ services, hours, replace: chosen('ersetzen'), _csrf: cfg.csrf }) });
    if (data.error) return fail(data.error);
    location.href = data.url;
    return;
  }
  // In das Formular auf der Seite eintragen
  const form = job.button.closest('form') || document.querySelector(job.button.dataset.form);
  const set = (name, value) => { const f = form.elements[name]; if (f) { f.value = value; f.dispatchEvent(new Event('input', { bubbles: true })); f.closest('.field,td')?.animate([{ background: 'rgba(255,210,138,.55)' }, { background: 'transparent' }], { duration: 1400 }); } return Boolean(f); };
  const typed = Object.fromEntries([...box.querySelectorAll('[data-kontakt]')].map((i) => [i.dataset.kontakt, i.value.trim()]));
  for (const key of Object.keys(CONTACT)) {
    const value = typed[key] ?? (chosen('kontakt') ? found.contact[key] : '');
    if (value && (typed[key] || !form.elements[key]?.value)) set(key, value);
  }
  if (services.length) {
    const rows = [...form.querySelectorAll('[name^="s_name_"]')];
    const body = rows[0]?.closest('tbody');
    services.slice(0, 14).forEach((s, i) => {
      if (!rows[i]) {
        const copy = body.lastElementChild.cloneNode(true);
        copy.querySelectorAll('input').forEach((f) => { f.name = f.name.replace(/\d+$/, i); f.value = ''; });
        body.append(copy);
      }
      set(`s_name_${i}`, s.name);
      set(`s_min_${i}`, s.minutes);
      set(`s_preis_${i}`, euro(s.cents));
    });
    for (let i = services.length; i < rows.length; i++) for (const name of ['s_name_', 's_min_', 's_preis_']) set(name + i, '');
  }
  if (hours) for (const [key, value] of Object.entries(hours)) set(`h_${key}`, value);
  box.close();
}

// ---------------------------------------------------------------- Oeffnen
export function einlesen(button, file = null) {
  if (!box) build();
  const category = button.dataset.branche || (button.closest('form') || document.querySelector(button.dataset.form))?.elements.category?.value || '';
  job = { button, category, wants: button.dataset.scan.split(' '), name: button.dataset.name || '', run: (job?.run || 0) + 1 };
  reset();
  $('h2').textContent = button.dataset.titel || button.textContent;
  if (!box.open) box.showModal();
  if (file) readPhoto(file);
  else if (!cfg.lesen) $('textarea').focus();
}
document.addEventListener('click', (e) => {
  const button = e.target.closest('[data-scan]');
  if (button) einlesen(button);
});
/** Vom Programm: Foto, das mit dem iPhone aufgenommen oder auf das Programm gezogen wurde */
export function bild(file) {
  if (box?.open) return void readPhoto(file);
  const button = document.querySelector('[data-scan]');
  if (button) einlesen(button, file);
}
