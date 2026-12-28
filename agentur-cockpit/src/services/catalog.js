import { all, get, insertRow, logEvent, run, tx } from '../db.js';
import { addDays, addMonths, formatDateDE, today } from '../lib/dates.js';
import { randomToken } from '../lib/auth.js';
import { money } from '../lib/html.js';
import { german, labels, t } from '../lib/i18n.js';
import { getSettings } from '../settings.js';
import { nextInvoiceNumber } from './billing.js';
import { adoptDemo, convertLead } from './clients.js';

/** Geschaeftsbereiche der Agentur (aus dem Businessplan). */
export const AREAS = labels({
  buchung: 'Terminbuchung & Buchungsbot',
  automation: 'KI & Automatisierung',
  website: 'Websites',
  social: 'Social Media',
  it: 'IT-Service',
  sonstiges: 'Sonstiges',
});

export const BILLING = labels({ monatlich: 'pro Monat', einmalig: 'einmalig', stunde: 'pro Stunde' });

/**
 * Startkatalog. Alles ist unter "Leistungen & Preise" frei aenderbar.
 * [Bereich, Name, Abrechnung, Preis, Text fuer Angebote und Website, Beitraege pro Monat, Notiz nur fuer die Agentur]
 */
export const DEFAULT_PRODUCTS = german([
  ['buchung', 'Online-Terminbuchung + Buchungsbot', 'monatlich', 4900, labels('Buchungsseite, Assistent für Ihre Website, Bestätigungen, Erinnerungen, Warteliste mit Lücken-Retter und Kalender-Abo. Hosting und Betreuung inklusive.')],
  ['buchung', 'Terminverwaltung Basis', 'monatlich', 3900, labels('Online-Buchung ohne Website-Assistent, gedacht für kleine Betriebe.')],
  ['automation', 'KI-Chatbot für die Website', 'einmalig', 45000, 'Beantwortet Fragen Ihrer Kundschaft rund um die Uhr: Öffnungszeiten, Preise, häufige Fragen.', null, labels('Übliche Spanne: 300–600 €')],
  ['automation', 'Automatisierungssystem (Anfragen → CRM)', 'einmalig', 99000, 'Kontaktformular mit automatischer Einordnung, Eingangsbestätigung, Übersicht und Antwortentwurf für jede Anfrage.', null, labels('Übliche Spanne: 500–1.500 €')],
  ['automation', 'Größeres Automatisierungsprojekt', 'einmalig', 225000, 'Individuelle Abläufe, zum Beispiel für Angebote, Rechnungen oder E-Mail-Antworten.', null, labels('Übliche Spanne: 1.500–3.000 €')],
  ['automation', 'Monatliche Betreuung Automationen', 'monatlich', 9900, 'Überwachung, Anpassungen und Support.', null, labels('Übliche Spanne: 50–200 € pro Monat')],
  ['website', 'Professionelle Website', 'einmalig', 79900, labels('Modernes Design, für Handys optimiert, mit Kontaktformular, Karte und Suchmaschinen-Grundlagen. Impressum und Datenschutzerklärung geben Sie vor der Veröffentlichung frei.')],
  ['website', 'Website im Abo (inkl. Hosting & Wartung)', 'monatlich', 7900, 'Website, Hosting und laufende Änderungen in einem Monatspreis, ohne Einmalkosten.', null, labels('Passt gut, wenn beim Betrieb kein Startkapital da ist.')],
  ['website', 'Website-Wartung', 'monatlich', 4900, 'Updates, kleine Änderungen und Sicherheit.', null, labels('Übliche Spanne: 49–99 € pro Monat')],
  ['social', 'Social Media Basic', 'monatlich', 29900, 'Content-Planung, 8 Beiträge pro Monat, Veröffentlichung.', 8],
  ['social', 'Social Media Standard', 'monatlich', 59900, '12 Beiträge und 4 kurze Videos pro Monat, Videobearbeitung, Planung.', 16],
  ['social', 'Social Media Premium', 'monatlich', 99900, '20 Beiträge und 8 kurze Videos pro Monat, Aufnahmen vor Ort, Auswertung.', 28],
  ['it', 'Microsoft 365 & E-Mail einrichten', 'einmalig', 24900, labels('Konten, Postfächer, Domains, Geräte verbinden.')],
  ['it', 'Backup-Lösung einrichten', 'einmalig', 19900, labels('Automatische Sicherung in der Cloud und vor Ort, Wiederherstellung getestet.')],
  ['it', 'IT-Betreuung', 'monatlich', 7900, labels('Ansprechpartner für Computer, Software, Cloud-Speicher und kleines Firmennetzwerk.')],
  ['it', 'IT-Einsatz nach Aufwand', 'stunde', 4900, 'Einrichtung von Computern, Software und Netzwerken.', null, labels('Nur anbieten, was du sicher beherrschst.')],
]);
/** Fruehere Starttexte enthielten interne Hinweise ("Spanne laut Plan"), die so auch in Angeboten standen. */
const OLD_TEXTS = german({
  'Buchungsseite, Website-Widget mit Assistent, Bestätigungen, Erinnerungen, Kalender-Abo. Inkl. Hosting & Betreuung.': 0,
  'Online-Buchung ohne Website-Assistent – Einstieg für kleine Betriebe.': 1,
  'Beantwortet Kundenfragen rund um die Uhr (Öffnungszeiten, Preise, FAQ). Spanne laut Plan: 300–600 €.': 2,
  'Kontaktformular → automatische Kategorie → Eingangsbestätigung → Übersicht für den Betrieb → Antwortentwurf. Spanne: 500–1.500 €.': 3,
  'Individuelle Abläufe (z. B. Angebote, Rechnungen, E-Mail-Antworten). Spanne: 1.500–3.000 €.': 4,
  'Überwachung, Anpassungen, Support. Spanne: 50–200 € pro Monat.': 5,
  'Modernes Design, mobil optimiert, Kontaktformular, Google-Maps-Karte, SEO-Grundlagen, Impressum & Datenschutz (Inhalte vom Kunden geprüft).': 6,
  'Ohne Einmalkosten: Website + Hosting + Änderungen. Ideal ohne Startkapital beim Kunden.': 7,
  'Updates, kleine Änderungen, Sicherheit. Spanne: 49–99 € pro Monat.': 8,
  '12 Beiträge + 4 Reels/TikToks pro Monat, Videobearbeitung, Planung.': 10,
  '20 Beiträge + 8 Reels/TikToks pro Monat, Shootings, Auswertung.': 11,
  'Automatische Sicherung (Cloud + lokal), Wiederherstellung getestet.': 13,
  'Einrichtung von Computern, Software und Netzwerken. Nur Leistungen, die du sicher beherrschst!': 15,
});
/** Text einer Position ohne interne Hinweise – auch in Angeboten und Rechnungen von frueher. */
export const publicText = (text) => (text in OLD_TEXTS ? DEFAULT_PRODUCTS[OLD_TEXTS[text]][4] : text || '');

let textsChecked = false;
export function ensureDefaultProducts() {
  if (get('SELECT COUNT(*) n FROM products').n > 0) {
    if (!textsChecked) for (const [old, i] of Object.entries(OLD_TEXTS)) run('UPDATE products SET description = ?, hint = ? WHERE description = ?', DEFAULT_PRODUCTS[i][4], DEFAULT_PRODUCTS[i][6] || null, old);
    textsChecked = true;
    return;
  }
  DEFAULT_PRODUCTS.forEach(([area, name, billing, price, description, quota, hint], i) => {
    insertRow('products', { area, name, billing, price_cents: price, description, quota: quota ?? null, hint: hint || null, sort: i });
  });
}

export function products({ onlyActive = false } = {}) {
  ensureDefaultProducts();
  return all(`SELECT * FROM products ${onlyActive ? 'WHERE active = 1' : ''} ORDER BY sort, id`);
}

export function priceLabel(p) {
  return `${money(p.price_cents)} ${t(BILLING[p.billing] || '')}`.trim();
}

// ---------- Kunden-Zusatzwerte (Website-Einstellungen, Social-Plan, ...) ----------

export function clientMeta(clientId) {
  return Object.fromEntries(all('SELECT key, value FROM client_meta WHERE client_id = ?', clientId).map((r) => [r.key, r.value]));
}

export function setClientMeta(clientId, values) {
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) continue;
    run(
      'INSERT INTO client_meta (client_id, key, value) VALUES (?, ?, ?) ON CONFLICT(client_id, key) DO UPDATE SET value = excluded.value',
      clientId,
      key,
      value === null ? null : String(value),
    );
  }
}

// ---------- Gebuchte Zusatzleistungen ----------

export function clientItems(clientId) {
  return all('SELECT * FROM client_items WHERE client_id = ? ORDER BY id', clientId);
}

/** Monatliche Zusatzleistung buchen: erhoeht den Monatspreis des Kunden. */
export function addMonthlyItem(clientId, { productId = null, area = 'sonstiges', name, priceCents, quota = null, quoteId = null }) {
  return tx(() => {
    insertRow('client_items', { client_id: clientId, product_id: productId, area, name, price_cents: priceCents, quota, quote_id: quoteId, started_at: today() });
    run("UPDATE clients SET monthly_price_cents = monthly_price_cents + ?, updated_at = datetime('now') WHERE id = ?", priceCents, clientId);
  });
}

export function removeMonthlyItem(clientId, itemId) {
  return tx(() => {
    const item = get('SELECT * FROM client_items WHERE id = ? AND client_id = ?', itemId, clientId);
    if (!item) return null;
    run('DELETE FROM client_items WHERE id = ?', itemId);
    run("UPDATE clients SET monthly_price_cents = MAX(0, monthly_price_cents - ?), updated_at = datetime('now') WHERE id = ?", item.price_cents, clientId);
    return item;
  });
}

/** Social-Media-Kontingent (Beitraege pro Monat) aus den gebuchten Paketen. */
export function socialQuota(clientId) {
  return get("SELECT COALESCE(SUM(quota), 0) AS q FROM client_items WHERE client_id = ? AND area = 'social'", clientId).q;
}

// ---------- Einmal-Rechnungen ----------

const INVOICE_NOTES = labels({ first: 'erster Monat', once: 'einmalig', open: 'offen', paid: 'bezahlt' });
/** Rechnung fuer einmalige Leistungen (veraendert das Abo nicht). */
export function createOneTimeInvoice(clientId, items, { method = 'ueberweisung', date = today(), note = '', open = true, periodTo = null } = {}) {
  const amount = items.reduce((sum, i) => sum + i.price_cents * (i.qty || 1), 0);
  if (amount <= 0) return null;
  return tx(() => {
    const invoiceNo = nextInvoiceNumber(date.slice(0, 4));
    const id = insertRow('payments', {
      client_id: clientId,
      amount_cents: amount,
      paid_at: date,
      period_from: periodTo ? date : null,
      period_to: periodTo,
      method,
      invoice_no: invoiceNo,
      note,
      items_json: JSON.stringify(items),
      open: open ? 1 : 0,
      settled_on: open ? null : date,
    });
    const client = get('SELECT name FROM clients WHERE id = ?', clientId);
    logEvent('rechnung', `${client?.name}: Rechnung ${invoiceNo} über ${money(amount)} · ${periodTo ? INVOICE_NOTES.first : INVOICE_NOTES.once} · ${open ? INVOICE_NOTES.open : INVOICE_NOTES.paid}`, { clientId });
    return id;
  });
}

// ---------- Angebote ----------

export const QUOTE_STATUS = labels({ entwurf: 'Entwurf', gesendet: 'Gesendet', angenommen: 'Angenommen', abgelehnt: 'Abgelehnt' });

export function nextQuoteNumber(year = today().slice(0, 4)) {
  const prefix = `AN-${year}-`;
  const last = get('SELECT number FROM quotes WHERE number LIKE ? ORDER BY number DESC LIMIT 1', `${prefix}%`);
  const n = last ? Number(last.number.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(n).padStart(4, '0')}`;
}

/** Positionen eines Angebots oder einer Rechnung. */
export function quoteItems(row) {
  try {
    return JSON.parse(row.items_json || '[]').map((i) => ({ ...i, description: publicText(i.description) }));
  } catch {
    return [];
  }
}

export function quoteTotals(items) {
  const sum = (billing) => items.filter((i) => i.billing === billing).reduce((s, i) => s + i.price_cents * (i.qty || 1), 0);
  return { once: sum('einmalig') + sum('stunde'), monthly: sum('monatlich') };
}

export function createQuote({ clientId = null, leadId = null, title, intro = '', items = [] }) {
  const s = getSettings();
  return insertRow('quotes', {
    number: nextQuoteNumber(),
    client_id: clientId,
    lead_id: leadId,
    title,
    intro,
    items_json: JSON.stringify(items),
    status: 'entwurf',
    valid_until: addDays(today(s.default_timezone), 30),
  });
}

/**
 * Angebot annehmen: Lead wird (falls noetig) zum Kunden, monatliche Positionen kommen ins Abo,
 * einmalige Positionen werden als Rechnung erstellt.
 * `start` (Unterschrift vor Ort oder online): Das Abo beginnt sofort, der erste Monat steht gleich mit auf der Rechnung.
 */
export function acceptQuote(quoteId, { start = false } = {}) {
  // Alles oder nichts: sonst koennten Pakete bei einem Fehler doppelt ins Abo kommen.
  return tx(() => {
    const q = get('SELECT * FROM quotes WHERE id = ?', quoteId);
    if (!q) throw new Error('Angebot nicht gefunden');
    if (q.status === 'angenommen') return { clientId: q.client_id, invoiceId: null };
    let clientId = q.client_id;
    if (!clientId && q.lead_id) {
      clientId = get('SELECT client_id FROM leads WHERE id = ?', q.lead_id)?.client_id || convertLead(q.lead_id);
    }
    if (!clientId) throw new Error('Angebot hat keinen Empfänger');
    const items = quoteItems(q);
    const monthly = items.filter((x) => x.billing === 'monatlich');
    const client = get('SELECT * FROM clients WHERE id = ?', clientId);
    const fresh = client.status === 'test' && !clientItems(clientId).length && !get('SELECT 1 AS x FROM payments WHERE client_id = ?', clientId);
    // Wer noch nichts bezahlt, startet mit dem Preis aus dem Angebot – nicht mit Startpreis plus Angebot
    if (fresh && (start || !q.client_id || monthly.some((x) => x.area === 'buchung'))) run('UPDATE clients SET monthly_price_cents = 0 WHERE id = ?', clientId);
    for (const i of monthly) {
      addMonthlyItem(clientId, { productId: i.product_id, area: i.area, name: i.name, priceCents: i.price_cents * (i.qty || 1), quota: i.quota ?? null, quoteId });
    }
    const once = items.filter((x) => x.billing !== 'monatlich');
    const now = today(client.timezone);
    const first = start && fresh && monthly.length > 0;
    const billed = first ? [...monthly.map((x) => ({ ...x, billing: 'einmalig', abo: true, name: `${x.name} (erster Monat)` })), ...once] : once;
    const invoiceId = billed.length ? createOneTimeInvoice(clientId, billed, { date: now, note: `zu Angebot ${q.number}`, periodTo: first ? addDays(addMonths(now, 1), -1) : null }) : null;
    if (first) {
      run("UPDATE clients SET status = 'aktiv', paid_until = ?, started_at = ?, updated_at = datetime('now') WHERE id = ?", addDays(now, Number(getSettings().payment_terms_days) || 14), now, clientId);
    }
    run("UPDATE quotes SET status = 'angenommen', client_id = ?, decided_at = datetime('now') WHERE id = ?", clientId, quoteId);
    logEvent('angebot', `Angebot ${q.number} angenommen`, { clientId });
    return { clientId, invoiceId };
  });
}

// ---------- Unterschrift (Vorfuehrung oder Link) ----------

/** Unterschrift als SVG-Pfad: nur Zahlen und M/L/Q, damit nichts anderes auf die Seite kommt. */
export const isSignature = (path) => typeof path === 'string' && path.length >= 20 && path.length <= 40_000 && /^M[MLQ\d ,.-]+$/.test(path);

/** Fester, nicht erratbarer Link, ueber den ein Betrieb das Angebot ansehen und unterschreiben kann. */
export function quoteToken(quoteId) {
  const known = get('SELECT token FROM quotes WHERE id = ?', quoteId)?.token;
  if (known) return known;
  const token = randomToken(18);
  run('UPDATE quotes SET token = ? WHERE id = ?', token, quoteId);
  return token;
}
export const quoteByToken = (token) => (/^[\w-]{20,}$/.test(String(token)) ? get('SELECT * FROM quotes WHERE token = ?', String(token)) || null : null);

/** Angebot mit Unterschrift annehmen: Interessent oder Vorfuehrung wird zum Kunden, der Dienst startet sofort. */
export function signQuote(quoteId, { name, path, netz = false }) {
  const who = String(name || '').trim().slice(0, 100);
  if (who.length < 3) throw new Error('Bitte Vor- und Nachnamen angeben.');
  if (!isSignature(path)) throw new Error('Bitte im Feld unterschreiben.');
  return tx(() => {
    const q = get('SELECT * FROM quotes WHERE id = ?', quoteId);
    if (!q) throw new Error('Angebot nicht gefunden');
    if (q.status === 'angenommen') throw new Error('Dieses Angebot ist bereits unterschrieben.');
    if (q.valid_until && q.valid_until < today()) throw new Error('Dieses Angebot ist abgelaufen. Bitte fordern Sie ein neues an.');
    if (q.client_id && clientMeta(q.client_id).demo === '1') adoptDemo(q.client_id);
    run("UPDATE quotes SET signed_name = ?, signature = ?, signed_at = datetime('now') WHERE id = ?", who, path, quoteId);
    const { clientId, invoiceId } = acceptQuote(quoteId, { start: true });
    const client = get('SELECT * FROM clients WHERE id = ?', clientId);
    if (!client.contact_person) run('UPDATE clients SET contact_person = ? WHERE id = ?', who, clientId);
    if (netz) setClientMeta(clientId, { netz: '1' });
    if (client.lead_id) run("UPDATE leads SET status = 'gewonnen', client_id = ?, next_action_at = NULL, updated_at = datetime('now') WHERE id = ?", clientId, client.lead_id);
    logEvent('angebot', `${client.name}: Angebot ${q.number} unterschrieben von ${who}`, { clientId });
    return { clientId, invoiceId };
  });
}

export function quoteRecipient(q) {
  if (q.client_id) return get('SELECT * FROM clients WHERE id = ?', q.client_id);
  if (q.lead_id) return get('SELECT * FROM leads WHERE id = ?', q.lead_id);
  return null;
}

export function formatValidUntil(q) {
  return q.valid_until ? formatDateDE(q.valid_until) : '–';
}

/** Offene Rechnung als bezahlt markieren. */
export function settleInvoice(paymentId, date = today()) {
  const p = get('SELECT * FROM payments WHERE id = ?', paymentId);
  if (!p || !p.open) return false;
  run('UPDATE payments SET open = 0, settled_on = ? WHERE id = ?', date, paymentId);
  // Rechnung ueber einen Abo-Zeitraum: Mit der Zahlung laeuft der Dienst bis zu dessen Ende
  if (p.period_to) {
    run(
      "UPDATE clients SET paid_until = MAX(COALESCE(paid_until, ''), ?), status = CASE WHEN status IN ('ueberfaellig','pausiert','test') AND ? >= ? THEN 'aktiv' ELSE status END, auto_paused = 0, updated_at = datetime('now') WHERE id = ? AND status != 'gekuendigt'",
      p.period_to, p.period_to, today(), p.client_id,
    );
  }
  logEvent('zahlung', `Rechnung ${p.invoice_no} bezahlt (${money(p.amount_cents)})`, { clientId: p.client_id });
  return true;
}

// ---------- Paket-Empfehlung fuer Leads ----------

const ANFRAGE_BRANCHEN = new Set(['elektriker', 'installateur', 'handwerk', 'reinigung', 'werkstatt', 'autohaus']);

/** Passende Pakete aus dem Katalog fuer einen Lead (mit Begruendung fuers Gespraech). */
export function recommendPackages(lead, a) {
  const list = products({ onlyActive: true });
  const pick = (area, re) => list.find((p) => p.area === area && re.test(p.name)) || list.find((p) => p.area === area);
  const out = [];
  const add = (p, reason) => p && !out.some((x) => x.product.id === p.id) && out.push({ product: p, reason });
  const site = a?.hasWebsite && a.reachable !== false;
  if (!a?.booking?.detected && lead.category !== 'restaurant' && !ANFRAGE_BRANCHEN.has(lead.category)) {
    add(pick('buchung', /buchungsbot/i), t('Keine Online-Terminbuchung gefunden – Kund:innen können nur anrufen.'));
  }
  if (lead.category === 'restaurant' && !a?.booking?.detected) add(pick('buchung', /buchungsbot/i), t('Keine Online-Tischreservierung – Gäste reservieren nur telefonisch.'));
  if (!site) add(pick('website', /abo/i), t('Keine (erreichbare) Website – Website im Abo ohne Einmalkosten.'));
  else if ((a.webScore ?? 100) < 60) add(pick('website', /professionelle/i), t`Website-Check nur ${a.webScore}/100 – Neugestaltung lohnt sich.`);
  else if ((a.webScore ?? 100) < 80) add(pick('website', /wartung/i), t('Website ok, aber Verbesserungen und laufende Pflege nötig.'));
  if (ANFRAGE_BRANCHEN.has(lead.category)) {
    add(pick('automation', /anfragen|automatisierungssystem/i), t('Handwerk/Dienstleistung: Anfragen automatisch sortieren, bestätigen und Antwort vorbereiten (wie im Elektriker-Beispiel).'));
  }
  if (site && !(a.phoneLink || a.emailLink)) add(pick('automation', /chatbot/i), t('Auf der Website fehlt eine schnelle Kontaktmöglichkeit – KI-Chatbot beantwortet Fragen rund um die Uhr.'));
  if (!lead.instagram && !a?.socials?.instagram && ['friseur', 'kosmetik', 'nagelstudio', 'restaurant', 'fitness', 'tattoo', 'autohaus'].includes(lead.category)) {
    add(pick('social', /basic/i), t('Kein Instagram gefunden – in dieser Branche kommen viele Neukunden über Social Media.'));
  }
  return out.slice(0, 4);
}
