// Buehne der Vorfuehrung. Der Server kennt den Stand (Szene, Schritt, Termine), diese Datei zeichnet ihn –
// so bleiben Laptop, Fernbedienung und das Handy des Betriebs immer gleich weit.
import { mountCity } from '/assets/city.js';
import { klang } from '/assets/klang.js';
import { el, konfetti } from '/assets/netz.js';
import { unterschriftsfeld } from '/assets/unterschrift.js';
import { LOCALE, count, t } from '/assets/worte.js';

const boot = JSON.parse(document.getElementById('show-daten').textContent);
const id = document.body.dataset.id;
const root = document.getElementById('szene');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(.2,.9,.25,1)';
let state = boot.state;
let city = null;
let view = null; // aktuelle Szene: { key, update, leave }
let loud = true;
const play = (kind) => { if (loud) try { klang(kind); } catch { /* ohne Ton geht es auch */ } };

const euro = (cents, digits = cents % 100 ? 2 : 0) => new Intl.NumberFormat(LOCALE.replace('de-AT', 'de-DE'), { style: 'currency', currency: 'EUR', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(cents / 100);
const minutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const key = (s = state) => s.scenes[s.scene].key;

// ---------------------------------------------------------------- Verbindung
async function send(path, body = {}) {
  const res = await fetch(`/admin/show/${id}/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ ...body, _csrf: boot.csrf }) }).catch(() => null);
  const data = await res?.json().catch(() => null);
  if (!data) return { error: t('Keine Verbindung zum Cockpit. Läuft das Programm noch?') };
  if (data.scenes) apply(data);
  return data;
}
let loading = false, again = false;
async function refresh() {
  if (loading) return void (again = true);
  loading = true;
  const res = await fetch(`/admin/show/${id}/stand`).catch(() => null);
  loading = false;
  if (res?.status === 404 || res?.redirected) return void (location.href = '/admin/show');
  if (res?.ok) apply(await res.json());
  if (again) (again = false, refresh());
}
let live = false;
const stream = new EventSource(`/admin/show/${id}/strom`);
stream.onopen = () => { live = true; };
stream.onerror = () => { live = false; };
stream.onmessage = refresh;
setInterval(() => { if (!live && !document.hidden) refresh(); }, 2000);

function apply(next) {
  if (next.rev < state.rev) return;
  const old = state;
  state = next;
  const fresh = key(old) !== key(next);
  if (fresh || !view) enter(old);
  else view.update(next, old);
  camera(next, old, fresh);
  dots();
}
const go = (dir) => send('schritt', { richtung: dir });

// ---------------------------------------------------------------- Bausteine
const h = (text, cls = '') => el('h1', { class: cls }, text);
const button = (text, cls, fn) => el('button', { type: 'button', class: `kn ${cls}`, on: { click: fn } }, text);
const qrImage = (kind, alt) => el('img', { class: 'qr', src: `/admin/show/${id}/qr/${kind}.svg?r=${state.links[kind].slice(-12)}`, alt });

/** Buchstaben nacheinander erscheinen lassen. */
function letters(node, text) {
  node.setAttribute('aria-label', text);
  node.style.setProperty('--gr', Math.min(11, Math.max(5, 130 / text.length)).toFixed(1));
  node.replaceChildren(...text.split(' ').flatMap((word, w) => [w ? ' ' : null, el('span', { class: 'wort', 'aria-hidden': 'true' }, ...[...word].map((c) => el('i', {}, c)))].filter(Boolean)));
  if (still) return;
  node.querySelectorAll('i').forEach((i, n) => i.animate([{ opacity: 0, transform: 'translateY(.5em) rotate(8deg)' }, { opacity: 1, transform: 'none' }], { duration: 700, delay: n * 38, easing: EASE, fill: 'backwards' }));
}
function countUp(node, to, format, ms = 900) {
  const from = Number(node.dataset.v || 0);
  if (from === to && node.textContent) return;
  node.dataset.v = to;
  if (still) return void (node.textContent = format(to));
  const t0 = performance.now();
  const tick = (now) => {
    if (Number(node.dataset.v) !== to) return;
    const k = Math.min(1, (now - t0) / ms);
    node.textContent = format(Math.round(from + (to - from) * (1 - (1 - k) ** 4)));
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
/** Element von einer Stelle auf dem Bildschirm an seinen Platz fliegen lassen. */
function flyFrom(node, rect, ms = 1100) {
  if (still || !rect) return Promise.resolve();
  const to = node.getBoundingClientRect();
  const dx = rect.left + rect.width / 2 - to.left - to.width / 2, dy = rect.top + rect.height / 2 - to.top - to.height / 2;
  node.style.zIndex = 40;
  return node.animate([
    { transform: `translate(${dx}px,${dy}px) scale(.3) rotate(-14deg)`, opacity: 0 },
    { transform: `translate(${dx * 0.75}px,${dy * 0.7 - 90}px) scale(1.25) rotate(7deg)`, opacity: 1, offset: 0.35 },
    { transform: `translate(${dx * 0.2}px,${dy * 0.15 - 50}px) scale(1.18) rotate(-3deg)`, opacity: 1, offset: 0.72 },
    { transform: 'none', opacity: 1 },
  ], { duration: ms, easing: 'cubic-bezier(.45,.05,.3,1)' }).finished.then(() => { node.style.zIndex = ''; }, () => {});
}
/** Zettel reisst entzwei, beide Haelften fallen aus dem Bild. */
function tear(node) {
  const r = node.getBoundingClientRect();
  if (!still) for (const side of [-1, 1]) {
    const half = node.cloneNode(true);
    half.classList.add('haelfte');
    Object.assign(half.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: 0, zIndex: 60, clipPath: side < 0 ? 'polygon(0 0,52% 0,47% 22%,53% 45%,46% 68%,51% 100%,0 100%)' : 'polygon(52% 0,100% 0,100% 100%,51% 100%,46% 68%,53% 45%,47% 22%)' });
    document.body.append(half);
    half.animate([{ transform: 'none' }, { transform: `translate(${side * 26}px,-16px) rotate(${side * 5}deg)`, offset: 0.22 }, { transform: `translate(${side * 150}px,${innerHeight}px) rotate(${side * 60}deg)`, opacity: 0.9 }], { duration: 1500, easing: 'cubic-bezier(.35,.1,.8,.6)', fill: 'forwards' }).finished.then(() => half.remove());
  }
  node.remove();
}

/** Der Tag auf Papier: Stunden, Termine, freie Plaetze. */
function daySheet() {
  const box = el('div', { class: 'raster' });
  const node = el('section', { class: 'blatt tag' }, el('h2', {}, state.day.label), box);
  const open = Math.min(...state.day.intervals.map((i) => i[0])), close = Math.max(...state.day.intervals.map((i) => i[1]));
  const pct = (m) => ((m - open) / (close - open)) * 100;
  const place = (n, a, b) => { n.style.top = `${pct(a)}%`; n.style.height = `calc(${pct(b) - pct(a)}% - 3px)`; return n; };
  for (let m = Math.ceil(open / 60) * 60; m <= close; m += 60) box.append(el('small', { style: { top: `${pct(m)}%` } }, clock(m)));
  state.day.intervals.slice(1).forEach((i, n) => box.append(place(el('div', { class: 'pause' }, t('Pause')), state.day.intervals[n][1], i[0])));
  const tickets = new Map();
  const free = el('div', { class: 'freie' });
  box.append(free);
  const ticket = (b) => place(el('article', { class: `zettel ${b.kind}${b.victim ? ' opfer' : ''}${minutes(b.end) - minutes(b.start) < 25 ? ' klein' : ''}` }, el('time', {}, b.start), el('b', {}, b.service), el('span', {}, b.name)), minutes(b.start), minutes(b.end));
  return {
    node,
    get: (bid) => tickets.get(bid),
    /** Zeichnen; gibt die neu dazugekommenen Zettel zurueck. */
    draw(st, hidden = () => false) {
      const list = st.bookings.filter((b) => b.date === st.day.date && !hidden(b));
      const added = [];
      for (const b of list) if (!tickets.has(b.id)) {
        const n = ticket(b);
        tickets.set(b.id, n);
        box.append(n);
        added.push([b, n]);
      }
      for (const [bid, n] of tickets) if (!list.some((b) => b.id === bid)) (tickets.delete(bid), n.classList.contains('opfer') && !hidden({ id: bid, kind: 'beispiel' }) ? tear(n) : n.remove());
      const gaps = [];
      for (const [a, b] of st.day.intervals) {
        let pos = a;
        for (const x of [...list].sort((p, q) => p.start.localeCompare(q.start)).filter((x) => minutes(x.start) >= a && minutes(x.end) <= b)) {
          if (minutes(x.start) - pos >= (st.main?.minutes || 30)) gaps.push([pos, minutes(x.start)]);
          pos = Math.max(pos, minutes(x.end));
        }
        if (b - pos >= (st.main?.minutes || 30)) gaps.push([pos, b]);
      }
      free.replaceChildren(...gaps.map(([a, b]) => place(el('div', { class: `frei${st.victim && st.victim.cancelled && minutes(st.victim.start) >= a && minutes(st.victim.start) < b ? ' luecke' : ''}`, 'data-ab': clock(a) }, st.victim?.cancelled && minutes(st.victim.start) >= a && minutes(st.victim.start) < b ? t('leer') : t('frei')), a, b)));
      return added;
    },
  };
}

// ---------------------------------------------------------------- Szenen
const views = {
  // 1 · Die Stadt, dann der eigene Betrieb
  stadt() {
    const title = h('', 'riesig'), sub = el('p', { class: 'gross' }), top = el('p', { class: 'vor' }, `${boot.today}, ${boot.time}`);
    root.replaceChildren(el('section', { class: 'sz unten' }, top, title, sub));
    let shown = null;
    const update = (st) => {
      if (shown === st.step) return;
      shown = st.step;
      if (st.step === 0) {
        letters(title, st.shop.city || boot.agency);
        const n = city?.stats().buildings;
        sub.textContent = n ? t`${n.toLocaleString(LOCALE)} Häuser, jedes steht wirklich da.` : t('Ihre Stadt, heute Abend.');
      } else {
        letters(title, st.shop.name);
        sub.textContent = t('Ihr Geschäft hat gleich geschlossen. Ihr Kalender nicht.');
        top.textContent = st.shop.address;
        play('interessent');
      }
    };
    return { update };
  },

  // 2 · Eigene Zahlen, Zettel fallen aus dem Kalender
  luecken() {
    const COLUMNS = 6, ROWS = 6;
    const slots = Array.from({ length: COLUMNS * ROWS }, (_, i) => el('i', { style: { '--n': i } }));
    // Reihenfolge, in der Plaetze leer werden: gestreut, aber immer gleich
    const order = slots.map((_, i) => i).sort((a, b) => ((a * 7919 + 13) % 36) - ((b * 7919 + 13) % 36));
    const sum = el('strong', { class: 'summe' }, euro(0)), year = el('p', { class: 'jahr' }), formula = el('p', { class: 'formel' });
    const dial = (name, label, unit, steps) => {
      const out = el('output', {});
      const range = el('input', { type: 'range', min: 0, max: name === 'absagen' ? 20 : 200, step: name === 'absagen' ? 1 : 5, 'aria-label': label });
      const set = (v) => { range.value = v; out.textContent = unit(v); };
      let timer = 0;
      const push = (v) => { set(v); clearTimeout(timer); timer = setTimeout(() => send('zahlen', { [name]: v }), 90); };
      range.addEventListener('input', () => push(Number(range.value)));
      const bump = (d) => push(Math.max(0, state.calc[name] + d));
      return { name, set, range, node: el('div', { class: 'regler' }, el('span', {}, label), el('div', {}, button('−', 'rund', () => bump(-steps)), out, button('+', 'rund', () => bump(steps))), range) };
    };
    const dials = [dial('absagen', t('Absagen pro Woche, die leer bleiben'), (v) => String(v), 1), dial('preis', t('Durchschnittlicher Preis pro Termin'), (v) => euro(v * 100, 0), 5)];
    const week = el('div', { class: 'woche', 'aria-hidden': 'true' }, ...['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'].map((d) => el('small', {}, new Intl.DateTimeFormat(LOCALE, { weekday: 'short', timeZone: 'UTC' }).format(new Date(`2026-01-${{ Mo: '05', Di: '06', Mi: '07', Do: '08', Fr: '09', Sa: '10' }[d]}T12:00:00Z`)))), ...slots);
    root.replaceChildren(el('section', { class: 'sz zwei rechnen' }, el('div', {}, h(t('Was leere Plätze kosten')), ...dials.map((d) => d.node), el('div', { class: 'ergebnis' }, sum, el('span', {}, t('im Monat')), year), formula), el('div', { class: 'blatt kalender' }, week)));
    let empty = 0;
    const update = (st) => {
      const c = st.calc;
      for (const d of dials) if (document.activeElement !== d.range) d.set(c[d.name]);
      countUp(sum, c.monat * 100, (v) => euro(v, 0));
      root.firstChild.classList.toggle('ernst', st.step === 1);
      year.textContent = st.step === 1 && c.jahr ? t`Das sind ${euro(c.jahr * 100, 0)} im Jahr.` : '';
      formula.textContent = c.monat ? t`${c.absagen} Absagen × ${euro(c.preis * 100, 0)} × 52 Wochen ÷ 12 Monate. Ihre Zahlen, keine Schätzung von uns.` : t('Stellen Sie Ihre eigenen Zahlen ein.');
      const n = Math.min(order.length, c.absagen);
      for (let i = empty; i < n; i++) fall(slots[order[i]], (i - empty) * 90);
      for (let i = n; i < empty; i++) slots[order[i]].classList.remove('leer');
      if (n > empty) play('luecke');
      empty = n;
    };
    const fall = (slot, delay) => {
      const r = slot.getBoundingClientRect();
      slot.classList.add('leer');
      if (still || !r.width) return;
      const drop = el('i', { class: 'faellt' });
      Object.assign(drop.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, background: getComputedStyle(slot).getPropertyValue('--f') });
      document.body.append(drop);
      const side = Math.random() * 260 - 130;
      drop.animate([{ transform: 'none' }, { transform: `translate(${side * 0.15}px,-22px) rotate(${side * 0.06}deg)`, offset: 0.2 }, { transform: `translate(${side}px,${innerHeight - r.top + 60}px) rotate(${side * 1.4}deg)` }], { duration: 1300 + Math.random() * 500, delay, easing: 'cubic-bezier(.4,0,.9,.6)', fill: 'both' }).finished.then(() => drop.remove());
    };
    return { update };
  },

  // 3 · Selbst buchen: eigenes Handy oder das Handy am Bildschirm
  buchen() {
    const sheet = daySheet();
    const headline = h('');
    const frame = el('iframe', { src: `/b/${state.shop.slug}?buehne=1#buchen`, title: t('Buchungsseite') });
    const phone = el('div', { class: 'handy' }, frame);
    const code = state.links.buchen ? el('div', { class: 'scan' }, qrImage('buchen', t('Code zum Buchen')), el('p', {}, state.public.kind === 'wlan' ? t('Im selben WLAN scannen und einen Termin buchen') : t('Mit dem Handy scannen und einen Termin buchen'))) : null;
    const own = el('div', { class: 'eigene' });
    root.replaceChildren(el('section', { class: `sz drei buchen${code ? '' : ' ohne-code'}` }, el('div', { class: 'kopf' }, headline), sheet.node, el('div', { class: 'mitte' }, code || el('div', { class: 'wink' }, el('p', {}, t('Hier auf „Termin buchen“ tippen')), svg('<svg viewBox="0 0 150 60"><path d="M6 14C44 54 92 56 138 34M116 24l24 9-14 21"/></svg>')), own), phone));
    // Pfeiltasten und Presenter sollen auch nach einem Klick ins Handy funktionieren, aber nicht beim Tippen in ein Feld
    const pass = (f) => f.addEventListener('load', () => {
      try {
        f.contentWindow.addEventListener('keydown', (e) => {
          if (['PageDown', 'PageUp', 'Escape'].includes(e.key) || (['ArrowLeft', 'ArrowRight'].includes(e.key) && !e.target.closest?.('input, select, textarea'))) keys(e);
        });
      } catch { /* fremde Seite */ }
    });
    pass(frame);
    const known = new Set(state.bookings.filter((b) => b.kind === 'eigen').map((b) => b.id));
    // Schritt 3: dieselbe echte Seite in jeder Sprache. Die naechste laedt unsichtbar und blendet dann ueber.
    let front = frame, turn = 0, spoken = '';
    const speak = (lang) => {
      clearTimeout(turn);
      spoken = lang;
      list.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.lang === lang)));
      const next = el('iframe', { class: 'wartet', src: `/b/${state.shop.slug}?buehne=1&lang=${lang}#buchen`, title: t('Buchungsseite') });
      pass(next);
      next.addEventListener('load', () => setTimeout(() => {
        if (spoken !== lang) return void next.remove();
        next.classList.remove('wartet');
        const old = front;
        front = next;
        setTimeout(() => old.remove(), 500);
      }, 500));
      phone.append(next);
    };
    const names = boot.sprachen.map(([code]) => code);
    const tour = (i) => { speak(names[i % names.length]); turn = setTimeout(() => tour(i + 1), 3600); };
    const list = el('div', { class: 'sprachliste' }, ...boot.sprachen.map(([code, name]) => el('button', { type: 'button', lang: code, on: { click: () => speak(code) } }, name)));
    root.querySelector('.mitte').append(list);
    const card = (b) => el('article', { class: 'schein' }, el('small', {}, new Intl.DateTimeFormat(LOCALE, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${b.date}T12:00:00Z`))), el('strong', {}, t`${b.start} Uhr`), el('span', {}, b.service), el('em', {}, b.name));
    const update = (st) => {
      const mine = st.bookings.filter((b) => b.kind === 'eigen');
      const all = st.step === 2;
      headline.textContent = all ? t('In der Sprache Ihrer Kundschaft.') : mine.length ? t('Gebucht. Ganz ohne Anruf.') : t('Buchen Sie bei sich selbst.');
      if (all !== root.firstChild.classList.contains('sprachig')) {
        root.firstChild.classList.toggle('sprachig', all);
        if (all) tour(2);
        else speak('de');
      }
      const added = sheet.draw(st);
      own.replaceChildren(...mine.slice(-2).map(card));
      root.firstChild.classList.toggle('gebucht', mine.length > 0);
      const fresh = mine.filter((b) => !known.has(b.id));
      if (!fresh.length) return;
      fresh.forEach((b) => known.add(b.id));
      const from = (code || phone).getBoundingClientRect();
      play('buchung');
      const hit = added.find(([b]) => b.id === fresh.at(-1).id);
      flyFrom(hit ? hit[1] : own.lastElementChild, from).then(() => { play('gerettet'); hit?.[1].classList.add('strahlt'); });
      setTimeout(() => konfetti({ x: 0.3, y: 0.5, menge: 110 }), still ? 0 : 950);
      city?.pulse({ id: 'ich', kind: 'buchung', power: 1.6 });
    };
    return { update, leave: () => clearTimeout(turn) };
  },

  // 4 · Absage, Warteliste, Zusage
  retter() {
    const sheet = daySheet();
    const headline = h(''), sub = el('p', { class: 'gross' }), side = el('div', { class: 'verlauf' }), timer = el('strong', { class: 'uhr' });
    root.replaceChildren(el('section', { class: 'sz zwei retten' }, sheet.node, el('div', { class: 'rechts' }, headline, sub, timer, side)));
    let since = null;
    let ticking = 0;
    let shown = '';
    const seconds = () => { timer.textContent = count(Math.max(0, Math.round((performance.now() - since) / 1000)), 'Sekunde', 'Sekunden'); };
    const people = (st) => el('ul', { class: 'nachrichten' }, st.offers.map((o, i) => el('li', { class: o.status, style: { '--i': i } }, el('b', {}, o.name), el('span', {}, o.status === 'angenommen' ? t('hat zugesagt') : o.status === 'offen' ? t`${st.victim.service}, ${o.start} Uhr ist frei. Zusagen?` : t('war einen Moment zu spät')))));
    const update = (st, old = st) => {
      const v = st.victim;
      if (!v) return void (headline.textContent = t('Der Beispieltag ist leer.'));
      const added = sheet.draw(st);
      if (v.cancelled && old.victim && !old.victim.cancelled) play('storno');
      const done = st.rescue.rescuedAt;
      const phase = done ? 'voll' : v.cancelled ? 'sucht' : 'ruhig';
      if (phase === 'sucht' && since === null) (since = performance.now(), (ticking = setInterval(seconds, 250)));
      if (phase !== 'sucht') clearInterval(ticking);
      root.firstChild.dataset.phase = phase;
      if (phase === 'ruhig') {
        headline.textContent = t`Ein normaler ${st.day.weekday}.`;
        sub.textContent = t`${v.name} hat um ${v.start} Uhr einen Termin: ${v.service}${v.cents ? `, ${euro(v.cents)}` : ''}.`;
        timer.textContent = '';
      } else if (phase === 'sucht') {
        headline.textContent = t`${v.name} sagt ab.`;
        sub.textContent = t('Das System schreibt sofort die Warteliste an. Sie müssen nichts tun.');
        seconds();
      } else {
        headline.textContent = t('Der Platz ist wieder voll.');
        sub.textContent = [v.cents ? t`${euro(v.cents)} gerettet, ohne einen einzigen Anruf.` : t('Ohne einen einzigen Anruf.'), st.rescue.simulated ? t('(Zusage für die Vorführung simuliert)') : ''].filter(Boolean).join(' ');
        timer.textContent = st.rescue.seconds ? count(st.rescue.seconds, 'Sekunde', 'Sekunden') : '';
      }
      const mark = `${phase}${st.offers.map((o) => o.status)}${st.links.zusage || ''}`;
      if (mark !== shown) {
        shown = mark;
        side.replaceChildren(...(phase === 'ruhig' ? [el('p', { class: 'frage' }, t('Was passiert bei Ihnen heute, wenn jetzt jemand absagt?'))] : [people(st), phase === 'sucht' && st.links.zusage ? el('div', { class: 'scan quer' }, qrImage('zusage', t('Code zum Zusagen')), el('p', {}, t('Sie stehen auf der Warteliste. Scannen und den Platz schnappen!'))) : null].filter(Boolean)));
      }
      if (done && !old.rescue.rescuedAt) {
        const hit = added.find(([b]) => b.kind === 'gerettet');
        play('gerettet');
        if (hit) flyFrom(hit[1], side.getBoundingClientRect()).then(() => hit[1].classList.add('strahlt'));
        setTimeout(() => konfetti({ x: 0.28, y: 0.55, menge: 150 }), still ? 0 : 900);
        city?.pulse({ id: 'ich', kind: 'gerettet', power: 1.8 });
      }
    };
    return { update, leave: () => clearInterval(ticking) };
  },

  // 5 · Nachbarschaft
  netz() {
    const headline = h(''), sub = el('p', { class: 'gross' }), box = el('div', {});
    root.replaceChildren(el('section', { class: 'sz unten netz' }, headline, sub, box));
    let shown = null;
    const bar = (x, from, span, walk = 0) => el('div', { class: `balken${x.own ? ' eigen' : ''}`, style: { '--ab': `${(from / span) * 100}%`, '--breite': `${(x.minutes / span) * 100}%` } }, el('span', {}, el('b', {}, `${x.icon} ${x.name}`), x.service), walk ? el('small', {}, walk) : null);
    const update = (st) => {
      if (shown === st.step) return;
      shown = st.step;
      const n = st.net;
      if (st.step === 0) {
        headline.textContent = t('Allein sind Sie ein Licht. Zusammen eine Stadt.');
        sub.textContent = n.mode === 'netz' ? t`${n.count} Betriebe in Gehweite schicken sich gegenseitig Kundschaft. Ohne Provision.`
          : n.count ? t`${n.count} passende Betriebe liegen in Gehweite. Wer mitmacht, zeigt freie Termine gemeinsam. Ohne Provision.` : t('Betriebe in Gehweite zeigen ihre freien Termine gemeinsam. Ohne Provision.');
        box.replaceChildren(n.mode === 'umgebung' && n.count ? el('p', { class: 'fein' }, t('Betriebe laut OpenStreetMap, noch keine Partner.')) : '');
      } else if (n.combo) {
        const { first, second, kind } = n.combo;
        const walk = 10;
        const start = kind === 'danach' ? first.minutes + walk : walk + 5;
        const span = Math.max(first.minutes, start + second.minutes + (kind === 'danach' ? 0 : walk));
        headline.textContent = kind === 'danach' ? t('Zwei Termine, ein Weg.') : t('Die Wartezeit wird Ihr Termin.');
        if (kind === 'abgeben') headline.textContent = t('Bei Ihnen wird aus Warten Freizeit.');
        sub.textContent = kind === 'danach' ? t('Nach Ihrem Termin ist nebenan gleich ein Platz frei. Ein Klick bucht beides.')
          : kind === 'abgeben' ? t('Ihre Kundschaft gibt ab und nutzt die Zeit nebenan. Ein Klick bucht beides.') : t('Wer nebenan warten muss, sieht genau dann Ihren freien Platz. Ein Klick bucht beides.');
        box.replaceChildren(el('div', { class: 'blatt kombi' }, bar(first, 0, span), bar(second, start, span)), el('p', { class: 'fein' }, t('Beispiel. Kein Betrieb erfährt, was jemand sonst noch gebucht hat.')));
      }
    };
    return { update };
  },

  // 6 · Angebot und Unterschrift
  angebot() {
    const list = el('ul', { class: 'an-liste' }), sums = el('dl', { class: 'an-summe' }), cover = el('p', { class: 'deckt' });
    const more = el('details', {}, el('summary', {}, t('Weitere Leistungen')), el('ul', { class: 'an-liste' }));
    const right = el('div', { class: 'rechts' });
    const own = el('div', {});
    root.replaceChildren(el('section', { class: 'sz zwei anbieten' }, el('div', { class: 'links' }, el('div', { class: 'blatt angebot' }, el('p', { class: 'an-von' }, boot.agency), el('h1', {}, t`Angebot für ${state.shop.name}`), list, sums, more), own), right));
    const line = (i) => el('li', { class: i.on ? 'an' : '' }, el('button', { type: 'button', role: 'switch', 'aria-checked': String(i.on), 'aria-label': i.name, on: { click: () => send('leistung', { id: i.id, an: !i.on }) } }), el('div', {}, el('strong', {}, i.name), i.on && i.text ? el('small', {}, i.text) : null), el('b', {}, euro(i.cents), el('small', {}, i.billing === 'monatlich' ? t('pro Monat') : i.billing === 'stunde' ? t('pro Stunde') : t('einmalig'))));
    let mode = '';
    let pad = null;
    const update = (st) => {
      const o = st.offer;
      list.replaceChildren(...o.items.filter((i) => i.on).map(line));
      more.lastChild.replaceChildren(...o.items.filter((i) => !i.on).map(line));
      sums.replaceChildren(...[o.monthly || !o.once ? el('div', {}, el('dt', {}, t('Monatlich, jederzeit zum Monatsende kündbar')), el('dd', {}, euro(o.monthly))) : null, o.once ? el('div', {}, el('dt', {}, t('Einmalig')), el('dd', {}, euro(o.once))) : null].filter(Boolean));
      const next = `${st.step}${st.links.angebot || ''}`;
      if (next !== mode) {
        mode = next;
        own.replaceChildren(st.step && st.links.angebot ? el('div', { class: 'scan quer' }, qrImage('angebot', t('Angebot am Handy öffnen')), el('p', {}, t('Oder in Ruhe am eigenen Handy lesen und dort unterschreiben.'))) : '');
        if (st.step === 0) {
          pad = null;
          right.replaceChildren(h(t('Alles, was Sie dafür brauchen.')), cover, el('div', { class: 'knoepfe' }, button(t('Unterschreiben'), 'stark', () => go('weiter')), button(t('Später entscheiden'), '', later)));
        } else right.replaceChildren(...signing(st));
      }
      cover.textContent = o.cover ? (o.cover === 1 ? t`Mit einem geretteten Termin zu ${euro(o.value)} ist der Monatsbetrag gedeckt.` : t`Ab ${o.cover} geretteten Terminen zu ${euro(o.value)} ist der Monatsbetrag gedeckt.`) : '';
    };
    const signing = (st) => {
      const name = el('input', { name: 'name', autocomplete: 'off', value: st.shop.person });
      const box = el('div', { class: 'feld' });
      const net = el('input', { type: 'checkbox' });
      const error = el('p', { class: 'an-fehler', role: 'alert', hidden: true });
      pad = unterschriftsfeld(box);
      const fail = (text) => { error.textContent = text; error.hidden = false; };
      const submit = async (e) => {
        if (name.value.trim().length < 3) return fail(t('Bitte Vor- und Nachnamen angeben.'));
        if (!pad.filled) return fail(t('Bitte im Feld unterschreiben.'));
        e.target.classList.add('busy');
        const res = await send('unterschrift', { name: name.value, pfad: pad.path, netz: net.checked });
        e.target.classList.remove('busy');
        if (res.error) fail(res.error);
      };
      return [h(t('In einer Minute online.')), el('div', { class: 'blatt vertragsfeld' }, error, el('label', {}, t('Vor- und Nachname'), name), el('div', { class: 'an-feld' }, el('span', {}, t('Unterschrift: Finger, Stift oder Trackpad gedrückt halten')), box, el('button', { type: 'button', on: { click: () => pad.clear() } }, t('Löschen'))),
        el('label', { class: 'an-haken' }, net, el('span', {}, t('Beim Stadt-Netzwerk mitmachen, ohne Provision, jederzeit abschaltbar'))), button(t('Kostenpflichtig beauftragen'), 'stark', submit)),
      el('div', { class: 'knoepfe' }, button(t('Später entscheiden'), '', later))];
    };
    const later = async () => {
      const res = await send('spaeter');
      if (res.error) return toast(res.error);
      right.replaceChildren(...[h(t('Das Angebot liegt für Sie bereit.')), el('p', { class: 'gross' }, t('Es gilt 30 Tage. Nehmen Sie sich die Zeit, die Sie brauchen.')), res.qr ? el('div', { class: 'scan quer' }, svg(res.qr), el('p', {}, t('Scannen und mitnehmen. Unterschreiben geht auch von zu Hause.'))) : null, el('div', { class: 'knoepfe' }, el('a', { class: 'kn', href: res.quote }, t('Angebot drucken')), button(t('Doch gleich unterschreiben'), '', () => { mode = ''; go('weiter'); }))].filter(Boolean));
    };
    return { update };
  },

  // 7 · Willkommen
  start() {
    const s = state.signed || {};
    const cards = [
      state.links.app ? el('article', { class: 'blatt' }, el('h2', {}, t('Ihre App')), qrImage('app', t('Code zur Anmeldung')), el('p', {}, t('Scannen, und Sie sind angemeldet. Der Code gilt einmal, 20 Minuten lang.'))) : null,
      el('article', { class: 'blatt' }, el('h2', {}, t('Ihr Zugang')), el('dl', { class: 'an-zugang' }, el('div', {}, el('dt', {}, t('Benutzername')), el('dd', {}, s.username || '')), el('div', {}, el('dt', {}, t('Passwort')), el('dd', {}, s.password || ''))), el('p', {}, t('Bitte notieren. Das Passwort wird nur jetzt angezeigt.'))),
      state.links.buchen ? el('article', { class: 'blatt' }, el('h2', {}, t('Ihre Buchungsseite')), qrImage('buchen', t('Code zur Buchungsseite')), el('p', {}, t('Für Theke, Schaufenster, Instagram und Google.'))) : null,
    ];
    const title = h('', 'riesig');
    root.replaceChildren(el('section', { class: 'sz willkommen' }, title, el('p', { class: 'gross' }, t('Ab jetzt kann Ihre Kundschaft rund um die Uhr buchen.')), el('div', { class: 'karten' }, cards), el('div', { class: 'knoepfe' }, el('a', { class: 'kn stark', href: `/admin/kunden/${id}/aufsteller`, target: '_blank' }, t('Aufsteller für die Theke drucken')), s.invoiceId ? el('a', { class: 'kn', href: `/admin/rechnung/${s.invoiceId}`, target: '_blank' }, t('Rechnung')) : null, el('a', { class: 'kn', href: `/admin/kunden/${id}` }, t('Fertig')))));
    letters(title, t`Willkommen, ${state.shop.name}!`);
    play('neukunde');
    for (const [x, ms] of [[0.5, 300], [0.25, 1100], [0.75, 1900]]) setTimeout(() => konfetti({ x, y: 0.5, menge: 160 }), ms);
    return { update() {} };
  },
};

const svg = (text) => { const box = el('div', { class: 'qr' }); box.innerHTML = text; return box; };
function enter(old) {
  view?.leave?.();
  document.querySelectorAll('.faellt,.haelfte').forEach((n) => n.remove());
  document.body.dataset.szene = key();
  const next = views[key()]();
  view = { key: key(), ...next };
  view.update(state, state === old ? state : { ...old, victim: state.victim, rescue: state.rescue });
  if (!still) root.firstChild.animate([{ opacity: 0, transform: 'translateY(26px)' }, { opacity: 1, transform: 'none' }], { duration: 620, easing: EASE });
}

// ---------------------------------------------------------------- Kamera
const me = () => ({ id: 'ich', lat: state.shop.lat, lon: state.shop.lon, color: state.shop.color, icon: state.shop.icon, label: key() === 'netz' ? state.shop.name : '', big: true });
let mapped = '';
function camera(st, old, fresh) {
  if (!city) return;
  const k = key(st);
  const there = Number.isFinite(st.shop.lat);
  const marks = !there ? [] : k === 'stadt' && st.step === 0 ? [] : k === 'netz' ? [me(), ...st.net.shops.map((s) => ({ ...s, label: st.net.mode === 'netz' ? s.name : '', dim: st.net.mode !== 'netz' }))] : [me()];
  const sig = marks.map((m) => m.id + m.label).join();
  if (sig !== mapped) {
    mapped = sig;
    city.setShops(marks);
    city.setRoute(k === 'netz' ? st.net.shops.slice(0, 7).flatMap((s) => [st.shop, s]).concat(st.shop) : []);
  }
  if (!fresh && old.step === st.step && old !== st) return;
  if (k === 'stadt' && st.step === 0) city.flyTo({ dist: 1500, pitch: 0.42, ms: old === st ? 0 : 3000 });
  else if (k === 'stadt' && there) city.flyTo({ lat: st.shop.lat, lon: st.shop.lon, dist: 330, pitch: 0.4, ms: 4200 }).then((ok) => ok && city.pulse({ id: 'ich', kind: 'gerettet', power: 2 }));
  else if (k === 'netz' && fresh) city.home(3200);
  else if (k === 'start' && fresh && there) {
    city.flyTo({ lat: st.shop.lat, lon: st.shop.lon, dist: 700, pitch: 0.36, ms: 3600 });
    for (let i = 0; i < 6; i++) setTimeout(() => city.pulse({ id: 'ich', kind: ['buchung', 'gerettet', 'blitz'][i % 3], power: 2 }), 500 + i * 900);
  } else if (fresh && there) city.flyTo({ lat: st.shop.lat, lon: st.shop.lon, dist: 620, pitch: 0.5, ms: 2600 });
}
const canvas = document.getElementById('stadt');
const noCity = () => document.body.classList.add('ohne-stadt');
mountCity(canvas, { url: `/admin/show/${id}/stadt`, start: { dist: 1500, pitch: 0.42 }, fit: innerWidth > 900 ? { left: 0.36, right: 0.95, top: 0.16, bottom: 0.72 } : { left: 0.08, right: 0.92, top: 0.12, bottom: 0.5 }, onLost: noCity }).then((c) => {
  city = c;
  if (!c) return noCity();
  camera(state, state, true);
  if (key() === 'stadt' && state.step === 0) (view = null, enter(state));
}).catch(noCity);

// ---------------------------------------------------------------- Bedienung
const points = document.getElementById('punkte');
function dots() {
  const last = state.signed ? state.scenes.length : state.scenes.length - 1;
  points.replaceChildren(...state.scenes.map((s, i) => el('li', {}, el('button', { type: 'button', title: s.title, 'aria-label': s.title, disabled: i >= last, 'aria-current': i === state.scene ? 'step' : null, style: { '--anteil': i < state.scene ? 1 : i === state.scene ? (state.step + 1) / s.steps : 0 }, on: { click: () => send('schritt', { szene: i }) } }))));
}
let toastTimer = 0;
function toast(text) {
  document.querySelector('.bu-hinweis')?.remove();
  clearTimeout(toastTimer);
  const n = el('p', { class: 'bu-hinweis', role: 'status' }, text);
  document.body.append(n);
  toastTimer = setTimeout(() => n.remove(), 4200);
}
let notes = null;
const actions = {
  weiter: () => go('weiter'),
  zurueck: () => go('zurueck'),
  ton: () => { loud = !loud; document.querySelector('[data-tu=ton]').setAttribute('aria-pressed', String(loud)); if (loud) play('buchung'); },
  vollbild: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch?.(() => {}),
  stichworte: () => { notes = window.open(boot.remote, 'stichworte', 'width=460,height=820'); if (!notes) toast(t('Der Browser hat das Fenster blockiert. Bitte Pop-ups für diese Seite erlauben.')); },
};
document.querySelectorAll('[data-tu]').forEach((b) => b.addEventListener('click', () => actions[b.dataset.tu]()));
let lastKey = 0;
function keys(e) {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const typing = e.target.closest?.('input:not([type=range]):not([type=checkbox]),textarea');
  if (typing && !['PageDown', 'PageUp'].includes(e.key)) return;
  const onButton = e.target.closest?.('button,a,summary,input');
  const k = e.key;
  const run = ['ArrowRight', 'PageDown'].includes(k) || (k === ' ' && !onButton) ? actions.weiter : ['ArrowLeft', 'PageUp'].includes(k) ? actions.zurueck : /^[fF]$/.test(k) ? actions.vollbild : /^[nN]$/.test(k) ? actions.stichworte : /^[tT]$/.test(k) ? actions.ton
    : /^[1-7]$/.test(k) ? () => send('schritt', { szene: Number(k) - 1 }) : k === 'Escape' && !document.fullscreenElement ? () => { location.href = `/admin/show/${id}/bereit`; } : null;
  if (!run || (e.target.type === 'range' && k.startsWith('Arrow'))) return;
  e.preventDefault();
  if (e.repeat || performance.now() - lastKey < 180) return; // ein Presenter schickt manchmal doppelt
  lastKey = performance.now();
  run();
}
addEventListener('keydown', keys);
let quiet = 0;
const awake = () => { document.body.classList.remove('ruhe'); clearTimeout(quiet); quiet = setTimeout(() => document.body.classList.add('ruhe'), 3500); };
for (const type of ['pointermove', 'pointerdown', 'keydown']) addEventListener(type, awake, { passive: true });
awake();
// Bildschirm waehrend der Vorfuehrung wach halten
const stayAwake = () => navigator.wakeLock?.request('screen').catch(() => {});
stayAwake();
document.addEventListener('visibilitychange', () => { if (!document.hidden) (stayAwake(), refresh()); });

enter(state);
dots();
