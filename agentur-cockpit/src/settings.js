import { SETTING_ENV, setSettingsLookup } from './config.js';
import { all, run } from './db.js';
import { german } from './lib/i18n.js';

/** Einstellungen, die du im Cockpit unter "Einstellungen" pflegst. */
export const SETTING_DEFAULTS = {
  agency_name: 'Meine KI-Agentur',
  owner_name: '',
  agency_street: '',
  agency_postcode: '',
  agency_city: '',
  agency_email: '',
  agency_phone: '',
  agency_website: '',
  tax_number: '',
  vat_id: '',
  iban: '',
  bic: '',
  bank_name: '',
  country: 'AT',
  small_business: '1',
  vat_rate: '20',
  small_business_note: '',
  invoice_prefix: 'RE-',
  invoice_next: '1',
  payment_terms_days: '14',
  default_price_cents: '4900',
  default_plan_name: 'Starter',
  trial_days: '14',
  grace_days: '7',
  default_timezone: 'Europe/Vienna',
  retention_days: '180',
  widget_branding: '1',
  phone_lan: '0',
  team_members: '',
  goal_clients: '3',
  landing_enabled: '0',
  landing_claim: 'Mehr Kunden, weniger Aufwand – Websites, Online-Buchung und KI-Automatisierung für lokale Betriebe.',
  landing_usps: 'Antwort innerhalb von 24 Stunden * Kostenloser Website-Check * Monatlich kündbar * Persönlich vor Ort',
  budget_website_branding: '',
  budget_software: '',
  budget_gewerbe: '',
  budget_marketing: '',
  budget_weiterbildung: '',
  budget_sonstiges: '',
  agency_imprint: '',
  heute_enabled: '0', // oeffentliche Seite /heute (Stadt-Netzwerk)
  heute_ort: '',
};

export const SMALL_BUSINESS_NOTES = german({
  DE: 'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.',
  AT: 'Umsatzsteuerbefreit – Kleinunternehmer gemäß § 6 Abs. 1 Z 27 UStG.',
  CH: 'Nicht MWST-pflichtig.',
});

let cache = null;

export function getSettings() {
  if (!cache) {
    const rows = all('SELECT key, value FROM settings');
    cache = { ...SETTING_DEFAULTS };
    for (const r of rows) cache[r.key] = r.value;
  }
  return cache;
}

export function setting(key) {
  return getSettings()[key];
}

export function saveSettings(values) {
  for (const [key, value] of Object.entries(values)) {
    if (!(key in SETTING_DEFAULTS)) continue;
    run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, String(value ?? ''));
  }
  cache = null;
}

export function clearSettingsCache() {
  cache = null;
}

/** Zugangsdaten (KI-Schluessel, E-Mail, Telegram, Stripe), die im Cockpit gepflegt werden. */
export const CONNECTION_KEYS = Object.keys(SETTING_ENV);
/** Diese Werte werden nie wieder im Formular angezeigt. */
export const SECRET_KEYS = ['gemini_api_key', 'smtp_pass', 'telegram_bot_token', 'stripe_webhook_secret'];
const INTERNAL_KEYS = new Set([...CONNECTION_KEYS, 'admin_password_hash', 'webhook_token', 'tunnel_host', 'tunnel_id', 'tunnel_auto', 'online_cockpit', 'ui_lang']);

/** Speichert Zugangsdaten und interne Werte (nicht ueber das allgemeine Einstellungsformular erreichbar). */
export function saveInternalSettings(values) {
  for (const [key, value] of Object.entries(values)) {
    if (!INTERNAL_KEYS.has(key)) continue;
    if (value === null) run('DELETE FROM settings WHERE key = ?', key);
    else run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, String(value));
  }
  cache = null;
}

setSettingsLookup((key) => getSettings()[key]);

export function smallBusinessNote(s = getSettings()) {
  return s.small_business_note || SMALL_BUSINESS_NOTES[s.country] || SMALL_BUSINESS_NOTES.AT;
}

export function teamMembers(s = getSettings()) {
  return String(s.team_members || '').split(',').map((x) => x.trim()).filter(Boolean);
}
