// Findet alle Texte, die uebersetzt werden muessen, und haelt src/i18n/browser.js aktuell.
//   npm run i18n              -> Uebersicht: was fehlt in welcher Sprache?
//   npm run i18n -- en        -> fehlende Texte fuer Englisch, nummeriert
//   npm run i18n -- en datei  -> Uebersetzungen uebernehmen (je Zeile: Nummer, Tabulator, Uebersetzung)
//   npm run i18n -- lose      -> Texte im Quelltext, die noch nicht markiert sind
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as acorn from 'acorn';
import { LANGS, templateKeys } from '../src/lib/i18n.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const clean = (s) => s.replace(/\s+/g, ' ').trim();
const LETTERS = /\p{L}{2}/u;
const wordy = (key) => LETTERS.test(key.replace(/<[^>]*>|\{\d+\}/g, ''));

function* walk(node, parent = null) {
  if (!node || typeof node.type !== 'string') return;
  node.parent = parent;
  yield node;
  for (const key of Object.keys(node)) {
    if (key === 'parent') continue;
    const v = node[key];
    if (Array.isArray(v)) for (const x of v) yield* walk(x, node);
    else if (v && typeof v.type === 'string') yield* walk(v, node);
  }
}

const joined = (quasi) => clean(quasi.quasis.map((q) => q.value.cooked).reduce((s, part, i) => (i ? `${s}{${i - 1}}${part}` : part), ''));
/** Diese Aufrufe zeigen ihre Texte selbst uebersetzt an: Funktion -> Stellen der Texte */
const SHOWN = new Map(Object.entries({ redirectMsg: [2], sendErrorPage: [2, 3], sendNotFound: [1], HttpError: [1], BookingError: [0], cancelShell: [0], setupPage: [0], loginPage: [1] }));
const isKey = (node) => node.parent?.type === 'Property' && node.parent.key === node && !node.parent.computed;

/** Texte einer Datei: Vorlagen (html`...`), t`...`, t('...'), count(), labels({...}) und Meldungen aus SHOWN. */
export function keysOf(file) {
  const ast = acorn.parse(readFileSync(file, 'utf8'), { ecmaVersion: 'latest', sourceType: 'module' });
  const nodes = [...walk(ast)];
  const found = [];
  const loose = [];
  const known = new Set();
  const take = (node) => {
    known.add(node);
    if (node.type === 'Literal' && typeof node.value === 'string') found.push(clean(node.value));
    else if (node.type === 'TemplateLiteral') found.push(joined(node));
    else if (node.type === 'ConditionalExpression') [node.consequent, node.alternate].forEach(take);
    else if (node.type === 'LogicalExpression') [node.left, node.right].forEach(take);
  };
  for (const node of nodes) {
    if (node.type === 'TaggedTemplateExpression') {
      known.add(node.quasi);
      if (node.tag.name === 'html') found.push(...templateKeys(node.quasi.quasis.map((q) => q.value.cooked)));
      if (node.tag.name === 't') found.push(joined(node.quasi));
    } else if (node.type === 'CallExpression' || node.type === 'NewExpression') {
      const name = node.callee.name || node.callee.property?.name;
      const args = node.arguments;
      if (name === 't' && args[0]) take(args[0]);
      else if (name === 'count' && args.length === 3) {
        const [, one, many] = args;
        known.add(one).add(many);
        if (one.type === 'Literal') found.push(`1 ${one.value}`, `{0} ${many.value}`);
      } else if (name === 'labels') {
        for (const x of walk(args[0], node)) if ((x.type === 'Literal' || x.type === 'TemplateLiteral') && !isKey(x) && x.parent.type !== 'MemberExpression') take(x);
      } else for (const i of SHOWN.get(name) || []) if (args[i]) take(args[i]);
    }
  }
  for (const node of nodes) {
    if (known.has(node) || isKey(node)) continue;
    if (node.type === 'Literal' && typeof node.value === 'string') loose.push(clean(node.value));
    if (node.type === 'TemplateLiteral') loose.push(joined(node));
  }
  return { found: found.filter(wordy), loose: loose.filter(wordy) };
}

export function sourceFiles(...dirs) {
  const list = [];
  const add = (dir) => {
    for (const e of readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      if (e.isDirectory()) add(`${dir}/${e.name}`);
      else if (e.name.endsWith('.js') && !/i18n|app-icons/.test(`${dir}/${e.name}`)) list.push(`${dir}/${e.name}`);
    }
  };
  for (const dir of dirs.length ? dirs : ['src', 'public']) add(dir);
  return list;
}

const unique = (list) => [...new Set(list)];
const collect = (files) => unique(files.flatMap((f) => keysOf(path.join(ROOT, f)).found));

/** Alle Texte: `ui` fuer Cockpit und App, `shop` was die Kundschaft der Betriebe sieht, `browser` die der Browser-Skripte. */
export async function allTexts() {
  const { swiftTexts } = await import('../mac/bauen.mjs');
  const { windowsTexts } = await import('../windows/bauen.mjs');
  const widget = collect(['public/widget.js']);
  const pages = collect(sourceFiles('public').filter((f) => f !== 'public/widget.js'));
  const shop = unique([
    ...widget,
    ...collect(['public/heute.js', 'public/netz.js', 'src/routes/public.js', 'src/routes/public-net.js', 'src/views/langmenu.js', 'src/lib/dates.js', 'src/lib/http.js', 'src/services/bookings.js', 'src/services/retter.js', 'src/services/network.js', 'src/services/ics.js', 'src/services/clients.js']),
    ...collect(['src/services/ai.js', 'src/services/leadfinder.js']),
  ]);
  return { ui: unique([...collect(sourceFiles()), ...swiftTexts(), ...windowsTexts()]), shop, browser: { widget, pages } };
}

const quote = (s) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`;
const file = (code) => path.join(ROOT, 'src/i18n', `${code}.js`);
export const load = async (code) => (existsSync(file(code)) ? (await import(`../src/i18n/${code}.js`)).default : {});

/** Was in einer Sprache gebraucht wird und fehlt */
export function gaps(texts, code, words) {
  return (LANGS[code].ui ? unique([...texts.ui, ...texts.shop]) : texts.shop).filter((key) => words[key] === undefined);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [code, from] = process.argv.slice(2);
  const texts = await allTexts();
  if (code === 'lose') {
    const known = new Set([...texts.ui, ...texts.shop]);
    for (const f of sourceFiles()) for (const text of unique(keysOf(path.join(ROOT, f)).loose)) if (!known.has(text) && /[A-ZÄÖÜ]\p{Ll}|\p{Ll} \p{L}/u.test(text)) console.log(`${f}\t${text}`);
    process.exit();
  }
  writeFileSync(path.join(ROOT, 'src/i18n/browser.js'), `// Erzeugt von scripts/i18n.mjs: Texte der Browser-Skripte\nexport const BROWSER = ${JSON.stringify(texts.browser, null, 1)};\n`);
  if (code && from) {
    const words = await load(code);
    const open = gaps(texts, code, words);
    for (const line of readFileSync(from, 'utf8').split('\n')) {
      const [, n, text] = /^(\d+)\t(.+)$/.exec(line) || [];
      if (n && open[n - 1]) words[open[n - 1]] = text.trim();
    }
    const used = new Set([...texts.ui, ...texts.shop]);
    const rows = Object.entries(words).filter(([key]) => used.has(key)).map(([key, text]) => `  ${quote(key)}: ${quote(text)},`);
    writeFileSync(file(code), `// ${LANGS[code].name}. Schluessel ist der deutsche Text aus dem Quelltext; fehlende findet \`npm run i18n\`.\nexport default {\n${rows.join('\n')}\n};\n`);
    console.log(`${code}: ${rows.length} Texte`);
  } else if (code) gaps(texts, code, await load(code)).forEach((key, i) => console.log(`${i + 1}\t${key}`));
  else {
    console.log(`Texte: ${texts.ui.length} fuer Cockpit und App, ${texts.shop.length} fuer die Kundschaft`);
    for (const lang of Object.keys(LANGS).filter((x) => x !== 'de')) console.log(`${lang}: ${gaps(texts, lang, await load(lang)).length} fehlen`);
  }
}
