// Texte der Browser-Skripte in der Sprache der Seite. Deutsch steht im Quelltext, der Rest kommt von /worte/<sprache>.js.
const code = (document.documentElement.lang || 'de').slice(0, 2);
const words = code === 'de' ? {} : await import(`/worte/${code}.js`).then((m) => m.default, () => ({}));
export const LOCALE = { de: 'de-AT', en: 'en-GB', tr: 'tr-TR', bs: 'bs-BA', ro: 'ro-RO', hu: 'hu-HU', uk: 'uk-UA', ar: 'ar-u-nu-latn' }[code] || 'de-AT';
const FORMS = { bs: ['one', 'few', 'other'], ro: ['one', 'few', 'other'], uk: ['one', 'few', 'many'], ar: ['one', 'two', 'few', 'many', 'other'] }[code] || ['one', 'other'];

/** t('Text') oder t`Text mit ${wert}` */
export function t(text, ...values) {
  const key = Array.isArray(text) ? text.reduce((sum, part, i) => `${sum}{${i - 1}}${part}`) : text;
  let out = words[key] ?? key;
  if (out.includes('¦')) {
    const forms = out.split('¦');
    const n = Number(values.find((v) => /^\d+$/.test(String(v))));
    out = forms[FORMS.indexOf(new Intl.PluralRules(LOCALE).select(n))] ?? forms.at(-1);
  }
  return out.replace(/\{(\d+)\}/g, (_, i) => values[i] ?? '');
}
/** Tabelle mit Beschriftungen, uebersetzt wird beim Anzeigen (siehe src/lib/i18n.js) */
export const labels = (table) => table;
/** Ein- und Mehrzahl: count(3, 'Termin', 'Termine') */
export const count = (n, one, many) => (n === 1 ? t(`1 ${one}`) : t(['', ` ${many}`], n));
