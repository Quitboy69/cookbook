// Sprachmenue fuer die Seiten der Kundschaft: klappt ohne JavaScript auf, jede Sprache steht mit ihrem eigenen Namen da.
import { raw } from '../lib/html.js';
import { LANGS, lang, t } from '../lib/i18n.js';

const GLOBE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>';

/** `back`: Seite, auf der es nach der Wahl weitergeht */
export function langMenu(back) {
  const here = LANGS[lang()];
  const links = Object.entries(LANGS)
    .map(([code, l]) => `<a href="/sprache/${code}?zurueck=${encodeURIComponent(back)}" lang="${code}" dir="auto"${code === lang() ? ' aria-current="true"' : ''}>${l.name}</a>`)
    .join('');
  return raw(`<link rel="stylesheet" href="/assets/sprache.css"><details class="lmenu"><summary aria-label="${t('Sprache')}: ${here.name}">${GLOBE}<span>${here.short || here.name}</span></summary><nav>${links}</nav></details>`);
}
