// "Heute frei": freie Zeiten in der Stadt ansehen, direkt buchen, mehrere Erledigungen verbinden.
import { dauer, el, inhalt, konfetti, price, restZeit } from '/assets/netz.js';
import { count, t } from '/assets/worte.js';

const boot = JSON.parse(document.getElementById('daten').textContent);
const $ = (id) => document.getElementById(id);
const demo = boot.demo ? 'demo=1' : '';
const api = (path, query = '') => `/api/heute${path}?${[query, demo].filter(Boolean).join('&')}`;

let feed = { date: boot.date, day: boot.day, shops: boot.shops, full: boot.full, late: boot.late };
let art = '';
let open = new Set(); // Betriebe, bei denen alle Zeiten aufgeklappt sind
let city = null;
let contact = null; // Kontaktdaten nur im Speicher dieser Seite – fuer den zweiten Termin nicht noch einmal tippen
const loaded = Date.now();

async function call(path, body) {
  const res = await fetch(api(path), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || t('Das hat leider nicht geklappt.')), { status: res.status });
  return data;
}

// ---------------------------------------------------------------- Listen
const mine = (s) => !art || s.category === art;
const shown = () => feed.shops.filter(mine);
const full = () => (feed.full || []).filter(mine);
const where = (s) => [s.label.split(/ [/(]/)[0], s.street || s.city].filter(Boolean).join(' · ');

function pills() {
  $('tage').replaceChildren(...boot.days.map((d) => el('button', { type: 'button', 'aria-pressed': String(d.date === feed.date), on: { click: () => load(d.date, true) } }, d.label)));
  $('arten').hidden = boot.categories.length < 2;
  const chip = (key, text) => el('button', { type: 'button', 'aria-pressed': String(key === art), on: { click: () => { art = key; render(); } } }, text);
  $('arten').replaceChildren(chip('', t('Alles')), ...boot.categories.map((c) => chip(c.key, `${c.icon} ${c.label}`)));
}

function ticket({ shop, color, start, small = '', title, info, extra, stamp, tag = 'article', on }) {
  return el(tag, { class: 'tk', type: tag === 'button' ? 'button' : null, style: color ? { '--farbe': color } : null, on },
    el('div', { class: 'tk-zeit' }, small ? el('small', {}, small) : null, el('strong', {}, start)),
    el('div', { class: 'tk-was' }, el('h3', {}, title), el('p', {}, shop), info ? el('p', { class: 'tk-info' }, info) : null, extra),
    stamp ? el('span', { class: 'tk-stempel' }, stamp) : null);
}

const priceInfo = (s, percent) => (percent && s.blitzPrice !== null && s.blitzPrice < s.price ? [el('b', {}, t`${price(s.blitzPrice)} statt`), ' ', el('s', {}, price(s.price))] : [`${dauer(s.duration)} · `, el('b', {}, price(s.price))]);

function render() {
  pills();
  $('tagwort').textContent = feed.day;
  const list = shown();
  const n = list.length;
  $('zahl').textContent = !n
    ? full().length ? t('Alles vollgebucht. Aber die Warteliste ist offen.') : t('An diesem Tag ist nichts frei.')
    : [feed.late ? t('Heute ist nichts mehr frei.') : '', count(n, 'Betrieb hat Platz.', 'Betriebe haben Platz.'), t('Zeit antippen und buchen.')].filter(Boolean).join(' ');

  // Kurzfristig frei geworden
  const blitz = list.flatMap((shop) => shop.blitz.map((b) => ({ shop, b, s: b.services[0] }))).sort((a, b) => a.s.best.localeCompare(b.s.best));
  $('blitz').hidden = !blitz.length;
  const passed = Math.floor((Date.now() - (feed.at || loaded)) / 60_000);
  $('blitz').querySelector('.st-liste').replaceChildren(...blitz.map(({ shop, b, s }) => ticket({
    tag: 'button', color: shop.color, start: s.best, title: s.name, shop: `${shop.icon} ${shop.name}`, info: priceInfo(s, b.percent),
    extra: [b.extra ? el('p', { class: 'tk-info' }, b.extra) : null, el('span', { class: 'rest' }, restZeit(Math.max(0, b.left - passed)))],
    on: { click: () => book({ shop, service: s, start: s.best, gap: b }) },
  })));

  // Alle freien Zeiten
  const cards = list.filter((s) => s.services.length).map((shop) => {
    const all = open.has(shop.slug);
    const services = all ? shop.services : shop.services.slice(0, 2);
    const more = shop.services.length > 2 || shop.services.some((s) => s.slots.length > 8);
    return el('article', { class: 'laden', id: `laden-${shop.slug}`, style: { '--farbe': shop.color } },
      el('header', {}, el('span', { 'aria-hidden': 'true' }, shop.icon), el('div', {}, el('h3', {}, shop.name), el('p', {}, where(shop)))),
      services.map((s) => el('div', { class: 'leistung' },
        el('p', {}, el('span', {}, s.name), el('small', {}, `${dauer(s.duration)} · ${price(s.price)}`)),
        el('div', { class: 'zeiten' }, (all ? s.slots : s.slots.slice(0, 8)).map((start) => el('button', { type: 'button', class: 'zt', 'aria-label': t`${s.name} bei ${shop.name} um ${start} Uhr buchen`, on: { click: () => book({ shop, service: s, start }) } }, start))))),
      more ? el('button', { type: 'button', class: 'mehr', on: { click: () => { all ? open.delete(shop.slug) : open.add(shop.slug); render(); } } }, all ? t('Weniger zeigen') : t('Alle Leistungen und Zeiten')) : null);
  });
  $('frei').querySelector('.st-liste').replaceChildren(...(cards.length ? cards : [el('p', { class: 'leer' }, el('b', {}, blitz.length ? t('Sonst ist alles voll') : t('Hier ist nichts mehr frei')), t('Schauen Sie oben nach einem anderen Tag.'))]));
  waiting();
  planner();
  city?.setShops(cityShops());
}

/** Wer nichts mehr frei hat, steht hier – mit Warteliste statt Sackgasse. */
function waiting() {
  $('voll').hidden = !full().length;
  $('voll').querySelector('.st-liste').replaceChildren(...full().map((shop) => el('article', { class: 'tk', id: `laden-${shop.slug}`, style: { '--farbe': shop.color } },
    el('div', { class: 'tk-zeit' }, el('span', { class: 'tk-bild', 'aria-hidden': 'true' }, shop.icon)),
    el('div', { class: 'tk-was' }, el('h3', {}, shop.name), el('p', { class: 'tk-info' }, where(shop)),
      shop.waitlist ? el('button', { type: 'button', class: 'warten', on: { click: () => wait(shop) } }, t('Auf die Warteliste')) : null),
    el('span', { class: 'tk-stempel' }, t('Voll')))));
}

const cityShops = () => [
  ...shown().map((s) => ({ id: s.slug, lat: s.lat, lon: s.lon, color: s.color, icon: s.icon, label: s.name, big: s.blitz.length > 0 })),
  ...full().map((s) => ({ id: s.slug, lat: s.lat, lon: s.lon, color: s.color, icon: s.icon, label: s.name, dim: true })),
];

async function load(date, jump = false) {
  try {
    const res = await fetch(api('', `tag=${date}`));
    if (!res.ok) return;
    const next = await res.json();
    const before = new Set(feed.date === next.date ? feed.shops.flatMap((s) => s.blitz.map((b) => b.gapId)) : next.shops.flatMap((s) => s.blitz.map((b) => b.gapId)));
    feed = { ...next, at: Date.now(), late: feed.late && feed.date === next.date };
    render();
    // Neu frei geworden: in der Stadt aufleuchten lassen
    for (const s of next.shops) for (const b of s.blitz) if (!before.has(b.gapId)) city?.pulse({ id: s.slug, kind: 'luecke', text: t('Gerade frei!') });
    if (jump) {
      $('plaene').replaceChildren();
      const url = new URL(location.href);
      url.searchParams.set('tag', date);
      history.replaceState(null, '', url);
    }
  } catch {
    // offline – die alte Liste bleibt stehen
  }
}

// ---------------------------------------------------------------- Buchen
const sheet = $('blatt');
sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });

function openSheet(title, ...content) {
  sheet.replaceChildren(el('div', { class: 'blatt-kopf' }, el('h2', {}, title), el('button', { type: 'button', 'aria-label': t('Schließen'), on: { click: () => sheet.close() } }, '×')), ...inhalt(content));
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
}

function contactForm({ button, send }) {
  const field = (label, attrs) => {
    const input = el('input', attrs);
    input.value = contact?.[attrs.name] || '';
    return [el('label', { class: 'feld' }, label, input), input];
  };
  const [nameL, name] = field(t('Name'), { name: 'customer_name', required: true, autocomplete: 'name', maxlength: 100 });
  const [telL, tel] = field(t('Telefon'), { name: 'customer_phone', type: 'tel', required: true, autocomplete: 'tel', maxlength: 40 });
  const [mailL, mail] = field(t('E-Mail für die Bestätigung (freiwillig)'), { name: 'customer_email', type: 'email', autocomplete: 'email', maxlength: 150 });
  const website = el('input', { name: 'website', class: 'hp', tabindex: -1, autocomplete: 'off', 'aria-hidden': 'true' });
  const ok = el('input', { type: 'checkbox', required: true });
  const error = el('p', { class: 'nz-fehler', role: 'alert', hidden: true });
  const submit = el('button', { class: 'kn voll' }, button);
  return el('form', { class: 'nz-form', on: { submit: async (e) => {
    e.preventDefault();
    error.hidden = true;
    submit.disabled = true;
    submit.textContent = t('Einen Moment …');
    const data = { customer_name: name.value, customer_phone: tel.value, customer_email: mail.value };
    try {
      await send({ ...data, consent: ok.checked, website: website.value });
      contact = data;
      load(feed.date);
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
      submit.disabled = false;
      submit.textContent = button;
      if (err.status === 409) load(feed.date);
    }
  } } }, nameL, telL, mailL, website,
  el('label', { class: 'nz-haken' }, ok, el('span', {}, t('Meine Angaben dürfen für diesen Termin verarbeitet werden.'), ' ', el('a', { href: '/heute/datenschutz', target: '_blank', rel: 'noopener' }, t('Datenschutz')))),
  error, submit);
}

function book({ shop, service, start, gap = null }) {
  const old = gap && service.blitzPrice !== null && service.blitzPrice < service.price;
  openSheet(t`${feed.day} um ${start}`,
    ticket({ color: shop.color, start, title: service.name, shop: shop.name, info: priceInfo(service, old), extra: gap?.extra ? el('p', { class: 'tk-info' }, gap.extra) : null }),
    contactForm({
      button: t('Verbindlich buchen'),
      send: async (data) => {
        const d = await call('/buchen', { ...data, slug: shop.slug, service_id: service.id, date: feed.date, start, gap_id: gap?.gapId });
        booked([{ ...d.booking, shop: d.shop, color: shop.color, calendar: d.calendar }], { route: d.route, combo: d.combo, mail: data.customer_email });
        city?.pulse({ id: shop.slug, kind: 'buchung', text: t('Gebucht!') });
      },
    }));
}

/** Warteliste: Wird etwas frei, kommt eine Nachricht – wer zuerst zusagt, bekommt den Termin. */
function wait(shop) {
  const options = (list) => list.map(([value, label]) => el('option', { value }, label));
  const service = el('select', { 'aria-label': t('Leistung') }, options(shop.services.map((s) => [s.id, `${s.name} (${dauer(s.duration)})`])));
  const days = el('select', { 'aria-label': t('Zeitraum') }, options([[0, t`Nur ${feed.day}`], [7, t('Eine Woche lang')], [14, t('Zwei Wochen lang')], [30, t('Vier Wochen lang')]]));
  days.value = '7';
  const time = el('select', { 'aria-label': t('Tageszeit') }, options([['egal', t('Uhrzeit egal')], ['vormittag', t('Lieber vormittags')], ['nachmittag', t('Lieber nachmittags')], ['abend', t('Lieber abends')]]));
  openSheet(t`Warteliste bei ${shop.name}`,
    el('p', { class: 'nz-text' }, t('Sagt jemand ab, melden wir uns sofort. Wer zuerst zusagt, bekommt den Termin.')),
    el('div', { class: 'nz-form' }, service, days, time),
    contactForm({
      button: t('Eintragen'),
      send: async (data) => {
        const d = await call('/warteliste', { ...data, slug: shop.slug, service_id: Number(service.value), date: feed.date, days: Number(days.value), daytime: time.value });
        openSheet(t('Sie stehen auf der Liste!'), el('p', { class: 'nz-text' }, el('b', {}, t`${d.service} bei ${shop.name}`), ` · ${d.range}`),
          el('p', { class: 'nz-text' }, d.mail ? t('Bitte behalten Sie Ihr E-Mail-Postfach im Auge – wer zuerst zusagt, bekommt den Termin.') : t('Sobald etwas frei wird, meldet sich der Betrieb bei Ihnen.')),
          el('div', { class: 'nz-knoepfe' }, el('button', { type: 'button', class: 'kn', on: { click: () => sheet.close() } }, t('Alles klar'))));
        city?.pulse({ id: shop.slug, kind: 'warteliste' });
      },
    }));
}

function booked(list, { route = '', combo = [], mail = '' } = {}) {
  openSheet(list.length > 1 ? t('Alles gebucht!') : t('Ihr Termin steht!'),
    ...list.map((b) => ticket({ color: b.color, small: b.label.split(',')[0], start: b.start, title: b.service, shop: b.shop, info: t`bis ${b.end} Uhr`, stamp: t('Gebucht') })),
    el('p', { class: 'nz-text' }, mail ? t('Die Bestätigung ist per E-Mail unterwegs.') : t('Merken Sie sich die Zeit am besten gleich im Kalender.')),
    el('div', { class: 'nz-knoepfe' }, list.map((b) => el('a', { class: 'kn', href: b.calendar }, list.length > 1 ? t`${b.start} in den Kalender` : t('In den Kalender'))), route ? el('a', { class: 'kn leise', href: route, target: '_blank', rel: 'noopener' }, t('Route')) : null),
    combo.length ? el('h3', { class: 'nz-weiter' }, combo[0].kind === 'waehrend' ? t('Währenddessen Zeit? Gleich nebenan ist frei:') : t('Direkt danach frei, ganz in der Nähe:')) : null,
    ...combo.map((c) => el('button', { type: 'button', class: 'tipp', on: { click: () => follow(c) } }, el('span', { 'aria-hidden': 'true' }, c.icon), el('span', {}, el('strong', {}, c.service), el('small', {}, `${c.shop} · ${t`${c.walk} Min. zu Fuß`} · ${price(c.price)}`)), el('b', {}, c.start))),
    el('p', { class: 'nz-klein' }, t('Kommt etwas dazwischen?'), ' ', list.map((b, i) => [i ? ' · ' : '', el('a', { href: b.cancelUrl, target: '_blank', rel: 'noopener' }, list.length > 1 ? t`${b.start} absagen` : t('Termin absagen'))])));
  konfetti();
}

/** Vorschlag aus der Naehe oder Link aus einer anderen Buchung oeffnen. */
function follow({ slug, serviceId, service, start }) {
  const shop = feed.shops.find((s) => s.slug === slug);
  const found = shop?.services.find((s) => s.id === Number(serviceId ?? service));
  if (!found) return void openSheet(t('Schon vergeben'), el('p', { class: 'nz-text' }, t('Diese Zeit wurde gerade vergeben. In der Liste finden Sie weitere freie Termine.')));
  if (found.slots.includes(start)) return book({ shop, service: found, start });
  sheet.close();
  document.getElementById(`laden-${slug}`)?.scrollIntoView({ block: 'center' });
}

// ---------------------------------------------------------------- Kombi-Planer
let picks = ['', ''];
function planner() {
  const shops = feed.shops.filter((s) => s.services.length);
  const usable = shops.length > 1;
  $('kombi').hidden = !usable;
  if (!usable) return;
  const known = new Set(shops.flatMap((s) => s.services.map((x) => `${s.slug}|${x.id}`)));
  picks = picks.map((p) => (known.has(p) ? p : ''));
  const row = (value, i) => {
    const select = el('select', { 'aria-label': t`Termin ${i + 1}`, required: true, on: { change: (e) => { picks[i] = e.target.value; $('plaene').replaceChildren(); } } },
      el('option', { value: '' }, i ? t('und dazu …') : t('Was steht an?')),
      shops.map((s) => el('optgroup', { label: `${s.icon} ${s.name}` }, s.services.map((x) => el('option', { value: `${s.slug}|${x.id}`, selected: value === `${s.slug}|${x.id}` }, `${x.name} (${dauer(x.duration)})`)))));
    return el('div', { class: `wahl ${picks.length < 3 ? 'fest' : ''}` }, select, picks.length > 2 ? el('button', { type: 'button', 'aria-label': t('Entfernen'), on: { click: () => { picks.splice(i, 1); planner(); } } }, '×') : null);
  };
  $('planer').replaceChildren(...picks.map(row), picks.length < 4 ? el('button', { type: 'button', class: 'mehr', on: { click: () => { picks.push(''); planner(); } } }, `+ ${t('Noch etwas erledigen')}`) : '', el('button', { class: 'kn' }, t('Zeiten finden')));
}

$('planer').addEventListener('submit', async (e) => {
  e.preventDefault();
  const out = $('plaene');
  const button = e.target.querySelector('.kn');
  button.disabled = true;
  try {
    const { plans } = await call('/plan', { date: feed.date, picks: picks.map((p) => ({ slug: p.split('|')[0], service_id: Number(p.split('|')[1]) })) });
    out.replaceChildren(...(plans.length ? plans.map(planCard) : [el('p', { class: 'leer' }, el('b', {}, t('An diesem Tag passen die Termine nicht zusammen')), t('Probieren Sie einen anderen Tag.'))]));
    out.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  } catch (err) {
    out.replaceChildren(el('p', { class: 'nz-fehler' }, err.message));
  } finally {
    button.disabled = false;
  }
});

function planCard(p) {
  return el('article', { class: 'plan' }, el('h3', {}, `${p.start} – ${p.end}`),
    el('p', {}, `${dauer(p.minutes)}${p.total !== null ? ` · ${price(p.total)}` : ''}`, p.saved > 0 ? [' · ', el('b', {}, t`${dauer(p.saved)} gespart`)] : null),
    el('ol', {}, p.steps.map((s) => el('li', { 'data-icon': s.icon }, el('strong', {}, `${s.start} ${s.service}`), el('small', {}, `${s.shop} · ${s.dropOff ? t`abgeben, fertig um ${s.end}` : t`bis ${s.end} Uhr`}`), s.walk ? el('small', {}, t`${s.walk} Min. zu Fuß`) : null))),
    el('button', { type: 'button', class: 'kn', on: { click: () => bookPlan(p) } }, t('Alles auf einmal buchen')));
}

function bookPlan(p) {
  const color = (slug) => feed.shops.find((s) => s.slug === slug)?.color;
  openSheet(t`${p.steps.length} Termine, ein Klick`,
    ...p.steps.map((s) => ticket({ color: color(s.slug), start: s.start, title: s.service, shop: s.shop, info: `${t`bis ${s.end} Uhr`} · ${price(s.price)}` })),
    contactForm({
      button: t('Alles verbindlich buchen'),
      send: async (data) => {
        const d = await call('/kombi', { ...data, date: feed.date, items: p.steps.map((s) => ({ slug: s.slug, service_id: s.service_id, start: s.start })) });
        booked(d.bookings.map((b, i) => ({ ...b, color: color(p.steps[i].slug) })), { mail: data.customer_email });
        $('plaene').replaceChildren();
        p.steps.forEach((s, i) => setTimeout(() => city?.pulse({ id: s.slug, kind: 'buchung', text: t('Gebucht!') }), i * 700));
      },
    }));
}

// ---------------------------------------------------------------- Start
render();
if (boot.open) follow(boot.open);

const clock = $('uhr');
const [h, m] = boot.now.split(':').map(Number);
setInterval(() => {
  const min = (h * 60 + m + Math.floor((Date.now() - loaded) / 60_000)) % 1440;
  clock.textContent = `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}, 5000);
const refresh = () => { if (!document.hidden && !sheet.open) load(feed.date); };
setInterval(refresh, 30_000);
document.addEventListener('visibilitychange', refresh);

// Stadt zuletzt laden: Die Liste ist sofort benutzbar, auch wenn das Geraet kein 3D kann
const head = document.querySelector('.st-kopf');
const lost = () => head.classList.add('ohne');
let back = 0;
import('/assets/city.js').then(async ({ mountCity }) => {
  const narrow = innerWidth < 760;
  city = await mountCity($('stadt'), {
    url: api('/stadt'),
    shops: cityShops(),
    start: { dist: narrow ? 900 : 1050, pitch: narrow ? 0.72 : 0.58 },
    fit: narrow ? { left: 0.1, right: 0.9, top: 0.17, bottom: 0.62 } : { left: 0.08, right: 0.92, top: 0.14, bottom: 0.62 },
    onPick: (s) => {
      if (!s) return;
      city.flyTo({ lat: s.lat, lon: s.lon, dist: 360, pitch: 0.5, ms: 2200 });
      clearTimeout(back);
      back = setTimeout(() => city.home(), 9000);
      const card = document.getElementById(`laden-${s.id}`);
      if (!card) return void $('blitz').scrollIntoView({ behavior: 'smooth' });
      setTimeout(() => {
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        card.classList.add('an');
        setTimeout(() => card.classList.remove('an'), 2600);
      }, 1500);
    },
    onLost: lost,
  });
  if (!city) lost();
}).catch(lost);
