// Findet alle Texte im Quelltext, die uebersetzt werden muessen.
//   npm run i18n            -> Uebersicht: was fehlt in welcher Sprache?
//   npm run i18n -- en      -> fehlende Texte fuer Englisch als JSON
//   npm run i18n -- alle    -> alle Texte als JSON
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as acorn from 'acorn';
import { WORDS } from '../src/i18n/index.js';
import { templateKeys } from '../src/lib/i18n.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const clean = (s) => s.replace(/\s+/g, ' ').trim();

function* walk(node) {
  if (!node || typeof node.type !== 'string') return;
  yield node;
  for (const key of Object.keys(node)) {
    const v = node[key];
    if (Array.isArray(v)) for (const x of v) yield* walk(x);
    else if (v && typeof v.type === 'string') yield* walk(v);
  }
}

/** Texte einer Datei: Vorlagen (html`...`), t`...` und t('...'). */
export function keysOf(file) {
  const ast = acorn.parse(readFileSync(file, 'utf8'), { ecmaVersion: 'latest', sourceType: 'module' });
  const found = [];
  const loose = [];
  const known = new Set();
  for (const node of walk(ast)) {
    if (node.type === 'TaggedTemplateExpression') {
      known.add(node.quasi);
      const strings = node.quasi.quasis.map((q) => q.value.cooked);
      if (node.tag.name === 'html') for (const key of templateKeys(strings)) found.push(key);
      if (node.tag.name === 't') found.push(clean(strings.reduce((s, part, i) => (i ? `${s}{${i - 1}}${part}` : part), '')));
    } else if (node.type === 'CallExpression' && node.callee.name === 't' && node.arguments[0]?.type === 'Literal') {
      known.add(node.arguments[0]);
      found.push(clean(node.arguments[0].value));
    } else if (node.type === 'CallExpression' && node.callee.name === 'count' && node.arguments.length === 3) {
      const [, one, many] = node.arguments;
      for (const x of [one, many]) known.add(x);
      if (one.type === 'Literal') found.push(`1 ${one.value}`, `{0} ${many.value}`);
    }
  }
  for (const node of walk(ast)) {
    if (known.has(node)) continue;
    if (node.type === 'Literal' && typeof node.value === 'string') loose.push(clean(node.value));
    if (node.type === 'TemplateLiteral') loose.push(clean(node.quasis.map((q) => q.value.cooked).reduce((s, part, i) => (i ? `${s}{${i - 1}}${part}` : part), '')));
  }
  return { found, loose };
}

export function sourceFiles() {
  const list = [];
  const add = (dir) => {
    for (const e of readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      if (e.isDirectory()) add(`${dir}/${e.name}`);
      else if (e.name.endsWith('.js') && !/i18n|app-icons/.test(`${dir}/${e.name}`)) list.push(`${dir}/${e.name}`);
    }
  };
  add('src');
  add('public');
  return list;
}
