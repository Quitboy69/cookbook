// Anfragen-Automation: Kontaktformular -> Kategorie -> Eingangsbestaetigung -> Uebersicht -> Antwortentwurf.
import { REAL_CLIENTS, all, get, insertRow, logEvent, run } from '../db.js';
import { labels } from '../lib/i18n.js';
import { sourceLabel } from '../lib/sources.js';
import { publish } from '../lib/live.js';
import { getSettings } from '../settings.js';
import { aiEnabled, generate } from './ai.js';
import { notifyAdmin, sendMail } from './notify.js';

export const INQUIRY_STATUS = labels({ neu: 'Neu', in_arbeit: 'In Bearbeitung', erledigt: 'Erledigt' });

/** Kategorien mit Stichwoertern – funktioniert ohne KI. */
export const INQUIRY_CATEGORIES = labels({
  notfall: { label: 'Notfall / dringend', words: ['notfall', 'dringend', 'sofort', 'heute noch', 'kaputt', 'ausgefallen', 'wasserschaden', 'rohrbruch', 'kein strom', 'stromausfall', 'brennt', 'eilig'] },
  termin: { label: 'Terminwunsch', words: ['termin', 'wann', 'zeit', 'vorbeikommen', 'besichtigung', 'buchen', 'reservier'] },
  angebot: { label: 'Angebot / Preis', words: ['angebot', 'preis', 'kosten', 'kostet', 'kostenvoranschlag', 'was kostet', 'budget', 'offerte'] },
  reklamation: { label: 'Reklamation', words: ['reklamation', 'beschwerde', 'unzufrieden', 'mangel', 'fehler', 'garantie', 'gewährleistung', 'nicht funktioniert'] },
  rechnung: { label: 'Rechnung / Zahlung', words: ['rechnung', 'zahlung', 'überweisung', 'mahnung', 'bezahlt'] },
  job: { label: 'Bewerbung', words: ['bewerbung', 'job', 'stelle', 'lehrstelle', 'praktikum', 'mitarbeit'] },
  frage: { label: 'Allgemeine Frage', words: [] },
});

export function categorize(message) {
  const text = String(message || '').toLowerCase();
  let best = 'frage';
  let bestHits = 0;
  for (const [key, cat] of Object.entries(INQUIRY_CATEGORIES)) {
    const hits = cat.words.filter((w) => text.includes(w)).length;
    if (hits > bestHits) {
      best = key;
      bestHits = hits;
    }
  }
  return { category: best, urgent: best === 'notfall' };
}

export function templateReply(client, inquiry) {
  const first = String(inquiry.name || '').split(/\s+/)[0];
  const lines = {
    notfall: 'vielen Dank für Ihre Nachricht. Wir haben Ihr Anliegen als dringend markiert und melden uns so schnell wie möglich telefonisch bei Ihnen.',
    termin: 'vielen Dank für Ihre Terminanfrage. Gerne schlagen wir Ihnen einen passenden Termin vor – welche Tage und Uhrzeiten passen Ihnen am besten?',
    angebot: 'vielen Dank für Ihr Interesse. Damit wir Ihnen ein genaues Angebot machen können, benötigen wir noch ein paar Details (z. B. Umfang, Fotos, gewünschter Zeitraum).',
    reklamation: 'vielen Dank, dass Sie uns Bescheid geben. Es tut uns leid, dass nicht alles gepasst hat. Wir kümmern uns darum und melden uns kurzfristig bei Ihnen.',
    rechnung: 'vielen Dank für Ihre Nachricht zur Rechnung. Wir prüfen das und melden uns umgehend.',
    job: 'vielen Dank für Ihr Interesse an einer Mitarbeit bei uns. Wir sehen uns Ihre Nachricht in Ruhe an und melden uns.',
    frage: 'vielen Dank für Ihre Nachricht. Wir melden uns so schnell wie möglich bei Ihnen.',
  };
  return `Hallo ${first || ''},\n\n${lines[inquiry.category] || lines.frage}\n\nFreundliche Grüße\n${client.contact_person || client.name}${client.phone ? `\nTel. ${client.phone}` : ''}`;
}

async function aiReply(client, inquiry) {
  // An die KI geht nur der Nachrichtentext, kein Name/Telefon/E-Mail.
  const text = await generate({
    system:
      'Du schreibst kurze, freundliche Antwortentwürfe (Deutsch, Sie-Form, max. 90 Wörter) für einen lokalen Betrieb. Keine Preise oder Termine erfinden. Beginne mit "Hallo," und ende mit "Freundliche Grüße".',
    prompt: `Betrieb: ${client.name} (${client.category || 'Dienstleister'})\nKategorie: ${INQUIRY_CATEGORIES[inquiry.category]?.label}\nNachricht des Kunden:\n"""${String(inquiry.message).slice(0, 1500)}"""`,
    temperature: 0.4,
    maxOutputTokens: 400,
    timeoutMs: 20000,
  });
  return `${text.trim()}\n${client.contact_person || client.name}`;
}

/** Fehler mit Text fuer die Person, die das Formular ausgefuellt hat. */
export class InquiryError extends Error {}

/** Eingaben pruefen und vereinheitlichen (wirft InquiryError mit verstaendlichem Text). */
export function validateInquiry(input) {
  const name = String(input.name || '').trim().slice(0, 120);
  const message = String(input.message || input.nachricht || '').trim().slice(0, 4000);
  const email = String(input.email || '').trim().slice(0, 200);
  const phone = String(input.phone || input.telefon || '').trim().slice(0, 60);
  if (!name || message.length < 5) throw new InquiryError('Bitte Name und Nachricht angeben.');
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new InquiryError('E-Mail-Adresse ungültig.');
  if (!email && !phone) throw new InquiryError('Bitte E-Mail oder Telefon angeben, damit der Betrieb antworten kann.');
  return { name, message, email, phone };
}

/** Neue Anfrage verarbeiten (Formular, Website, Webhook). */
export async function receiveInquiry(client, input, { source = 'formular', autoAnswer = null } = {}) {
  const { name, message, email, phone } = validateInquiry(input);

  const { category, urgent } = categorize(message);
  const inquiry = { name, email, phone, message, category, urgent };
  let draft = templateReply(client, inquiry);
  if (aiEnabled()) {
    try {
      draft = await aiReply(client, inquiry);
    } catch {
      // Vorlage reicht
    }
  }
  const id = insertRow('inquiries', {
    client_id: client.id,
    name,
    email: email || null,
    phone: phone || null,
    message,
    category,
    urgent: urgent ? 1 : 0,
    source,
    reply_draft: draft,
  });
  const label = INQUIRY_CATEGORIES[category].label;
  logEvent('anfrage', `${client.name}: neue Anfrage (${label}) · ${sourceLabel(source)}`, { clientId: client.id });
  publish('anfrage', { clientId: client.id, name: client.name, category: client.category || '', city: client.city || '', color: client.brand_color, topic: label, urgent });

  // 1) Eingangsbestaetigung an den Absender
  if (email) {
    await sendMail({
      to: email,
      subject: `Ihre Anfrage bei ${client.name}`,
      text: `Hallo ${name},\n\nvielen Dank für Ihre Nachricht – sie ist bei uns angekommen. Wir melden uns so schnell wie möglich${urgent ? ' (als dringend markiert)' : ''}.${autoAnswer ? `\n\nVorab eine schnelle Antwort unseres Assistenten:\n${autoAnswer}` : ''}\n\nIhre Nachricht:\n${message}\n\nFreundliche Grüße\n${client.name}${client.phone ? `\nTel. ${client.phone}` : ''}`,
      replyTo: client.notify_email || client.email || undefined,
    });
  }
  // 2) Uebersicht + Antwortentwurf an den Betrieb
  const to = client.notify_email || client.email;
  if (to) {
    await sendMail({
      to,
      subject: `${urgent ? '‼ DRINGEND: ' : ''}Neue Anfrage (${label}) von ${name}`,
      text: `Neue Anfrage (${sourceLabel(source)}):\n\nName: ${name}\nE-Mail: ${email || '–'}\nTelefon: ${phone || '–'}\nKategorie: ${label}\n\nNachricht:\n${message}\n\n--- Antwortvorschlag (zum Kopieren) ---\n${draft}\n`,
      replyTo: email || undefined,
    });
  }
  // 3) Kurz an dich
  notifyAdmin(`📨 ${client.name}: neue Anfrage (${label})${urgent ? ' – DRINGEND' : ''}`).catch(() => {});
  return id;
}

export function inquiryCounts() {
  return get(`SELECT SUM(status = 'neu') AS neu, SUM(status = 'in_arbeit') AS in_arbeit, SUM(urgent = 1 AND status != 'erledigt') AS dringend FROM inquiries WHERE client_id IN ${REAL_CLIENTS}`);
}

export function listInquiries({ clientId = null, status = '' } = {}) {
  const where = [];
  const params = [];
  if (clientId) {
    where.push('i.client_id = ?');
    params.push(clientId);
  } else where.push(`i.client_id IN ${REAL_CLIENTS}`);
  if (status) {
    where.push('i.status = ?');
    params.push(status);
  }
  return all(
    `SELECT i.*, c.name AS client_name FROM inquiries i JOIN clients c ON c.id = i.client_id
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY (i.status = 'erledigt'), i.urgent DESC, i.id DESC LIMIT 300`,
    ...params,
  );
}

/** DSGVO: alte Anfragen anonymisieren (gleiche Frist wie Buchungen). */
export function anonymizeOldInquiries(retentionDays = getSettings().retention_days) {
  const days = Math.max(30, Number(retentionDays) || 180);
  return run(
    `UPDATE inquiries SET name = 'anonymisiert', email = NULL, phone = NULL, message = '(anonymisiert)', reply_draft = NULL, anonymized = 1
     WHERE anonymized = 0 AND created_at < datetime('now', ?)`,
    `-${days} days`,
  ).changes;
}
