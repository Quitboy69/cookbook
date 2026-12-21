// Gespraechsnotizen: ordnen (mit KI, falls vorhanden) und aus Saetzen wie „soll sich naechsten Dienstag melden“ eine Wiedervorlage machen.
import { get, logEvent, run } from '../db.js';
import { WEEKDAY_ORDER, addDays, addMonths, diffDays, formatDateDE, isDateString, today, weekdayKey } from '../lib/dates.js';
import { aiEnabled, generate } from './ai.js';

const NUMBERS = { ein: 1, eine: 1, einem: 1, einer: 1, einen: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, vierzehn: 14 };
const MONTHS = [['jänner', 'januar', 'jän', 'jan'], ['februar', 'feber', 'feb'], ['märz', 'mär'], ['april', 'apr'], ['mai'], ['juni', 'jun'], ['juli', 'jul'], ['august', 'aug'], ['september', 'sept', 'sep'], ['oktober', 'okt'], ['november', 'nov'], ['dezember', 'dez']];
const MONTH = MONTHS.flat().sort((a, b) => b.length - a.length).join('|');
const DAY_WORDS = { montag: 'mo', dienstag: 'di', mittwoch: 'mi', donnerstag: 'do', freitag: 'fr', samstag: 'sa', sonntag: 'so' };
const DAY = Object.keys(DAY_WORDS).join('|');
const monthNo = (word) => MONTHS.findIndex((names) => names.includes(word)) + 1;
const pad = (n) => String(n).padStart(2, '0');

/** Naechster Tag mit diesem Wochentag, nie heute */
const nextWeekday = (from, key) => addDays(from, ((WEEKDAY_ORDER.indexOf(key) - WEEKDAY_ORDER.indexOf(weekdayKey(from)) + 6) % 7) + 1);
/** Tag und Monat ohne Jahr: der naechste, der noch kommt */
function comingDate(from, day, month, year) {
  const make = (y) => `${y}-${pad(month)}-${pad(day)}`;
  const full = year ? (Number(year) < 100 ? 2000 + Number(year) : Number(year)) : null;
  const date = make(full || Number(from.slice(0, 4)));
  if (!isDateString(date) || addDays(date, 0) !== date) return null;
  return full || date > from ? date : make(Number(from.slice(0, 4)) + 1);
}

/** Zeitangabe in einem Satz -> Datum oder null */
export function dateIn(sentence, from = today()) {
  const s = ` ${sentence.toLowerCase()} `;
  const amount = (w) => NUMBERS[w] ?? Number(w);
  let m;
  if ((m = s.match(new RegExp(`(?<!\\d)(\\d{1,2})\\.\\s?(${MONTH})(?!\\p{L})\\.?(?:\\s(\\d{4}))?`, 'u')))) return comingDate(from, Number(m[1]), monthNo(m[2]), m[3]);
  if ((m = s.match(/(?<![\d.,])(\d{1,2})\.\s?(\d{1,2})\.(?:\s?(\d{4}|\d{2})(?!\d))?/)) && Number(m[2]) <= 12) return comingDate(from, Number(m[1]), Number(m[2]), m[3]);
  if ((m = s.match(new RegExp(`(anfang|mitte|ende)\\s(${MONTH})(?!\\p{L})`, 'u')))) {
    const month = monthNo(m[2]);
    const first = comingDate(from, 1, month) || from;
    const date = m[1] === 'anfang' ? first : m[1] === 'mitte' ? comingDate(from, 15, month) : addDays(addMonths(`${comingDate(from, 28, month).slice(0, 7)}-01`, 1), -1);
    return date;
  }
  if (/nach\s(den\s)?weihnachten|nach\sden\sfeiertagen/.test(s)) return comingDate(from, 27, 12);
  if (/nach\s(neujahr|silvester)|im\sneuen\sjahr/.test(s)) return comingDate(from, 7, 1);
  if ((m = s.match(new RegExp(`(${DAY})s?\\s(?:in\\seiner\\swoche|nächste(?:r)?\\swoche)|nächste\\swoche\\s(?:am\\s)?(${DAY})`)))) {
    const key = DAY_WORDS[m[1] || m[2]];
    const monday = nextWeekday(from, 'mo');
    return addDays(monday, WEEKDAY_ORDER.indexOf(key));
  }
  if ((m = s.match(/(?<!\p{L})in\s(\p{L}+|\d{1,2})\s(tag|woche|monat)(?:en|n|e)?(?!\p{L})/u)) && amount(m[1]) > 0) {
    const n = amount(m[1]);
    return m[2] === 'tag' ? addDays(from, n) : m[2] === 'woche' ? addDays(from, n * 7) : addMonths(from, n);
  }
  if (/übermorgen/.test(s)) return addDays(from, 2);
  if ((m = s.match(new RegExp(`(?<!\\p{L})(${DAY})(?!\\p{L})`, 'u')))) return nextWeekday(from, DAY_WORDS[m[1]]);
  if (/nächste\swoche/.test(s)) return nextWeekday(from, 'mo');
  if (/nächste[nsm]?\smonat/.test(s)) return `${addMonths(from, 1).slice(0, 7)}-01`;
  if (/(?<!\p{L})morgen(?!\p{L})/u.test(s) && !/(heute|guten|jeden|am)\smorgen/.test(s)) return addDays(from, 1);
  return null;
}

const CONTACT = /(?<!\p{L})(meld|anruf|zurückruf|rückruf|ruf|telefon|vorbei|besuch|treff|termin|wieder|nachfrag|nachhak|erinner|schreib|schick|angebot|bescheid|gespräch|zeig|vorführ)/iu;
const NOT_THEN = /ruhetag|geschlossen|zugesperrt|urlaub|seit|gestern|letzte/i;
const sentences = (text) => String(text).split(/(?<=[!?;\n])\s*|(?<=\p{L}{2}\.)\s+(?=\p{Lu})|\n+/u).map((x) => x.trim()).filter(Boolean);

/** Wann soll man sich wieder melden? Nur Saetze, in denen es um Kontakt geht. */
export function followUp(text, from = today()) {
  for (const s of sentences(text)) {
    if (!CONTACT.test(s) || NOT_THEN.test(s)) continue;
    const date = dateIn(s, from);
    if (date && diffDays(date, from) > 0 && diffDays(date, from) <= 366) return date;
  }
  return null;
}

/** Mit KI: kurze Stichpunkte. Ohne KI oder bei einer Stoerung bleibt der Text, wie er ist. */
export async function tidyNote(text) {
  const plain = String(text || '').replace(/[ \t]+/g, ' ').trim().slice(0, 4000);
  if (plain.length < 80 || !aiEnabled()) return plain;
  try {
    const out = await generate({
      system: 'Du ordnest die Gesprächsnotiz einer kleinen Agentur nach einem Besuch bei einem Betrieb. Schreibe höchstens sechs kurze Stichpunkte auf Deutsch, jeder beginnt mit „- “. Übernimm nur, was in der Notiz steht: Ansprechperson, Bedarf, bisherige Lösung, Einwände, Zusagen, nächster Schritt. Erfinde nichts, rate keine Namen und keine Zahlen. Keine Einleitung, keine Überschrift.',
      prompt: `Notiz:\n${plain}`, temperature: 0.2, maxOutputTokens: 500, timeoutMs: 25_000,
    });
    const lines = out.split('\n').map((l) => l.replace(/^[\s*•–-]+/, '').trim()).filter(Boolean).slice(0, 8);
    return lines.length ? lines.map((l) => `- ${l}`).join('\n') : plain;
  } catch {
    return plain;
  }
}

/** Notiz oben anfuegen und, wenn genannt, die Wiedervorlage setzen. Gibt { text, date } zurueck. */
export async function addNote(leadId, raw, from = today()) {
  const text = await tidyNote(raw);
  const date = followUp(raw, from);
  const old = get('SELECT notes FROM leads WHERE id = ?', leadId);
  if (!old || !text) return null;
  const notes = `${formatDateDE(from)}\n${text}${old.notes ? `\n\n${old.notes}` : ''}`.slice(0, 5000);
  run("UPDATE leads SET notes = ?, next_action_at = COALESCE(?, next_action_at), status = CASE WHEN status IN ('neu','analysiert') THEN 'kontaktiert' ELSE status END, updated_at = datetime('now') WHERE id = ?", notes, date, leadId);
  logEvent('leads', 'Gesprächsnotiz gespeichert', { leadId });
  return { text, date };
}
