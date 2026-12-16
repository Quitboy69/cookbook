import { all, get, insertRow, logEvent, run, tx } from '../db.js';
import { addDays, formatDateDE, today } from '../lib/dates.js';
import { money } from '../lib/html.js';
import { getSettings } from '../settings.js';
import { nextInvoiceNumber } from './billing.js';
import { convertLead } from './clients.js';

/** Geschaeftsbereiche der Agentur (aus dem Businessplan). */
export const AREAS = {
  buchung: 'Terminbuchung & Buchungsbot',
  automation: 'KI & Automatisierung',
  website: 'Websites',
  social: 'Social Media',
  it: 'IT-Service',
  sonstiges: 'Sonstiges',
};

export const BILLING = { monatlich: 'pro Monat', einmalig: 'einmalig', stunde: 'pro Stunde' };

/**
 * Startkatalog – Preise aus dem Plan (Spannen stehen in der Beschreibung).
 * Alles ist unter "Leistungen" frei aenderbar.
 */
export const DEFAULT_PRODUCTS = [
  ['buchung', 'Online-Terminbuchung + Buchungsbot', 'monatlich', 4900, 'Buchungsseite, Website-Widget mit Assistent, Bestätigungen, Erinnerungen, Kalender-Abo. Inkl. Hosting & Betreuung.'],
  ['buchung', 'Terminverwaltung Basis', 'monatlich', 3900, 'Online-Buchung ohne Website-Assistent – Einstieg für kleine Betriebe.'],
  ['automation', 'KI-Chatbot für die Website', 'einmalig', 45000, 'Beantwortet Kundenfragen rund um die Uhr (Öffnungszeiten, Preise, FAQ). Spanne laut Plan: 300–600 €.'],
  ['automation', 'Automatisierungssystem (Anfragen → CRM)', 'einmalig', 99000, 'Kontaktformular → automatische Kategorie → Eingangsbestätigung → Übersicht für den Betrieb → Antwortentwurf. Spanne: 500–1.500 €.'],
  ['automation', 'Größeres Automatisierungsprojekt', 'einmalig', 225000, 'Individuelle Abläufe (z. B. Angebote, Rechnungen, E-Mail-Antworten). Spanne: 1.500–3.000 €.'],
  ['automation', 'Monatliche Betreuung Automationen', 'monatlich', 9900, 'Überwachung, Anpassungen, Support. Spanne: 50–200 € pro Monat.'],
  ['website', 'Professionelle Website', 'einmalig', 79900, 'Modernes Design, mobil optimiert, Kontaktformular, Google-Maps-Karte, SEO-Grundlagen, Impressum & Datenschutz (Inhalte vom Kunden geprüft).'],
  ['website', 'Website im Abo (inkl. Hosting & Wartung)', 'monatlich', 7900, 'Ohne Einmalkosten: Website + Hosting + Änderungen. Ideal ohne Startkapital beim Kunden.'],
  ['website', 'Website-Wartung', 'monatlich', 4900, 'Updates, kleine Änderungen, Sicherheit. Spanne: 49–99 € pro Monat.'],
  ['social', 'Social Media Basic', 'monatlich', 29900, 'Content-Planung, 8 Beiträge pro Monat, Veröffentlichung.', 8],
  ['social', 'Social Media Standard', 'monatlich', 59900, '12 Beiträge + 4 Reels/TikToks pro Monat, Videobearbeitung, Planung.', 16],
  ['social', 'Social Media Premium', 'monatlich', 99900, '20 Beiträge + 8 Reels/TikToks pro Monat, Shootings, Auswertung.', 28],
  ['it', 'Microsoft 365 & E-Mail einrichten', 'einmalig', 24900, 'Konten, Postfächer, Domains, Geräte verbinden.'],
  ['it', 'Backup-Lösung einrichten', 'einmalig', 19900, 'Automatische Sicherung (Cloud + lokal), Wiederherstellung getestet.'],
  ['it', 'IT-Betreuung', 'monatlich', 7900, 'Ansprechpartner für Computer, Software, Cloud-Speicher und kleines Firmennetzwerk.'],
  ['it', 'IT-Einsatz nach Aufwand', 'stunde', 4900, 'Einrichtung von Computern, Software und Netzwerken. Nur Leistungen, die du sicher beherrschst!'],
];

export function ensureDefaultProducts() {
  if (get('SELECT COUNT(*) n FROM products').n > 0) return;
  DEFAULT_PRODUCTS.forEach(([area, name, billing, price, description, quota], i) => {
    insertRow('products', { area, name, billing, price_cents: price, description, quota: quota ?? null, sort: i });
  });
}

export function products({ onlyActive = false } = {}) {
  ensureDefaultProducts();
  return all(`SELECT * FROM products ${onlyActive ? 'WHERE active = 1' : ''} ORDER BY sort, id`);
}

export function priceLabel(p) {
  return `${money(p.price_cents)} ${BILLING[p.billing] || ''}`.trim();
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

/** Rechnung fuer einmalige Leistungen (veraendert das Abo nicht). */
export function createOneTimeInvoice(clientId, items, { method = 'ueberweisung', date = today(), note = '', open = true } = {}) {
  const amount = items.reduce((sum, i) => sum + i.price_cents * (i.qty || 1), 0);
  if (amount <= 0) return null;
  return tx(() => {
    const invoiceNo = nextInvoiceNumber(date.slice(0, 4));
    const id = insertRow('payments', {
      client_id: clientId,
      amount_cents: amount,
      paid_at: date,
      period_from: null,
      period_to: null,
      method,
      invoice_no: invoiceNo,
      note,
      items_json: JSON.stringify(items),
      open: open ? 1 : 0,
      settled_on: open ? null : date,
    });
    const client = get('SELECT name FROM clients WHERE id = ?', clientId);
    logEvent('rechnung', `${client?.name}: Rechnung ${invoiceNo} über ${money(amount)} (einmalig${open ? ', offen' : ', bezahlt'})`, { clientId });
    return id;
  });
}

// ---------- Angebote ----------

export const QUOTE_STATUS = { entwurf: 'Entwurf', gesendet: 'Gesendet', angenommen: 'Angenommen', abgelehnt: 'Abgelehnt' };

export function nextQuoteNumber(year = today().slice(0, 4)) {
  const prefix = `AN-${year}-`;
  const last = get('SELECT number FROM quotes WHERE number LIKE ? ORDER BY number DESC LIMIT 1', `${prefix}%`);
  const n = last ? Number(last.number.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(n).padStart(4, '0')}`;
}

export function quoteItems(quote) {
  try {
    return JSON.parse(quote.items_json || '[]');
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
 */
export function acceptQuote(quoteId) {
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
    for (const i of items.filter((x) => x.billing === 'monatlich')) {
      addMonthlyItem(clientId, { productId: i.product_id, area: i.area, name: i.name, priceCents: i.price_cents * (i.qty || 1), quota: i.quota ?? null, quoteId });
    }
    const once = items.filter((x) => x.billing !== 'monatlich');
    const invoiceId = once.length ? createOneTimeInvoice(clientId, once, { note: `zu Angebot ${q.number}` }) : null;
    run("UPDATE quotes SET status = 'angenommen', client_id = ?, decided_at = datetime('now') WHERE id = ?", clientId, quoteId);
    logEvent('angebot', `Angebot ${q.number} angenommen`, { clientId });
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
    add(pick('buchung', /buchungsbot/i), 'Keine Online-Terminbuchung gefunden – Kund:innen können nur anrufen.');
  }
  if (lead.category === 'restaurant' && !a?.booking?.detected) add(pick('buchung', /buchungsbot/i), 'Keine Online-Tischreservierung – Gäste reservieren nur telefonisch.');
  if (!site) add(pick('website', /abo/i), 'Keine (erreichbare) Website – Website im Abo ohne Einmalkosten.');
  else if ((a.webScore ?? 100) < 60) add(pick('website', /professionelle/i), `Website-Check nur ${a.webScore}/100 – Neugestaltung lohnt sich.`);
  else if ((a.webScore ?? 100) < 80) add(pick('website', /wartung/i), 'Website ok, aber Verbesserungen und laufende Pflege nötig.');
  if (ANFRAGE_BRANCHEN.has(lead.category)) {
    add(pick('automation', /anfragen|automatisierungssystem/i), 'Handwerk/Dienstleistung: Anfragen automatisch sortieren, bestätigen und Antwort vorbereiten (wie im Elektriker-Beispiel).');
  }
  if (site && !(a.phoneLink || a.emailLink)) add(pick('automation', /chatbot/i), 'Auf der Website fehlt eine schnelle Kontaktmöglichkeit – KI-Chatbot beantwortet Fragen rund um die Uhr.');
  if (!lead.instagram && !a?.socials?.instagram && ['friseur', 'kosmetik', 'nagelstudio', 'restaurant', 'fitness', 'tattoo', 'autohaus'].includes(lead.category)) {
    add(pick('social', /basic/i), 'Kein Instagram gefunden – in dieser Branche kommen viele Neukunden über Social Media.');
  }
  return out.slice(0, 4);
}
