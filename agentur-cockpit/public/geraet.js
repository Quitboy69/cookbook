// Bruecke zum Mac- und Windows-Programm. Das Programm legt vor dem Laden window.cockpitGeraet = { name, kann: [...] } an.
// Im normalen Browser fehlt es: Dann bleiben Knoepfe mit data-braucht verborgen, und alles andere laeuft wie immer.
const host = window.cockpitGeraet || null;
const listeners = new Map();
const waiting = new Map();
let nextId = 1;

export const geraet = host?.name || '';
export const kann = (what) => Boolean(host?.kann?.includes(what));

/** Das Programm um etwas bitten; die Antwort kommt als Versprechen zurueck. */
export function ruf(typ, data = {}) {
  if (window.webkit?.messageHandlers?.cockpit) return window.webkit.messageHandlers.cockpit.postMessage({ typ, ...data });
  if (window.chrome?.webview) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      waiting.set(id, { resolve, reject });
      window.chrome.webview.postMessage({ typ, id, ...data });
    });
  }
  return Promise.reject(new Error('Kein Programm'));
}

/** Nachrichten vom Programm, z. B. gesprochener Text waehrend des Diktats */
export const hoere = (typ, fn) => listeners.set(typ, fn);
function receive(msg) {
  if (msg?.antwort) {
    const w = waiting.get(msg.antwort);
    waiting.delete(msg.antwort);
    return msg.fehler ? w?.reject(new Error(msg.fehler)) : w?.resolve(msg.daten);
  }
  listeners.get(msg?.typ)?.(msg);
}
window.cockpitEmpfang = receive;
window.chrome?.webview?.addEventListener('message', (e) => receive(e.data));

// ---------------------------------------------------------------- Knoepfe
const phoneShare = !host && typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches;
/** Knoepfe zeigen, die dieses Geraet erfuellen kann. Auch nach dem Austauschen von Seitenteilen aufrufen. */
export function zeigen(root = document) {
  for (const b of root.querySelectorAll('[data-braucht]')) b.hidden = !(kann(b.dataset.braucht) || (b.dataset.braucht === 'teilen' && phoneShare));
}
zeigen();

document.addEventListener('click', async (e) => {
  const share = e.target.closest('[data-teilen]');
  if (share) {
    e.preventDefault();
    const { x, y, width, height } = share.getBoundingClientRect();
    const what = { url: share.dataset.teilen, titel: share.dataset.titel || document.title };
    if (kann('teilen')) ruf('teilen', { ...what, x, y, width, height }).catch(() => {});
    else navigator.share({ url: what.url, title: what.titel }).catch(() => {});
    return;
  }
  const stage = e.target.closest('[data-buehne]');
  if (stage && kann('buehne') && !e.metaKey && !e.ctrlKey) {
    e.preventDefault();
    ruf('buehne', { url: new URL(stage.href).pathname, stichworte: stage.dataset.buehne }).catch(() => { location.href = stage.href; });
    return;
  }
  const touch = e.target.closest('[data-anmelden]');
  if (touch) {
    touch.disabled = true;
    const out = await ruf('anmelden', { ziel: touch.dataset.anmelden }).catch(() => null);
    touch.disabled = false;
    if (out?.pfad) location.href = out.pfad;
    return;
  }
  const mic = e.target.closest('[data-diktat]');
  if (mic) dictate(mic);
});

// ---------------------------------------------------------------- Diktat
let speaking = null;
async function dictate(button) {
  if (speaking) return void ruf('diktat', { an: false }).catch(() => {});
  const field = button.closest('form')?.elements[button.dataset.diktat] || document.getElementById(button.dataset.diktat);
  if (!field) return;
  const before = field.value.trim();
  const label = button.querySelector('span') || button;
  const text = label.textContent;
  speaking = field;
  button.classList.add('spricht');
  label.textContent = button.dataset.fertig;
  const put = (spoken) => {
    field.value = [before, spoken].filter(Boolean).join(before ? '\n' : '');
    field.scrollTop = field.scrollHeight;
  };
  hoere('diktat', (msg) => put(msg.text));
  let error = '';
  try {
    const out = await ruf('diktat', { an: true, sprache: document.documentElement.lang });
    put(out?.text || '');
  } catch (err) {
    error = err?.message || String(err);
  }
  speaking = null;
  button.classList.remove('spricht');
  label.textContent = text;
  if (error) window.cockpit?.toast({ title: button.dataset.fehler, text: error });
  field.dispatchEvent(new Event('input', { bubbles: true }));
  field.focus();
}
