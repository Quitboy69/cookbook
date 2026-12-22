// Workflows je Firma: Ausloeser -> Bedingung -> Schritte (wie ein kleines n8n, aber eingebaut).
import { all, get, insertRow, run } from '../db.js';
import { formatDateDE } from '../lib/dates.js';
import { german, labels } from '../lib/i18n.js';
import { assertPublicUrl } from '../lib/safe-fetch.js';
import { getSettings } from '../settings.js';
import { aiEnabled, generate } from './ai.js';
import { forwardEvent, logExecution } from './automations.js';
import { INQUIRY_CATEGORIES, categorize } from './inquiries.js';
import { mailConfigured, notifyAdmin, sendMail, telegramConfigured } from './notify.js';
import { createTask } from './tasks.js';

export const EVENTS = labels({
  anfrage: { label: 'Neue Anfrage', icon: '📨', sub: 'Formular / Webhook' },
  buchung: { label: 'Neue Buchung', icon: '📅', sub: 'Online-Termin' },
  storno: { label: 'Termin storniert', icon: '❌', sub: 'Absage' },
});

export const ACTIONS = labels({
  mail_kunde: { label: 'E-Mail an die Person', icon: '💬', sub: 'Antwort senden' },
  mail_betrieb: { label: 'E-Mail an den Betrieb', icon: '✉️', sub: 'Info senden' },
  aufgabe: { label: 'Aufgabe anlegen', icon: '✅', sub: 'Ticket' },
  telegram: { label: 'Nachricht an mich', icon: '🔔', sub: 'Telegram' },
  webhook: { label: 'An anderes System', icon: '🌐', sub: 'HTTP Request' },
});

export const PLACEHOLDERS = '{name} {nachricht} {kategorie} {termin} {leistung} {firma} {telefon} {email}';

const DEFAULT_TEXT = german({
  mail_kunde: 'Hallo {name},\n\nvielen Dank für Ihre Nachricht. Wir melden uns so schnell wie möglich.\n\n{firma}',
  mail_betrieb: 'Neu von {name} ({telefon} {email}):\n{nachricht}{leistung} {termin}',
  aufgabe: '{name} zurückmelden',
  telegram: '{firma}: {name} – {nachricht}{leistung} {termin}',
  webhook: '',
});

export const PRESETS = labels([
  { name: 'Notfall sofort melden', event: 'anfrage', cond_urgent: 1, steps: [
    { type: 'telegram', text: '🚨 {firma}: Notfall von {name} ({telefon}) – {nachricht}' },
    { type: 'aufgabe', text: 'NOTFALL: {name} sofort zurückrufen ({telefon})' },
    { type: 'mail_kunde', text: 'Hallo {name},\n\nwir haben Ihre dringende Nachricht erhalten und rufen Sie so schnell wie möglich zurück.\n\n{firma}' } ] },
  { name: 'Angebotsanfrage nachfassen', event: 'anfrage', cond_category: 'angebot', steps: [
    { type: 'mail_kunde', text: 'Hallo {name},\n\ndanke für Ihre Anfrage. Für ein genaues Angebot helfen uns Fotos, Maße und Ihr Wunschtermin – einfach auf diese E-Mail antworten.\n\n{firma}' },
    { type: 'aufgabe', text: 'Angebot für {name} erstellen' } ] },
  { name: 'Neue Buchung melden', event: 'buchung', steps: [{ type: 'telegram', text: '📅 {firma}: {name} hat {leistung} am {termin} gebucht' }] },
  { name: 'Storno: Platz neu vergeben', event: 'storno', steps: [
    { type: 'mail_betrieb', text: '{name} hat den Termin {termin} ({leistung}) abgesagt. Der Platz ist wieder frei.' },
    { type: 'aufgabe', text: 'Freien Termin {termin} neu vergeben' } ] },
  { name: 'Reklamation ist Chefsache', event: 'anfrage', cond_category: 'reklamation', steps: [
    { type: 'mail_betrieb', text: 'REKLAMATION von {name} ({telefon} {email}):\n{nachricht}\n\nBitte heute noch persönlich melden.' },
    { type: 'aufgabe', text: 'Reklamation {name}: persönlich anrufen' } ] },
]);

/** Eingaben pruefen und vereinheitlichen. Wirft Error mit verstaendlichem Text. */
export function normalizeRule(input) {
  const event = EVENTS[input.event] ? input.event : 'anfrage';
  const steps = (Array.isArray(input.steps) ? input.steps : [])
    .filter((s) => s && ACTIONS[s.type])
    .slice(0, 6)
    .map((s) => ({ type: s.type, text: String(s.text || '').trim().slice(0, 2000) || DEFAULT_TEXT[s.type] }));
  if (!steps.length) throw new Error('Mindestens einen Schritt wählen.');
  for (const s of steps) if (s.type === 'webhook' && !/^https:\/\/[^\s"'<>]+$/i.test(s.text)) throw new Error('„An anderes System“ braucht eine https-Adresse.');
  return {
    name: String(input.name || '').trim().slice(0, 80) || EVENTS[event].label,
    event,
    cond_category: event === 'anfrage' && INQUIRY_CATEGORIES[input.cond_category] ? input.cond_category : null,
    cond_urgent: event === 'anfrage' && (input.cond_urgent === true || input.cond_urgent === 1 || input.cond_urgent === '1') ? 1 : 0,
    cond_keyword: String(input.cond_keyword || '').trim().toLowerCase().slice(0, 60) || null,
    steps,
  };
}

const row = (r) => (r ? { ...r, steps: JSON.parse(r.steps_json || '[]') } : null);
export const listRules = (clientId) => all('SELECT * FROM rules WHERE client_id = ? ORDER BY id', clientId).map(row);
export const getRule = (id) => row(get('SELECT * FROM rules WHERE id = ?', id));

export function saveRule(clientId, input, { id = null, active = 1 } = {}) {
  const r = normalizeRule(input);
  const data = [r.name, r.event, r.cond_category, r.cond_urgent, r.cond_keyword, JSON.stringify(r.steps)];
  if (id) {
    run('UPDATE rules SET name = ?, event = ?, cond_category = ?, cond_urgent = ?, cond_keyword = ?, steps_json = ? WHERE id = ? AND client_id = ?', ...data, id, clientId);
    return id;
  }
  return insertRow('rules', { client_id: clientId, name: r.name, event: r.event, cond_category: r.cond_category, cond_urgent: r.cond_urgent, cond_keyword: r.cond_keyword, steps_json: JSON.stringify(r.steps), active: active ? 1 : 0 });
}

export function conditionLabel(r) {
  const parts = [];
  if (r.cond_urgent) parts.push('dringend');
  if (r.cond_category) parts.push(INQUIRY_CATEGORIES[r.cond_category].label);
  if (r.cond_keyword) parts.push(`„${r.cond_keyword}“`);
  return parts.join(' + ');
}

function matches(r, d) {
  if (r.cond_urgent && !d.urgent) return false;
  if (r.cond_category && d.category !== r.cond_category) return false;
  if (r.cond_keyword && !`${d.message || ''} ${d.service || ''}`.toLowerCase().includes(r.cond_keyword)) return false;
  return true;
}

function fill(text, client, d) {
  const v = {
    name: d.name || '', nachricht: d.message || '', kategorie: INQUIRY_CATEGORIES[d.category]?.label || '', firma: client.name,
    termin: d.date ? `${formatDateDE(d.date)} ${d.start || ''}`.trim() : '', leistung: d.service || '', telefon: d.phone || '', email: d.email || '',
  };
  return String(text).replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)).replace(/[ \t]+\n/g, '\n').trim();
}

const MARK = '[Probelauf] ';

function mailNote(sent) {
  if (sent) return '';
  if (mailConfigured()) throw new Error('E-Mail konnte nicht gesendet werden (Details im Protokoll)');
  return labels('E-Mail nicht verbunden → nur im Protokoll');
}

/**
 * Einen Schritt ausfuehren. Rueckgabe '' = wirklich erledigt, sonst ein Hinweis
 * (z. B. Verbindung fehlt). Echte Fehler werden geworfen.
 */
async function runStep(step, r, client, event, d, manual) {
  const text = fill(step.text, client, d);
  const mark = manual ? MARK : '';
  if (step.type === 'mail_kunde') {
    if (manual) return '';
    if (!d.email) return labels('Keine E-Mail-Adresse angegeben → keine Antwort gesendet');
    return mailNote(await sendMail({ to: d.email, subject: `Nachricht von ${client.name}`, text, replyTo: client.notify_email || client.email || undefined }));
  }
  if (step.type === 'mail_betrieb') {
    const to = manual ? getSettings().agency_email : client.notify_email || client.email;
    if (!to) {
      if (manual) return '';
      throw new Error('beim Betrieb ist keine E-Mail-Adresse hinterlegt');
    }
    return mailNote(await sendMail({ to, subject: `${mark}${client.name}: ${r.name}`, text }));
  }
  if (step.type === 'aufgabe') {
    createTask({ clientId: client.id, area: 'automation', title: `${mark}${text}`, details: d.message || '', priority: d.urgent ? 'hoch' : 'normal' });
    return '';
  }
  if (step.type === 'telegram') {
    if (telegramConfigured()) {
      if (!(await notifyAdmin(`${mark}${text}`))) throw new Error('Telegram hat die Nachricht nicht angenommen');
      return '';
    }
    // Ohne Telegram geht nichts verloren: erst E-Mail an dich, sonst Aufgabe im Cockpit.
    const me = getSettings().agency_email;
    if (mailConfigured() && me) {
      if (!(await sendMail({ to: me, subject: `${mark}${client.name}: ${r.name}`, text }))) throw new Error('E-Mail an dich konnte nicht gesendet werden');
      return labels('Telegram nicht verbunden → E-Mail an dich');
    }
    if (!r.steps.some((s) => s.type === 'aufgabe')) {
      createTask({ clientId: client.id, area: 'automation', title: `${mark}🔔 ${text}`, details: d.message || '', priority: 'hoch' });
    }
    return labels('Telegram nicht verbunden → als Aufgabe im Cockpit');
  }
  if (step.type === 'webhook') {
    if (!(await forwardEvent(client, event, { ...d, workflow: r.name, test: manual }, step.text))) throw new Error('Adresse nicht erreichbar');
    return '';
  }
  return '';
}

/**
 * Alle passenden aktiven Workflows einer Firma ausfuehren. Wirft nie: Jeder Schritt laeuft fuer sich,
 * Fehler (\u2716) und Hinweise (\u26A0) landen im Ausfuehrungsverlauf.
 */
export async function runRules(client, event, data, { only = null } = {}) {
  let rules = [];
  try {
    rules = only ? [only] : listRules(client.id).filter((r) => r.active && r.event === event && matches(r, data));
  } catch (err) {
    console.error('[workflows]', err?.message || err);
    return 0;
  }
  for (const r of rules) {
    const t0 = performance.now();
    const notes = [];
    const errors = [];
    for (const step of r.steps) {
      try {
        const note = await runStep(step, r, client, event, data, !!only);
        if (note && !notes.includes(note)) notes.push(note);
      } catch (err) {
        errors.push(`${ACTIONS[step.type]?.label || step.type}: ${String(err?.message || err).slice(0, 120)}`);
      }
    }
    const tail = errors.length ? ` \u2716 ${errors.join(' · ')}` : notes.length ? ` \u26A0 ${notes.join(' · ')}` : '';
    logExecution('regel', only ? 'manuell' : event, errors.length ? 'fehler' : 'ok', performance.now() - t0, `#${r.id} ${r.name}${tail}`.slice(0, 500), client.id);
  }
  return rules.length;
}

export const sampleData = (r) => ({
  name: 'Max Muster', email: '', phone: '0664 0000000', message: `Probelauf${r.cond_keyword ? ` (${r.cond_keyword})` : ''}: Bitte um Rückruf.`,
  category: r.cond_category || 'frage', urgent: !!r.cond_urgent, service: 'Beispiel-Leistung', date: new Date().toISOString().slice(0, 10), start: '10:00',
});

const SHORT = labels({ mail_kunde: 'Antwort', mail_betrieb: 'Betrieb informieren', aufgabe: 'Aufgabe', telegram: 'Meldung', webhook: 'Weiterleiten' });

/** Aus einem Satz einen Workflow-Entwurf bauen – ohne KI per Stichwort-Logik. */
export function draftFromText(text) {
  const t = String(text || '').toLowerCase();
  const event = /storn|absag/.test(t) ? 'storno' : /buch|reservier/.test(t) && !/anfrage|formular|nachricht/.test(t) ? 'buchung' : 'anfrage';
  // "sofort" beschreibt im Auftrag meist das Tempo der Aktion ("mir sofort Bescheid geben"), nicht einen Notfall.
  const cat = categorize(t.replace(/sofort/g, ' '));
  const types = [];
  if (/bestätig|antwort|zurückschreib|kunde[^.]*mail|mail[^.]*kunde/.test(t)) types.push('mail_kunde');
  if (/betrieb|chef|inhaber|büro/.test(t)) types.push('mail_betrieb');
  if (/aufgabe|ticket|to-?do|erinner|rückruf|anrufen/.test(t)) types.push('aufgabe');
  if (/telegram|handy|mir |mich|benachricht|sofort/.test(t)) types.push('telegram');
  const url = String(text || '').match(/https:\/\/[^\s"'<>]+/)?.[0];
  const steps = (types.length ? types : ['telegram', 'aufgabe']).map((type) => ({ type, text: DEFAULT_TEXT[type] }));
  if (url) steps.push({ type: 'webhook', text: url });
  const urgent = event === 'anfrage' && cat.urgent;
  const category = event === 'anfrage' && !urgent && cat.category !== 'frage' ? cat.category : '';
  const head = urgent ? 'Notfall' : category ? INQUIRY_CATEGORIES[category].label : EVENTS[event].label;
  return normalizeRule({ name: `${head}: ${steps.map((x) => SHORT[x.type]).join(' + ')}`.slice(0, 60), event, steps, cond_urgent: urgent, cond_category: category });
}

/** KI-Assistent: baut den Entwurf mit Gemini, faellt sonst auf die Stichwort-Logik zurueck. */
export async function draftRule(text, client) {
  if (aiEnabled()) {
    try {
      const out = await generate({
        system: `Du baust Automations-Workflows für lokale Betriebe. Antworte NUR mit JSON:
{"name":"kurzer Titel","event":"${Object.keys(EVENTS).join('|')}","cond_category":"${Object.keys(INQUIRY_CATEGORIES).join('|')} oder leer","cond_urgent":false,"cond_keyword":"Stichwort oder leer","steps":[{"type":"${Object.keys(ACTIONS).join('|')}","text":"Text"}]}
Bedeutung der Schritte: ${Object.entries(ACTIONS).map(([k, a]) => `${k}=${a.label}`).join(', ')}. Bei webhook ist text eine https-Adresse.
Texte auf Deutsch, Sie-Form, freundlich, kurz. Platzhalter: ${PLACEHOLDERS}. Höchstens 4 Schritte. Keine Preise oder Zusagen erfinden.`,
        prompt: `Betrieb: ${client.name} (${client.category || 'Dienstleister'})\nGewünschter Ablauf: ${String(text).slice(0, 600)}`,
        temperature: 0.3, maxOutputTokens: 900, timeoutMs: 25000,
      });
      return { rule: normalizeRule(JSON.parse(out.match(/\{[\s\S]*\}/)[0])), by: 'KI' };
    } catch {
      // unten weiter mit Stichwort-Logik
    }
  }
  return { rule: draftFromText(text), by: 'Stichwort-Logik' };
}
