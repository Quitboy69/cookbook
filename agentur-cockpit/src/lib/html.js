import { lang, template, tr } from './i18n.js';

/**
 * Mini-Templating: html`...` escaped alle eingesetzten Werte automatisch.
 * Nur Werte, die mit raw() markiert sind (oder selbst aus html`` stammen), bleiben unveraendert.
 */
export class Raw {
  constructor(value) {
    this.value = String(value);
  }
  toString() {
    return this.value;
  }
}

export const raw = (value) => new Raw(value);

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ESC[c]);
}

function render(value) {
  if (value === null || value === undefined || value === false) return '';
  if (value instanceof Raw) return value.value;
  if (Array.isArray(value)) return value.map(render).join('');
  return escapeHtml(value);
}

/** Wert im sichtbaren Text: bekannte Woerter (Beschriftungen, Status, Rueckmeldungen) in der Sprache der Anfrage. */
function renderText(value) {
  if (Array.isArray(value)) return value.map(renderText).join('');
  return typeof value === 'string' ? escapeHtml(tr(value)) : render(value);
}

export function html(strings, ...values) {
  const code = lang();
  let out;
  if (code === 'de') {
    out = strings[0];
    for (let i = 0; i < values.length; i++) out += render(values[i]) + strings[i + 1];
    return new Raw(out);
  }
  const { parts, visible } = template(strings, code);
  out = parts[0];
  for (let i = 1; i < parts.length; i += 2) out += (visible.has(parts[i]) ? renderText : render)(values[parts[i]]) + parts[i + 1];
  return new Raw(out);
}

/** Text mit Zeilenumbruechen und einfacher Markdown-Fettschrift/Listen sicher als HTML ausgeben. */
export function textToHtml(text) {
  if (!text) return raw('');
  const lines = escapeHtml(text).split(/\r?\n/);
  const out = [];
  let inList = false;
  for (let line of lines) {
    line = line.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    const item = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
    if (item) {
      if (!inList) out.push('<ul>');
      inList = true;
      out.push(`<li>${item[1]}</li>`);
      continue;
    }
    if (inList) {
      out.push('</ul>');
      inList = false;
    }
    const heading = line.match(/^#{1,4}\s+(.*)$/);
    if (heading) out.push(`<h4>${heading[1]}</h4>`);
    else if (line.trim()) out.push(`<p>${line}</p>`);
  }
  if (inList) out.push('</ul>');
  return raw(out.join('\n'));
}

export function money(cents, { withSymbol = true } = {}) {
  if (cents === null || cents === undefined || cents === '') return '–';
  const value = (Number(cents) / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return withSymbol ? `${value} €` : value;
}

/** "49,90" oder "49.90" oder "49" -> 4990 */
export function parseMoney(input) {
  if (input === null || input === undefined) return null;
  const s = String(input).trim().replace(/€/g, '').replace(/\s/g, '');
  if (!s) return null;
  let normalized = s;
  if (s.includes(',')) normalized = s.replace(/\./g, '').replace(',', '.');
  const n = Number(normalized);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100);
}
