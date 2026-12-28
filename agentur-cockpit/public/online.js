// Online-Zugang: haelt Schild, Adresse und Einrichtung aktuell und kopiert Adressen.
import { zeigen } from '/assets/geraet.js';
import { t } from '/assets/worte.js';

const parts = [...document.querySelectorAll('[data-online]')];
const waiting = document.querySelector('[data-online-warten]');
let last = null;

function show(data) {
  for (const part of parts) {
    const next = data.teile[part.dataset.online];
    // Beim Tippen nichts austauschen
    if (next === undefined || part.dataset.stand === next || part.contains(document.activeElement?.closest('input'))) continue;
    const first = part.dataset.stand === undefined;
    part.dataset.stand = next;
    // Der erste Stand steht schon auf der Seite
    if (!first || last?.phase !== data.phase) {
      part.innerHTML = next;
      zeigen(part);
    }
  }
}

async function look() {
  let data = null;
  try {
    const res = await fetch('/admin/online/stand', { headers: { accept: 'application/json' } });
    if (res.ok && !res.redirected) data = await res.json();
  } catch { /* gleich noch einmal */ }
  if (data) {
    // Geht es gerade online oder offline, aendern sich auch Links und QR-Codes auf der Seite
    if ((last && last.live !== data.live) || (waiting && !['laedt', 'verbindet'].includes(data.phase))) return location.reload();
    if (parts.length) show(data);
    last = data;
  }
  setTimeout(look, document.hidden ? 5000 : data?.busy ? 900 : 5000);
}
look();

document.addEventListener('click', async (e) => {
  const button = e.target.closest('[data-kopieren]');
  if (!button) return;
  const text = button.dataset.kopieren;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const field = Object.assign(document.createElement('textarea'), { value: text });
    document.body.append(field);
    field.select();
    document.execCommand('copy');
    field.remove();
  }
  const label = button.textContent;
  button.textContent = t('Kopiert');
  setTimeout(() => { button.textContent = label; }, 1400);
});
