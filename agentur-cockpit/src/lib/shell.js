// Leitung zum Mac- und Windows-Programm: eine Nachricht je Zeile ueber die Standard-Ein- und -Ausgabe.
//   Cockpit  -> Programm   @cockpit {"typ":"ereignis", …}
//   Programm -> Cockpit    {"typ":"anmelden","id":7}
// Benutzen kann sie nur das Programm, das diesen Server gestartet hat. Ueber das Netz ist sie nicht erreichbar.
import readline from 'node:readline';

export const SHELL = ['mac', 'windows'].includes(process.env.COCKPIT_SHELL) ? process.env.COCKPIT_SHELL : '';

/** Was das Programm kann, z. B. 'lesen' = Text in Fotos erkennen */
const able = new Set();
export const shellCan = (what) => able.has(what);
export function setShellAbilities(list) {
  able.clear();
  for (const what of Array.isArray(list) ? list : []) able.add(String(what));
}

const handlers = new Map();
const waiting = new Map();
let nextId = 1;

export function tellShell(typ, data = {}) {
  if (SHELL) process.stdout.write(`@cockpit ${JSON.stringify({ typ, ...data })}\n`);
}

/** Auf eine Nachricht reagieren. Hat sie eine Nummer, geht die Rueckgabe als Antwort zurueck. */
export const onShell = (typ, fn) => handlers.set(typ, fn);

/** Das Programm etwas fragen (z. B. die KI des Macs) und auf die Antwort warten. */
export function askShell(typ, data = {}, ms = 30_000) {
  if (!SHELL) return Promise.reject(new Error('Kein Programm verbunden'));
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { waiting.delete(id); reject(new Error('Keine Antwort vom Programm')); }, ms);
    waiting.set(id, (msg) => {
      clearTimeout(timer);
      waiting.delete(id);
      if (msg.fehler) reject(new Error(String(msg.fehler)));
      else resolve(msg);
    });
    tellShell(typ, { ...data, id });
  });
}

export async function receive(line) {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }
  if (msg.typ === 'antwort') return waiting.get(msg.id)?.(msg);
  const fn = handlers.get(msg.typ);
  if (!fn) return;
  try {
    const out = await fn(msg);
    if (msg.id) tellShell('antwort', { ...out, id: msg.id });
  } catch (err) {
    if (msg.id) tellShell('antwort', { id: msg.id, fehler: err?.message || String(err) });
  }
}

/** Mithoeren. Endet das Programm, schliesst sich die Leitung, und auch der Server hoert auf. */
export function listenToShell(input = process.stdin, onEnd = () => process.exit(0)) {
  const lines = readline.createInterface({ input, crlfDelay: Infinity });
  lines.on('line', receive);
  lines.on('close', onEnd);
  return lines;
}
