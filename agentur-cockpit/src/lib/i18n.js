// Sprachen. Deutsch steht im Quelltext, jede andere Sprache in src/i18n/<code>.js: { 'deutscher Text': 'Uebersetzung' }.
//  - html`...` uebersetzt die festen Teile einer Vorlage satzweise (samt <strong>, <a> ... als Platzhalter)
//  - t`...` uebersetzt einzelne Texte mit eingesetzten Werten
//  - eingesetzte Werte werden nur bei exakter Uebereinstimmung uebersetzt – Namen und Eingaben bleiben, wie sie sind
// Fehlt ein Text, erscheint er auf Deutsch. test/i18n.test.js prueft, dass nichts fehlt.
import { AsyncLocalStorage } from 'node:async_hooks';
import { WORDS } from '../i18n/index.js';

/** Alle Sprachen mit ihrem eigenen Namen. `ui`: auch fuer Cockpit und Kunden-App; sonst nur fuer Buchungsseiten. */
export const LANGS = {
  de: { name: 'Deutsch', locale: 'de-AT', ui: true },
  en: { name: 'English', locale: 'en-GB', ui: true },
  tr: { name: 'Türkçe', locale: 'tr-TR', ui: true },
  bs: { name: 'Bosanski, Hrvatski, Srpski', short: 'BKS', locale: 'bs-BA', ui: true },
  ro: { name: 'Română', locale: 'ro-RO' },
  hu: { name: 'Magyar', locale: 'hu-HU' },
  uk: { name: 'Українська', locale: 'uk-UA' },
  ar: { name: 'العربية', locale: 'ar-u-nu-latn', rtl: true },
};
export const isLang = (code) => Object.hasOwn(LANGS, String(code));

const store = new AsyncLocalStorage();
/** Sprache der laufenden Anfrage (ohne Anfrage: Deutsch). */
export const lang = () => store.getStore()?.lang || 'de';
export const locale = () => LANGS[lang()].locale;
export const withLang = (code, fn) => store.run({ lang: isLang(code) ? code : 'de' }, fn);
/** Rechnungen, Angebote und Rechtstexte bleiben immer deutsch. */
export const inGerman = (fn) => withLang('de', fn);

// ---------------------------------------------------------------------------
// Nachschlagen
// ---------------------------------------------------------------------------
const LETTERS = /\p{L}{2}/u;
const clean = (s) => s.replace(/\s+/g, ' ').trim();
/** Leerraum am Rand gehoert nicht zum Schluessel, bleibt aber stehen */
const around = (source, text) => /^\s*/.exec(source)[0] + text + /\s*$/.exec(source)[0];

/** Fehlende Texte sammeln (Test und scripts/i18n.mjs). */
export const missing = new Map();
let collecting = false;
export const collectMissing = (on = true) => {
  collecting = on;
  if (on) missing.clear();
};
function miss(key, kind) {
  if (collecting && LETTERS.test(key.replace(/<[^>]*>|\{\d+\}/g, ''))) missing.set(key, kind);
  return null;
}

const lookup = (key, code, kind) => WORDS[code]?.[key] ?? miss(key, kind);
/** Mehrzahlformen stehen mit ¦ getrennt in dieser Reihenfolge, z. B. bs: '{0} kupac¦{0} kupca¦{0} kupaca'. */
const PLURALS = { bs: ['one', 'few', 'other'], ro: ['one', 'few', 'other'], uk: ['one', 'few', 'many'], ar: ['one', 'two', 'few', 'many', 'other'], en: ['one', 'other'], tr: ['one', 'other'], hu: ['one', 'other'] };
function fill(text, values, code) {
  let out = text;
  if (text.includes('¦')) {
    const forms = text.split('¦');
    const n = Number(values.find((v) => /^\d+$/.test(String(v))));
    out = forms[PLURALS[code]?.indexOf(new Intl.PluralRules(LANGS[code].locale).select(n))] ?? forms.at(-1);
  }
  return out.replace(/\{(\d+)\}/g, (_, i) => values[i] ?? '');
}

// Texte mit eingesetzten Werten, die schon fertig gespeichert sind (Protokoll, Rueckmeldungen): ueber Muster erkennen.
// Nur Muster mit genug festem Text, damit nie ein Name getroffen wird.
const patterns = new Map();
function patternsFor(code) {
  if (patterns.has(code)) return patterns.get(code);
  const byWord = new Map();
  for (const [key, text] of Object.entries(WORDS[code] || {})) {
    if (!key.includes('{0}') || key.includes('<')) continue;
    const fixed = key.replace(/\{\d+\}/g, ' ');
    const words = fixed.match(/[\p{L}]{3,}/gu) || [];
    if (words.length < 2 || words.join('').length < 7) continue;
    const order = [];
    const source = key.split(/\{(\d+)\}/).map((part, i) => (i % 2 ? (order.push(Number(part)), '(.+?)') : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('');
    const word = words.reduce((a, b) => (b.length > a.length ? b : a));
    if (!byWord.has(word)) byWord.set(word, []);
    byWord.get(word).push({ re: new RegExp(`^${source}$`, 's'), order, text, size: fixed.length });
  }
  patterns.set(code, byWord);
  return byWord;
}

/** Einzelnen Text uebersetzen: exakt (auch hinter einem Symbol, "📅 Neue Buchung"), sonst ueber Muster, sonst bleibt er deutsch. */
export function tr(text, code = lang()) {
  if (code === 'de' || typeof text !== 'string' || !LETTERS.test(text)) return text;
  const key = clean(text);
  const words = WORDS[code];
  if (!words) return text;
  const hit = words[key];
  if (hit !== undefined) return around(text, hit);
  const [, symbol, rest] = /^([^\p{L}\p{N}]+)(.+)$/su.exec(key) || [];
  if (words[rest] !== undefined) return around(text, symbol + words[rest]);
  // Passen mehrere Muster, gilt das mit dem meisten festen Text
  const byWord = patternsFor(code);
  let best = null;
  for (const word of new Set(key.match(/[\p{L}]{3,}/gu) || [])) {
    for (const p of byWord.get(word) || []) if ((!best || p.size > best.p.size) && p.re.test(key)) best = { p, m: p.re.exec(key) };
  }
  if (best) {
    const values = [];
    best.p.order.forEach((n, i) => (values[n] = words[best.m[i + 1]] ?? best.m[i + 1]));
    return around(text, fill(best.p.text, values, code));
  }
  miss(key, 'wert');
  return text;
}

/** t('Text') oder t`Text mit ${wert}` – der Satz wird als Ganzes uebersetzt, die Werte nicht. */
export function t(strings, ...values) {
  if (!Array.isArray(strings)) return tr(strings);
  const plain = strings[0] + values.map((v, i) => `${v ?? ''}${strings[i + 1]}`).join('');
  const code = lang();
  if (code === 'de') return plain;
  const key = clean(strings[0] + values.map((_, i) => `{${i}}${strings[i + 1]}`).join(''));
  const hit = lookup(key, code, 't');
  return hit === null ? plain : around(strings.join('…'), fill(hit, values.map((v) => (typeof v === 'string' ? (WORDS[code]?.[v] ?? v) : v)), code));
}

/** Tabelle mit Beschriftungen: unveraendert, aber scripts/i18n.mjs nimmt alle Texte darin auf. Uebersetzt wird beim Anzeigen. */
export const labels = (table) => table;
/** Bleibt mit Absicht deutsch (Vorlagen fuer Briefe, Beitraege, Leistungskatalog). */
export const german = (table) => table;

/** Ein- und Mehrzahl: n(3, 'Termin', 'Termine') -> "3 Termine". */
export const count = (n, one, many) => (n === 1 ? t([`${'1'} ${one}`]) : t(['', ` ${many}`], n));

// ---------------------------------------------------------------------------
// Vorlagen
// ---------------------------------------------------------------------------
const INLINE = new Set(['a', 'b', 'strong', 'em', 'i', 'u', 'small', 'span', 'mark', 'time', 'sup', 'sub', 's', 'abbr', 'q', 'kbd']);
const TOKEN = /<!--[\s\S]*?-->|<(script|style|textarea|pre|svg|code)\b(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/\1>|<\/?[a-zA-Z!](?:[^>"']|"[^"]*"|'[^']*')*>|\u0001\d+\u0002|[^<\u0001]+|</g;
const MARK = /\u0001(\d+)\u0002/g;
const TEXT_ATTR = /(\s(?:placeholder|title|aria-label|alt|data-busy|data-frage|label)=")([^"]*)(")/g;
const CONFIRM = /(confirm\((?:'|&#39;))((?:[^'\\&]|\\.|&(?!#39;))*)((?:'|&#39;)\))/g;

/** Feste Teile einer Vorlage in Stuecke zerlegen; ein Stueck ist alles zwischen zwei Block-Elementen. */
export function tokenize(source) {
  const out = [];
  for (const [raw, opaque] of source.matchAll(TOKEN)) {
    if (raw[0] === '\u0001') out.push({ k: 'wert', raw });
    else if (raw[0] !== '<' || raw === '<') out.push({ k: 'text', raw });
    else if (raw.startsWith('<!--')) out.push({ k: 'atom', raw, block: true });
    else if (opaque) out.push({ k: 'atom', raw, block: !['code', 'svg'].includes(opaque) });
    else {
      const [, end, name] = /^<(\/?)([a-zA-Z!][\w-]*)/.exec(raw);
      const tag = name.toLowerCase();
      if (tag === 'br') out.push({ k: 'atom', raw });
      else if (!INLINE.has(tag)) out.push({ k: 'atom', raw, block: true });
      else out.push({ k: end ? 'zu' : 'auf', tag, raw });
    }
  }
  return out;
}

const hasText = (tk) => tk.k === 'text' && LETTERS.test(tk.raw);
const isSpace = (tk) => tk.k === 'text' && !tk.raw.trim();

/** Schluessel eines Stuecks: "Heute <0>{0}</0> Termine" – dazu die Tags und Werte, die dahinter stehen. */
function describe(tokens) {
  const tags = [];
  const values = [];
  const open = [];
  let key = '';
  for (const tk of tokens) {
    if (tk.k === 'text') key += tk.raw.replace(/\s+/g, ' ');
    else if (tk.k === 'wert') key += `{${values.push(tk.raw) - 1}}`;
    else if (tk.k === 'auf') {
      const n = tags.push([tk.raw, '']) - 1;
      open.push(n);
      key += `<${n}>`;
    } else if (tk.k === 'zu') {
      const n = open.pop();
      tags[n][1] = tk.raw;
      key += `</${n}>`;
    } else key += `<${tags.push([tk.raw, '']) - 1}/>`;
  }
  return { key: key.trim(), tags, values };
}

function balanced(tokens) {
  const open = [];
  for (const tk of tokens) {
    if (tk.k === 'auf') open.push(tk.tag);
    else if (tk.k === 'zu' && open.pop() !== tk.tag) return false;
  }
  return !open.length;
}

/** Alle uebersetzbaren Stuecke eines Textlaufs; `put(tokens, uebersetzbar)` bekommt sie der Reihe nach. */
function segment(tokens, put) {
  if (!tokens.some(hasText)) return put(tokens, false);
  if (!balanced(tokens)) {
    // Halbe Tags (Bedingung mitten in der Vorlage): Tags als Grenzen behandeln
    let part = [];
    const flush = () => (part.length && segment(part, put), (part = []));
    for (const tk of tokens) {
      if (tk.k === 'auf' || tk.k === 'zu') {
        flush();
        put([tk], false);
      } else part.push(tk);
    }
    return flush();
  }
  // Leerraum am Rand gehoert nicht zum Satz
  let a = 0;
  let b = tokens.length;
  while (a < b && isSpace(tokens[a])) a++;
  while (b > a && isSpace(tokens[b - 1])) b--;
  if (a || b < tokens.length) {
    put(tokens.slice(0, a), false);
    segment(tokens.slice(a, b), put);
    return put(tokens.slice(b), false);
  }
  // Text nur innerhalb von Tags? Dann jedes Element fuer sich.
  let depth = 0;
  const loose = tokens.some((tk) => {
    if (tk.k === 'auf') depth++;
    else if (tk.k === 'zu') depth--;
    return depth === 0 && hasText(tk);
  });
  if (loose) return put(tokens, true);
  let start = -1;
  tokens.forEach((tk, i) => {
    if (tk.k === 'auf' && depth++ === 0) start = i;
    else if (tk.k === 'zu' && --depth === 0) {
      put([tokens[start]], false);
      segment(tokens.slice(start + 1, i), put);
      put([tk], false);
    } else if (depth === 0) put([tk], false);
  });
}

function eachSegment(source, put) {
  let run = [];
  const flush = () => (run.length && segment(run, put), (run = []));
  for (const tk of tokenize(source)) {
    if (tk.block) {
      flush();
      put([tk], false);
    } else run.push(tk);
  }
  flush();
}

/** Text in Attributen und Rueckfragen: { placeholder: "..." }, confirm('...') */
function attributes(raw, translate) {
  if (!raw.includes('=')) return raw;
  const one = (text) => {
    const values = [];
    const key = clean(text.replace(MARK, (m) => `{${values.push(m) - 1}}`));
    if (!LETTERS.test(key.replace(/\{\d+\}/g, ''))) return null;
    const hit = translate(key);
    return hit === null ? null : hit.replace(/\{(\d+)\}/g, (_, i) => values[i] ?? '');
  };
  return raw
    .replace(TEXT_ATTR, (all, a, text, z) => a + (one(text)?.replace(/"/g, '&quot;') ?? text) + z)
    .replace(CONFIRM, (all, a, text, z) => a + (one(text.replace(/\\'/g, "'"))?.replace(/'/g, "\\'").replace(/"/g, '&quot;') ?? text) + z);
}

const join = (strings) => strings.reduce((s, part, i) => (i ? `${s}\u0001${i - 1}\u0002${part}` : part), '');

/** Alle Schluessel einer Vorlage (fuer scripts/i18n.mjs). */
export function templateKeys(strings) {
  const keys = [];
  const add = (key) => (keys.push(key), null);
  eachSegment(join(strings), (tokens, ok) => {
    if (ok) keys.push(describe(tokens).key);
    for (const tk of tokens) if (tk.k !== 'text' && tk.k !== 'wert') attributes(tk.raw, add);
  });
  return keys;
}

const compiled = new WeakMap();
/** Vorlage in einer Sprache: abwechselnd fester Text und Nummer des Werts; `text[i]` = Wert steht im sichtbaren Text. */
export function template(strings, code) {
  let byLang = compiled.get(strings);
  if (!byLang) compiled.set(strings, (byLang = {}));
  if (byLang[code]) return byLang[code];
  const translate = (key) => lookup(key, code, 'vorlage');
  const visible = new Set();
  let out = '';
  eachSegment(join(strings), (tokens, ok) => {
    for (const tk of tokens) if (tk.k === 'wert') visible.add(Number(tk.raw.slice(1, -1)));
    const raws = tokens.map((tk) => (tk.k === 'text' || tk.k === 'wert' ? tk.raw : attributes(tk.raw, translate)));
    if (ok) {
      const d = describe(tokens.map((tk, i) => ({ ...tk, raw: raws[i] })));
      const hit = translate(d.key);
      if (hit !== null) {
        const lead = /^\s*/.exec(raws[0])[0], tail = /\s*$/.exec(raws.at(-1))[0];
        out += lead + hit.replace(/<(\d+)\/>|<(\d+)>|<\/(\d+)>|\{(\d+)\}/g, (_, atom, open, close, value) => (atom ? d.tags[atom][0] : open ? d.tags[open][0] : close ? d.tags[close][1] : d.values[value]) ?? '') + tail;
        return;
      }
    }
    out += raws.join('');
  });
  const { rtl } = LANGS[code];
  out = out.replace(/<html lang="de"/, `<html lang="${code}"${rtl ? ' dir="rtl"' : ''}`);
  // Werte in Attributen mit sichtbarem Text (placeholder="${...}") gelten auch als Text
  for (const m of out.matchAll(/\s(?:placeholder|title|aria-label|alt|data-busy|data-frage|label)="\u0001(\d+)\u0002"/g)) visible.add(Number(m[1]));
  const parts = out.split(MARK).map((part, i) => (i % 2 ? Number(part) : part));
  const result = { parts, visible };
  if (!collecting) byLang[code] = result;
  return result;
}

// ---------------------------------------------------------------------------
// Sprache einer Anfrage
// ---------------------------------------------------------------------------
export const LANG_COOKIE = 'sprache';

/** Beste Sprache aus dem Kopf "Accept-Language", z. B. "tr-TR,tr;q=0.9,en;q=0.8". */
export function acceptedLang(header) {
  const wanted = String(header || '')
    .split(',')
    .map((part) => {
      const [tag, ...rest] = part.trim().toLowerCase().split(';');
      const q = Number(/q=([\d.]+)/.exec(rest.join(';'))?.[1] ?? 1);
      return { code: tag.split('-')[0], q: Number.isFinite(q) ? q : 0 };
    })
    .sort((a, b) => b.q - a.q);
  for (const { code } of wanted) {
    const match = { hr: 'bs', sr: 'bs', sh: 'bs', mo: 'ro' }[code] || code;
    if (isLang(match)) return match;
  }
  return 'de';
}
