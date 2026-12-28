// Findet alle Texte, die uebersetzt werden muessen, und haelt src/i18n/browser.js aktuell.
//   npm run i18n              -> Uebersicht: was fehlt in welcher Sprache?
//   npm run i18n -- en        -> fehlende Texte fuer Englisch, nummeriert
//   npm run i18n -- en datei  -> Uebersetzungen uebernehmen (je Zeile: Nummer, Tabulator, Uebersetzung)
//   npm run i18n -- lose      -> Texte im Quelltext, die nicht aufgenommen sind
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
const SHOWN = new Map(Object.entries({ say: [0], finding: [1, 2, 3], logEvent: [1], logExecution: [4], Error: [0], TunnelError: [0], InquiryError: [0], QuoteError: [0], redirectMsg: [2], sendErrorPage: [2, 3], sendNotFound: [1], HttpError: [1], BookingError: [0], cancelShell: [0], setupPage: [0], loginPage: [1] }));
/** Bleibt deutsch: Texte in diesen Aufrufen und Funktionen, die nur so aufgerufen werden: inGerman(() => seite(ctx)) */
const GERMAN = new Set(['inGerman', 'german']);
/** Bleibt als Ganzes deutsch: Website der Agentur, Websites der Betriebe, Briefkopf */
const GERMAN_FILES = /routes[\\/]public-site\.js$|views[\\/](site|letter)\.js$/;
/** In diesen Dateien wird fast jeder Text angezeigt; dort zaehlen auch Texte ohne Markierung */
const PAGES = /src\/(routes|views)\/|src\/server\.js$/;
const TECHNICAL = /^[a-z][\w.:/-]*$|^(X|Cache|Set|Referrer|Permissions|Accept|Retry|User)-[A-Z]|^Content-(Type|Disposition|Encoding|Length|Security)|^https?:\S+$|^\/\S|\b(SELECT|UPDATE|DELETE|DESC|ASC|NOCASE|IS NULL)\b|\bIN [({]| = \?|\? AND |^[<}.#]|=>|\w=\S|;$|\bpx\b|^(?=.*[{\d])\S*[_/#:.-]\S*$|^(selected|online|Std\.|Min\.|WHERE|AND|OR|POST|GET|HEAD|DENY|RIFF|WEBP|SIGTERM|SIGINT|Vary|KI-|data-busy.*)$|\{\d+\} ms$|^(btn|noindex|index|leistungen|POST|b\.date|COALESCE|var)\b(?=.*[ ,(\/])|\bLIKE \?/;
/** In labels({...}) sind das keine Beschriftungen */
const NO_LABEL = new Set(['key', 'icon', 'area', 'tags', 'extra', 'match', 'words', 'event', 'type', 'text', 'cond_category', 'color']);
const isKey = (node) => node.parent?.type === 'Property' && node.parent.key === node && !node.parent.computed;
const nameOf = (call) => call.callee?.name || call.callee?.property?.name;

/** Texte einer Datei: Vorlagen (html`...`), t`...`, t('...'), count(), labels({...}) und Meldungen aus SHOWN; `loose` ist der Rest. `log: false` laesst das Protokoll weg. */
export function keysOf(file, { log = true } = {}) {
  const ast = acorn.parse(readFileSync(file, 'utf8'), { ecmaVersion: 'latest', sourceType: 'module' });
  const all = [...walk(ast)];
  const calls = all.filter((n) => n.type === 'CallExpression');
  const direct = new Set(calls.filter((n) => nameOf(n) === 'inGerman').map((n) => n.arguments[0]?.body).filter((n) => n?.type === 'CallExpression'));
  const germanFns = new Set([...direct].map(nameOf).filter((name) => calls.every((n) => nameOf(n) !== name || direct.has(n))));
  const skipped = new Set(GERMAN_FILES.test(file) ? [ast] : []);
  const nodes = all.filter((n) => {
    if (n.type === 'CallExpression' && ['labels', 'logEvent', 'logExecution'].includes(nameOf(n))) return true;
    const skip = skipped.has(n.parent) || (n.type === 'CallExpression' && GERMAN.has(nameOf(n))) || (n.type === 'FunctionDeclaration' && germanFns.has(n.id.name) && !n.parent.type.startsWith('Export'));
    if (skip) skipped.add(n);
    return !skip;
  });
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
      if (node.tag.name === 't' || node.tag.name === 'say') found.push(joined(node.quasi));
    } else if (node.type === 'CallExpression' || node.type === 'NewExpression') {
      const name = nameOf(node);
      const args = node.arguments;
      if (name === 't' && args[0]) take(args[0]);
      else if (name === 'count' && args.length === 3) {
        const [, one, many] = args;
        known.add(one).add(many);
        if (one.type === 'Literal') found.push(`1 ${one.value}`, `{0} ${many.value}`);
      } else if (name === 'labels') {
        const without = new Set();
        for (const x of walk(args[0], node)) {
          if (without.has(x.parent) || (x.type === 'Property' && NO_LABEL.has(x.key.name))) without.add(x);
          if ((x.type === 'Literal' || x.type === 'TemplateLiteral') && !isKey(x) && x.parent.type !== 'MemberExpression') without.has(x) ? known.add(x) : take(x);
        }
      } else if (log || !/^log/.test(name)) for (const i of SHOWN.get(name) || []) if (args[i]) take(args[i]);
    } else if (node.type === 'Property' && node.key.name === 'error') take(node.value);
  }
  const pages = PAGES.test(file);
  for (const node of nodes) {
    if (known.has(node) || isKey(node) || node.parent?.type === 'ImportDeclaration') continue;
    const text = node.type === 'Literal' && typeof node.value === 'string' ? clean(node.value) : node.type === 'TemplateLiteral' ? joined(node) : '';
    if (!wordy(text)) continue;
    if (pages && !TECHNICAL.test(text)) found.push(text);
    else loose.push(text);
  }
  return { found: found.filter(wordy), loose };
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
const collect = (files, options) => unique(files.flatMap((f) => keysOf(path.join(ROOT, f), options).found));

/** Alle Texte: `ui` fuer Cockpit und App, `shop` was die Kundschaft der Betriebe sieht, `browser` die der Browser-Skripte. */
export async function allTexts() {
  const { swiftTexts } = await import('../mac/bauen.mjs');
  const { windowsTexts } = await import('../windows/bauen.mjs');
  const widget = collect(['public/widget.js']);
  const pages = collect(sourceFiles('public').filter((f) => f !== 'public/widget.js'));
  const shop = unique([
    ...widget,
    ...collect(['public/heute.js', 'public/netz.js', 'src/routes/public.js', 'src/routes/public-net.js', 'src/views/langmenu.js', 'src/lib/dates.js', 'src/lib/http.js', 'src/services/bookings.js', 'src/services/retter.js', 'src/services/network.js', 'src/services/ics.js', 'src/services/clients.js', 'src/services/ai.js', 'src/services/leadfinder.js'], { log: false }),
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
