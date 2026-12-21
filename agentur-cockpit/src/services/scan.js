// Liest Leistungen mit Preisen, Oeffnungszeiten und Kontaktdaten aus erkanntem Text: Foto der Preisliste,
// Schild an der Tuer, Visitenkarte oder kopierter Text einer Website. Rechnet nur, ohne KI und ohne Internet.
import { WEEKDAY_ORDER } from '../lib/dates.js';
import { SERVICE_TEMPLATES } from './clients.js';
import { normalizeHoursText } from './slots.js';

// ---------------------------------------------------------------- Zeilen
/** Textstuecke mit Lage (x, y, w, h zwischen 0 und 1, Ursprung oben links) zu Zeilen zusammenfassen */
export function toRows(pieces) {
  const items = pieces.filter((p) => p && String(p.text || '').trim()).map((p) => ({ ...p, from: p, text: String(p.text).trim(), mid: p.y + p.h / 2 })).sort((a, b) => a.mid - b.mid);
  const rows = [];
  for (const item of items) {
    // Leicht schiefe Fotos: Es zaehlt der Abstand zum letzten Stueck der Zeile, nicht zum ersten
    const row = rows.findLast((r) => Math.abs(r.at(-1).mid - item.mid) < Math.min(r.at(-1).h, item.h) * 0.6 && !r.some((q) => q.x < item.x + item.w * 0.6 && item.x < q.x + q.w * 0.6));
    if (row) row.push(item);
    else rows.push([item]);
  }
  return rows.map((r) => {
    const parts = r.sort((a, b) => a.x - b.x);
    for (const p of parts) p.from.row = rows.indexOf(r); // damit das Foto die passende Zeile hervorheben kann
    return { cells: parts.map((p) => p.text), height: Math.max(...parts.map((p) => p.h)) };
  });
}

/** Kopierter Text: Spalten sind durch Tabulator, mehrere Leerzeichen oder Punkte getrennt */
const textRows = (text) => String(text || '').split(/\r?\n/).map((l) => l.replace(/[.·…_]{3,}/g, '\t').trim()).filter(Boolean).map((l) => ({ cells: l.split(/\t+| {3,}/).map((c) => c.trim()).filter(Boolean), height: 0 }));

// ---------------------------------------------------------------- Preise und Dauer
const PRICE = /(?<!\p{L})(ab\s+|von\s+)?(€|EUR|Euro)?\s*(?<![\d.,:/+])(\d{1,4})(?:[.,](\d{2})(?![\d.])|\s?[.,]\s?(?:-+|–|—|_)|(?=\D|$))\s*(€|EUR\b|Euro\b)?/giu;
const UNIT = /^\s*(?:min|minuten|std|stunden?|h\b|jahre?n?\b|j\.|x\b|×|%|cm|mm|ml|g\b|kg|uhr|:|\/|\.\s*\d|er\b|-?\s*tage|personen|sitzungen|termine)/i;

function pricesIn(text, { alone = false } = {}) {
  const out = [];
  for (const m of text.matchAll(PRICE)) {
    const after = text.slice(m.index + m[0].length);
    const marked = Boolean(m[2] || m[5] || m[4] !== undefined || /[.,]\s?(?:-|–|—|_)/.test(m[0]));
    if (UNIT.test(after) && !m[2] && !m[5]) continue;
    // Nackte Zahl: nur am Ende einer Zelle, und nicht die Hausnummer oder das Alter
    if (!marked && !(alone || (/\s\d+$/.test(text.slice(0, m.index + m[0].trimEnd().length)) && !after.trim() && Number(m[3]) >= 5))) continue;
    const cents = Number(m[3]) * 100 + Number(m[4] || 0);
    if (cents < 100 || cents > 500_000 || (!marked && cents >= 100_000)) continue; // nackte 2026 ist ein Jahr
    out.push({ start: m.index, end: m.index + m[0].length, cents, from: Boolean(m[1]), marked });
  }
  return out;
}

const DURATION = /\(?\s*(?:ca\.?\s*|dauer:?\s*)?(?:(\d{1,2})(?:[.,](\d))?\s*(?:std\.?|stunden?|h)(?![\p{L}])(?:\s*(?:und\s*)?(\d{1,2})\s*(?:min\.?|minuten))?|(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?\s*(?:min\b\.?|minuten|'|′))\s*\)?/iu;
export function minutesIn(text) {
  const m = String(text).match(DURATION);
  if (!m) return null;
  const minutes = m[1] ? Number(m[1]) * 60 + (m[2] ? Number(m[2]) * 6 : 0) + Number(m[3] || 0) : Number(m[5] || m[4]);
  return minutes >= 5 && minutes <= 600 ? { minutes, text: m[0] } : null;
}

// Uebliche Dauer, wenn auf der Liste keine steht: das erste passende Wort gewinnt
const USUAL = [
  [/lifting|laminier|verlänger.*wimper|wimper.*verlänger/, 60], [/wimper|braue/, 20],
  [/kinder|buben|mädchen|jungen|burschen/, 20], [/maschin|kontur|nacken|pony|stirnfrans/, 15], [/bart|rasur/, 20], [/dauerwelle|glättung|balayage|strähn|highlight|foil|folien/, 120],
  [/färb|farbe|tönung|tönen|colora|ansatz|blond/, 90], [/hochsteck|braut|abend/, 60], [/herren.*(schnitt|schneid)|(schnitt|schneid).*herren/, 30], [/(waschen|föhn).*(schnitt|schneid)|(schnitt|schneid).*föhn/, 60], [/schnitt|schneid/, 45], [/föhn|waschen|styling|legen/, 30],
  [/neumodell|verlänger/, 90], [/auffüll|refill/, 60], [/maniküre/, 45], [/pediküre|fußpflege/, 50], [/gesicht|peeling|facial/, 60], [/wax|enthaar|haarentf/, 30],
  [/hot.?stone/, 75], [/massage/, 50], [/reifen|räder/, 45], [/ölwechsel/, 45], [/klima/, 60], [/57a|pickerl|begutacht/, 60], [/inspektion|service/, 120], [/probe(fahrt|training)/, 45], [/fahrstunde/, 50], [/berat|erstgespräch/, 30], [/krallen/, 15],
];
export function usualMinutes(name, category) {
  const n = name.toLowerCase();
  const hit = USUAL.find(([re]) => re.test(n));
  if (hit) return hit[1];
  const list = (SERVICE_TEMPLATES[category] || []).map((s) => s[1]).sort((a, b) => a - b);
  return list.length ? list[Math.floor(list.length / 2)] : 30;
}

const STREET = /(?<!\p{L})(\p{Lu}[\p{L}.'-]*(?: \p{Lu}[\p{L}.'-]*){0,2} ?(?:[Ss]traße|[Ss]trasse|[Ss]tr\.|[Gg]asse|[Pp]latz|[Ww]eg|[Aa]llee|[Rr]ing|[Zz]eile|[Pp]romenade|[Kk]ai|[Mm]arkt|[Hh]of|[Ff]eld|[Dd]amm|[Uu]fer) *\d+ ?[a-z]?(?: ?[/-] ?\d+[a-z]?)*)(?!\p{L})/u;
/** Adresse, Telefonnummer, Website: Zahlen in solchen Zeilen sind keine Preise */
const isAddress = (s) => STREET.test(s) || /^\s*(tel|telefon|fax|mobil|handy|whatsapp|e-?mail|web|uid|iban)\b/i.test(s) || /@|www\./i.test(s) || /^\s*(?:A-|D-)?\d{4,5} +\p{Lu}\p{L}+/u.test(s);

// ---------------------------------------------------------------- Leistungen
const GROUP = /^(damen|frauen|sie|herren|männer|er|kinder|mädchen|buben|burschen|jugendliche|teenager|senioren|studenten)$/i;
const SMALL = new Set(['und', 'mit', 'ohne', 'für', 'inkl.', 'inkl', 'oder', 'bis', 'ab', 'pro', 'von', 'am', 'im', 'der', 'die', 'das', 'auf', 'zum', 'zur']);
const shouting = (s) => /\p{Lu}{4}/u.test(s) && s === s.toUpperCase();
const calm = (s) => (shouting(s) ? s.toLowerCase().split(/(\s+|[-/,&+])/).map((w, i) => (i && SMALL.has(w) ? w : w.replace(/^\p{L}/u, (c) => c.toUpperCase()))).join('') : s);

function cleanName(raw) {
  return calm(String(raw).replace(/[.·…_]{2,}/g, ' ').replace(/^[\s•●▪◦*·–—-]+/, '').replace(/\s+/g, ' ').replace(/[\s:;,.–—-]+$/, '').replace(/\s*\(\s*\)$/, '').replace(/\s+(ab|von|€|EUR)$/i, '').trim()).slice(0, 80);
}
const wordy = (s) => /\p{L}{3}/u.test(s);
const isHours = (s) => /\b(mo|di|mi|do|fr|sa|so|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)\b/i.test(s) && (/\d{1,2}([:.]\d{2})?\s*(uhr)?\s*(-|–|bis)\s*\d{1,2}|\d{1,2}[:.]\d{2} \d{1,2}[:.]\d{2}/i.test(s) || /geschlossen|ruhetag/i.test(s));

/** Zeilen -> [{ name, minutes, cents, from, guessed }] */
export function parseServices(rows, category = '') {
  const found = [];
  const usual = rows.map((r) => r.height).filter(Boolean).sort((a, b) => a - b);
  const median = usual[Math.floor(usual.length / 2)] || 0;
  let group = '';
  let held = null; // Name ohne Preis, der Preis kommt vielleicht in der naechsten Zeile
  let line = 0;
  const add = (name, price, minutes) => {
    const own = minutesIn(name);
    const clean = cleanName(own ? name.replace(own.text, ' ') : name);
    if (!wordy(clean)) return;
    const long = own?.minutes || minutes;
    found.push({ name: clean, group, minutes: long || usualMinutes(`${clean} ${group}`, category), cents: price?.cents ?? null, from: Boolean(price?.from), guessed: !long, timed: Boolean(own), row: line });
  };
  for (const row of rows) {
    line = rows.indexOf(row);
    const full = row.cells.join('   ');
    if (isHours(full) || isAddress(full) || /^\s*(stand|gültig|alle preise|preise (in|inkl))\b/i.test(full)) { held = null; continue; }
    // Zeile in Namen und Preise zerlegen
    const parts = [];
    for (const cell of row.cells) {
      let at = 0;
      for (const p of pricesIn(cell, { alone: row.cells.length > 1 && /^\D{0,3}\d{1,4}\D{0,3}$/.test(cell) && parts.length > 0 })) {
        if (cell.slice(at, p.start).trim()) parts.push({ text: cell.slice(at, p.start).trim() });
        parts.push({ price: p });
        at = p.end;
      }
      const rest = cell.slice(at).trim();
      if (rest && (/\p{L}|\d/u.test(rest))) parts.push({ text: rest });
    }
    const prices = parts.filter((p) => p.price);
    const texts = parts.filter((p) => p.text);
    if (!prices.length) {
      const text = texts.map((p) => p.text).join(' ');
      const only = minutesIn(text);
      if (only && !wordy(text.replace(only.text, ''))) { if (held) held.minutes = only.minutes; else if (found.length && found.at(-1).guessed) Object.assign(found.at(-1), { minutes: only.minutes, guessed: false }); continue; }
      if (GROUP.test(text.replace(/[^\p{L}]/gu, ''))) { group = calm(text.replace(/[^\p{L}]/gu, '')); held = null; continue; }
      if (held && (text.match(/,/g) || []).length >= 2) continue; // Beschreibung unter dem Namen
      held = wordy(text) && !/preisliste|preise|öffnungszeit|leistungen|unsere|angebot/i.test(text) ? { text, minutes: null, big: median && row.height > median * 1.25 } : null;
      continue;
    }
    if (!texts.length || (texts.length === 1 && !wordy(texts[0].text.replace(minutesIn(texts[0].text)?.text || '', '')))) {
      // Nur Preis (und vielleicht Dauer): gehoert zum Namen darueber
      if (held) add(held.text, prices[0].price, held.minutes || minutesIn(texts[0]?.text || '')?.minutes);
      held = null;
      continue;
    }
    if (parts[0].price && !parts.at(-1).price && prices.length === texts.length) {
      for (let i = 0; i + 1 < parts.length; i += 2) if (parts[i].price && parts[i + 1].text) add(parts[i + 1].text, parts[i].price);
    } else {
      let name = [];
      const more = held && !held.big && /^(\p{Ll}|&|\+|\()/u.test(texts[0].text) ? held.text : '';
      parts.forEach((p, i) => {
        if (p.text) return name.push(p.text);
        if (!name.length) return; // weiterer Preis derselben Leistung (kurz, mittel, lang): der erste gilt als „ab“
        const variants = parts[i + 1]?.price;
        add([more && !found.at(-1)?.joined ? more : '', ...name].filter(Boolean).join(' '), { ...p.price, from: p.price.from || Boolean(variants) });
        name = [];
      });
    }
    held = null;
  }
  // Gleiche Namen unterscheiden: nach Gruppe (Damen, Herren) oder nach Dauer
  const same = (s) => found.filter((o) => o.name.toLowerCase() === s.name.toLowerCase());
  const named = found.map((s) => {
    const twins = same(s);
    const known = new RegExp(`${s.group.slice(0, 5)}`, 'i').test(s.name);
    if (s.group && !known) return { ...s, name: /^[\d\p{Ll}]/u.test(s.name) ? `${s.group} ${s.name}` : `${s.name} (${s.group})` };
    return twins.length > 1 && s.timed ? { ...s, name: `${s.name} ${s.minutes} Min` } : s;
  });
  const seen = new Set();
  return named.filter((s) => { const key = `${s.name.toLowerCase()}|${s.cents}`; if (seen.has(key)) return false; seen.add(key); return true; })
    .slice(0, 40).map(({ name, minutes, cents, from, guessed, row }) => ({ name, minutes, cents, from, guessed, row }));
}

// ---------------------------------------------------------------- Oeffnungszeiten
const DAY = { mo: 'mo', montag: 'mo', montags: 'mo', di: 'di', dienstag: 'di', dienstags: 'di', mi: 'mi', mittwoch: 'mi', mittwochs: 'mi', do: 'do', donnerstag: 'do', donnerstags: 'do', fr: 'fr', freitag: 'fr', freitags: 'fr', sa: 'sa', samstag: 'sa', samstags: 'sa', so: 'so', sonntag: 'so', sonntags: 'so' };
const DAYS = 'montags?|dienstags?|mittwochs?|donnerstags?|freitags?|samstags?|sonntags?|mo|di|mi|do|fr|sa|so';
const DAY_SPAN = new RegExp(`(?<!\\p{L})(${DAYS})\\.?(?:\\s*(?:-|–|—|bis)\\s*(${DAYS})\\.?)?(?!\\p{L})`, 'giu');
// Den Strich zwischen zwei Uhrzeiten uebersieht die Texterkennung manchmal
const TIME_SPAN = /(\d{1,2})(?:[:.](\d{2}))?\s*(?:uhr|h)?\s*(?:-|–|—|bis|(?<=[:.]\d{2}\s)(?=\d{1,2}[:.]\d{2}))\s*(\d{1,2})(?:[:.](\d{2}))?\s*(?:uhr|h)?/gi;

export function parseHours(lines) {
  const out = {};
  let days = [];
  let fresh = false;
  for (const line of lines) {
    const spans = [...line.matchAll(DAY_SPAN)];
    const read = (text) => {
      const closed = /geschlossen|ruhetag|\bzu\b/i.test(text);
      const times = [...text.matchAll(TIME_SPAN)].map((m) => `${m[1]}:${m[2] || '00'}-${m[3]}:${m[4] || '00'}`);
      const value = closed && !times.length ? '' : times.length ? normalizeHoursText(times.join(', ')) : null;
      if (value === null || !days.length) return;
      for (const d of days) out[d] = !fresh && out[d] && value ? normalizeHoursText(`${out[d]}, ${value}`) || out[d] : value;
      fresh = false;
    };
    if (!spans.length) { if (days.length && TIME_SPAN.test(line)) { TIME_SPAN.lastIndex = 0; read(line); } TIME_SPAN.lastIndex = 0; continue; }
    // „Mo, Di 9-12  Mi 14-18“: Tage sammeln, bis eine Zeit kommt
    spans.forEach((m, i) => {
      const from = DAY[m[1].toLowerCase()];
      const to = m[2] ? DAY[m[2].toLowerCase()] : from;
      const a = WEEKDAY_ORDER.indexOf(from);
      const b = WEEKDAY_ORDER.indexOf(to);
      const range = a <= b ? WEEKDAY_ORDER.slice(a, b + 1) : [...WEEKDAY_ORDER.slice(a), ...WEEKDAY_ORDER.slice(0, b + 1)];
      const before = line.slice(i ? spans[i - 1].index + spans[i - 1][0].length : 0, m.index);
      days = i && !/\d|geschlossen|ruhetag/i.test(before) ? [...days, ...range] : range;
      fresh = true;
      const between = line.slice(m.index + m[0].length, spans[i + 1]?.index ?? line.length);
      const wordBefore = i === 0 ? line.slice(0, m.index) : '';
      if (/ruhetag|geschlossen/i.test(wordBefore) && !/\d/.test(between)) read(wordBefore);
      else read(between);
    });
  }
  return Object.keys(out).length >= 2 ? Object.fromEntries(WEEKDAY_ORDER.map((d) => [d, out[d] || ''])) : null;
}

// ---------------------------------------------------------------- Kontaktdaten
export function parseContact(rows) {
  const lines = rows.map((r) => r.cells.join(' '));
  const all = lines.join('\n');
  const email = all.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i)?.[0].toLowerCase() || '';
  const site = all.replace(/\S+@\S+/g, ' ').match(/(?:https?:\/\/)?(?:www\.)?[a-z0-9äöü](?:[a-z0-9äöü-]*[a-z0-9äöü])?(?:\.[a-z0-9-]+)*\.(?:at|com|de|eu|net|info|org|wien|tirol|shop|salon|studio|hair|beauty)\b(?:\/[\w/-]*)?/i)?.[0].toLowerCase() || '';
  const phones = [...all.matchAll(/(?<![\d.,])(?:\+|00)?\d[\d\s/().-]{6,18}\d(?![\d.,]*\d)/g)].map((m) => m[0].trim()).filter((p) => /^(\+|0)/.test(p) && p.replace(/\D/g, '').length >= 7 && p.replace(/\D/g, '').length <= 15);
  const place = all.match(/(?<!\d)(?:A-|D-|AT-|DE-)?(\d{4,5}) +(\p{Lu}[\p{L}.-]+(?: (?:(?:an|am|bei|im|ob|der|in|a\.|b\.) ?)*\p{Lu}[\p{L}.-]*){0,2})/u);
  const street = all.match(STREET)?.[1]?.replace(/\s+/g, ' ').trim() || '';
  // Der Name steht meist am groessten: groesste Zeile, die nichts anderes ist
  const taken = (l) => /@|www\.|\d{4,}|€|\d\s*uhr/i.test(l) || STREET.test(l) || isHours(l) || pricesIn(l).length || !wordy(l) || /^(tel|telefon|fax|mobil|e-?mail|web|öffnungszeiten|preisliste|preise|termine?|willkommen)\b/i.test(l);
  const best = rows.map((r, i) => ({ line: lines[i], height: r.height, i })).filter((r) => !taken(r.line)).sort((a, b) => b.height - a.height || a.i - b.i)[0];
  const contact = { name: best ? cleanName(best.line) : '', phone: phones[0] || '', email, website: site, street, postcode: place?.[1] || '', city: place?.[2]?.trim() || '' };
  return contact.phone || contact.email || contact.website || contact.street || contact.postcode ? contact : null;
}

/** Alles auf einmal: aus erkannten Textstuecken (Foto) oder kopiertem Text */
export function readScan({ pieces, text, category }) {
  const photo = Array.isArray(pieces) && pieces.length;
  const rows = photo ? toRows(pieces.slice(0, 600)) : textRows(String(text || '').slice(0, 20_000));
  return { services: parseServices(rows, category), hours: parseHours(rows.map((r) => r.cells.join(' '))), contact: parseContact(rows), lines: rows.length };
}
