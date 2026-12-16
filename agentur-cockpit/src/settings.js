import { all, run } from './db.js';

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
  country: 'DE',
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
  default_timezone: 'Europe/Berlin',
  retention_days: '180',
  widget_branding: '1',
};

export const SMALL_BUSINESS_NOTES = {
  DE: 'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.',
  AT: 'Umsatzsteuerbefreit – Kleinunternehmer gemäß § 6 Abs. 1 Z 27 UStG.',
  CH: 'Nicht MWST-pflichtig.',
};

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

export function smallBusinessNote(s = getSettings()) {
  return s.small_business_note || SMALL_BUSINESS_NOTES[s.country] || SMALL_BUSINESS_NOTES.DE;
}
