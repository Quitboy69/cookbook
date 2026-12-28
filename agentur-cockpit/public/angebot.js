// Angebot am eigenen Geraet unterschreiben.
import { unterschriftsfeld } from '/assets/unterschrift.js';
import { t } from '/assets/worte.js';

const form = document.getElementById('unterschrift');
const feld = unterschriftsfeld(document.getElementById('feld'));
document.getElementById('leeren').addEventListener('click', () => feld.clear());
form.addEventListener('submit', (e) => {
  let note = form.querySelector('.an-fehler');
  if (!feld.filled) {
    e.preventDefault();
    if (!note) form.prepend((note = Object.assign(document.createElement('p'), { className: 'an-fehler' })));
    note.setAttribute('role', 'alert');
    note.textContent = t('Bitte im Feld unterschreiben.');
    return document.getElementById('feld').scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  form.elements.pfad.value = feld.path;
  form.querySelector('.btn').classList.add('busy');
});
