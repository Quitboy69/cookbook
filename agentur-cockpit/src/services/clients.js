import { all, get, insertRow, logEvent, run, tx } from '../db.js';
import { randomToken } from '../lib/auth.js';
import { WEEKDAY_LABELS, WEEKDAY_ORDER, addDays, today } from '../lib/dates.js';
import { getSettings } from '../settings.js';
import { osmOpeningHoursToJson, parseHoursJson } from './slots.js';

/** Startvorlagen je Branche – Preise sind Platzhalter und werden mit dem Kunden angepasst. */
export const SERVICE_TEMPLATES = {
  friseur: [
    ['Damenhaarschnitt (Waschen, Schneiden, Föhnen)', 60, 4500],
    ['Herrenhaarschnitt', 30, 2500],
    ['Kinderhaarschnitt', 20, 1500],
    ['Färben / Tönen', 90, 6500],
    ['Strähnen', 120, 8500],
    ['Bart trimmen', 20, 1200],
  ],
  kosmetik: [
    ['Gesichtsbehandlung klassisch', 60, 5900],
    ['Augenbrauen zupfen & färben', 20, 1800],
    ['Wimpern färben', 15, 1200],
    ['Maniküre', 45, 3000],
  ],
  nagelstudio: [
    ['Neumodellage Gel', 90, 5500],
    ['Auffüllen', 60, 4000],
    ['Maniküre mit Lack', 45, 2800],
    ['Pediküre', 60, 3500],
  ],
  massage: [
    ['Klassische Massage 30 Min', 30, 3500],
    ['Klassische Massage 60 Min', 60, 6000],
    ['Hot-Stone-Massage', 75, 7500],
  ],
  tattoo: [
    ['Beratungstermin', 30, 0],
    ['Kleines Motiv', 60, null],
    ['Piercing', 30, null],
  ],
  physio: [
    ['Physiotherapie (Rezept)', 30, null],
    ['Manuelle Therapie', 30, null],
    ['Massage', 30, 3500],
  ],
  hundesalon: [
    ['Waschen & Föhnen (kleiner Hund)', 60, 4000],
    ['Komplettpflege (mittelgroßer Hund)', 120, 7000],
    ['Krallen schneiden', 15, 1000],
  ],
  werkstatt: [
    ['Reifenwechsel', 45, 4000],
    ['Inspektion / Service', 120, null],
    ['Ölwechsel', 45, null],
    ['§ 57a-Begutachtung / HU-Vorbereitung', 60, null],
  ],
  fahrschule: [['Beratung & Anmeldung', 30, 0], ['Fahrstunde', 45, null]],
  fitness: [['Probetraining', 60, 0], ['Personal Training', 60, 6000]],
  fotograf: [['Bewerbungsfotos', 30, 4900], ['Porträt-Shooting', 60, 12000]],
  tierarzt: [['Untersuchung', 20, null], ['Impfung', 15, null]],
  restaurant: [['Tischreservierung', 90, null]],
  elektriker: [['Besichtigung & Angebot', 45, 0], ['Elektro-Reparatur (Stunde)', 60, null], ['E-Check / Überprüfung', 90, null]],
  installateur: [['Besichtigung & Angebot', 45, 0], ['Thermenwartung', 60, null], ['Reparatur / Notdienst', 60, null]],
  reinigung: [['Besichtigung & Angebot', 30, 0], ['Unterhaltsreinigung', 120, null], ['Fensterreinigung', 120, null]],
  handwerk: [['Besichtigung & Angebot', 45, 0], ['Beratungstermin in der Werkstatt', 30, 0]],
  autohaus: [['Probefahrt', 45, 0], ['Beratungsgespräch', 30, 0], ['Werkstatttermin', 60, null]],
};

export const DEFAULT_HOURS = { mo: '', di: '09:00-18:00', mi: '09:00-18:00', do: '09:00-18:00', fr: '09:00-18:00', sa: '09:00-13:00', so: '' };

export function slugify(text) {
  return (
    String(text || 'kunde')
      .toLowerCase()
      .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50) || 'kunde'
  );
}

function uniqueSlug(base) {
  let slug = slugify(base);
  let i = 2;
  while (get('SELECT id FROM clients WHERE slug = ?', slug)) slug = `${slugify(base)}-${i++}`;
  return slug;
}

export function hoursSummary(client) {
  const hours = parseHoursJson(client.opening_hours_json);
  return WEEKDAY_ORDER.map((k) => `${WEEKDAY_LABELS[k]}: ${hours[k] || 'geschlossen'}`).join('\n');
}

/** Neuen Kunden anlegen (startet in der Probezeit). */
export function createClient(data, { withTemplates = true } = {}) {
  const s = getSettings();
  const tz = data.timezone || s.default_timezone || 'Europe/Berlin';
  return tx(() => {
    const id = insertRow('clients', {
      lead_id: data.lead_id ?? null,
      name: data.name,
      slug: uniqueSlug(data.slug || data.name),
      category: data.category || '',
      contact_person: data.contact_person || '',
      street: data.street || '',
      postcode: data.postcode || '',
      city: data.city || '',
      phone: data.phone || '',
      email: data.email || '',
      website: data.website || '',
      notify_email: data.notify_email || data.email || '',
      timezone: tz,
      opening_hours_json: JSON.stringify(data.opening_hours || DEFAULT_HOURS),
      greeting: data.greeting || `Hallo! 👋 Willkommen bei ${data.name}. Möchten Sie einen Termin buchen?`,
      bot_key: randomToken(12),
      calendar_token: randomToken(24),
      plan_name: data.plan_name || s.default_plan_name || 'Starter',
      monthly_price_cents: data.monthly_price_cents ?? (Number(s.default_price_cents) || 4900),
      status: 'test',
      paid_until: addDays(today(tz), Number(s.trial_days) || 14),
    });
    if (withTemplates) {
      (SERVICE_TEMPLATES[data.category] || SERVICE_TEMPLATES.friseur).forEach(([name, duration, price], i) => {
        insertRow('services', { client_id: id, name, duration_min: duration, price_cents: price, sort: i });
      });
    }
    logEvent('kunde', `Kunde "${data.name}" angelegt (Probezeit)`, { clientId: id });
    return id;
  });
}

/** Lead in einen Kunden (Probezeit) umwandeln – Daten werden uebernommen. */
export function convertLead(leadId) {
  const lead = get('SELECT * FROM leads WHERE id = ?', leadId);
  if (!lead) throw new Error('Lead nicht gefunden');
  if (lead.client_id && get('SELECT id FROM clients WHERE id = ?', lead.client_id)) return lead.client_id;
  const hours = osmOpeningHoursToJson(lead.opening_hours);
  const id = createClient({
    lead_id: lead.id,
    name: lead.name,
    category: lead.category,
    street: lead.street,
    postcode: lead.postcode,
    city: lead.city,
    phone: lead.phone,
    email: lead.email,
    website: lead.website,
    opening_hours: hours || DEFAULT_HOURS,
  });
  run("UPDATE leads SET client_id = ?, status = CASE WHEN status IN ('gewonnen') THEN status ELSE 'interessiert' END, updated_at = datetime('now') WHERE id = ?", id, leadId);
  return id;
}

export function clientServices(clientId, { onlyActive = false } = {}) {
  return all(
    `SELECT * FROM services WHERE client_id = ? ${onlyActive ? 'AND active = 1' : ''} ORDER BY sort, id`,
    clientId,
  );
}
