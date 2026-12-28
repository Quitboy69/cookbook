// Daten fuer Kunden-Websites und Demo-Websites (aus einem Lead) zusammenstellen.
import { config } from '../config.js';
import { german } from '../lib/i18n.js';
import { getSettings } from '../settings.js';
import { clientMeta } from './catalog.js';
import { DEFAULT_HOURS, SERVICE_TEMPLATES, clientServices } from './clients.js';
import { CATEGORIES } from './leadfinder.js';
import { osmOpeningHoursToJson, parseHoursJson } from './slots.js';
import { SITE_THEMES } from '../views/site.js';

/** Standard-Slogans je Branche (Platzhalter {stadt}). */
const TAGLINES = german({
  friseur: 'Ihr Friseur in {stadt} – jetzt online Termin buchen',
  kosmetik: 'Zeit für Sie: Kosmetik & Pflege in {stadt}',
  nagelstudio: 'Schöne Nägel in {stadt} – Termin in 30 Sekunden',
  massage: 'Entspannung in {stadt} – einfach online buchen',
  physio: 'Physiotherapie in {stadt} – schnell zum Termin',
  werkstatt: 'Ihre Kfz-Werkstatt in {stadt} – Termin online sichern',
  restaurant: 'Gutes Essen. Schöne Zeit. Mitten in {stadt}.',
  elektriker: 'Ihr Elektriker in {stadt} – schnell, sauber, zuverlässig',
  installateur: 'Installateur in {stadt} – Bad, Heizung & Notdienst',
  reinigung: 'Sauber. Pünktlich. Zuverlässig. Reinigung in {stadt}',
  handwerk: 'Handwerk aus {stadt} – Qualität, die bleibt',
  autohaus: 'Ihr Autohaus in {stadt} – Probefahrt online buchen',
  fitness: 'Fitter in {stadt} – jetzt Probetraining sichern',
});

const DEFAULT_USPS = german(['Online-Termin rund um die Uhr', 'Persönliche Beratung', 'Faire Preise', 'Schnelle Antwort']);

export function splitList(text) {
  return String(text || '')
    .split(/\s*[*\n]\s*/)
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 12);
}

export function defaultTagline(category, city, name) {
  const t = TAGLINES[category];
  if (t && city) return t.replace('{stadt}', city);
  return name;
}

function safeHttpsUrl(url) {
  try {
    const u = new URL(String(url || ''));
    return u.protocol === 'https:' ? u.toString() : '';
  } catch {
    return '';
  }
}

/** Website eines Kunden. opts: { preview, theme, sent, error } */
export function clientSiteData(client, opts = {}) {
  const meta = clientMeta(client.id);
  const s = getSettings();
  const base = config.baseUrl;
  const theme = SITE_THEMES[opts.theme] ? opts.theme : meta.site_theme || 'hell';
  const usps = splitList(meta.site_usps);
  return {
    name: client.name,
    category: client.category,
    categoryLabel: CATEGORIES[client.category]?.label.replace(/\s*\(.*\)$/, '') || '',
    city: client.city,
    street: client.street,
    postcode: client.postcode,
    phone: client.phone,
    email: client.email,
    tagline: meta.site_tagline || defaultTagline(client.category, client.city, client.name),
    about: client.about || '',
    seo: meta.site_seo || `${client.name} in ${client.city || 'Ihrer Nähe'}: Leistungen, Preise, Öffnungszeiten und Online-Terminbuchung.`,
    theme,
    accent: client.brand_color,
    heroUrl: safeHttpsUrl(meta.site_hero_url),
    usps: usps.length ? usps : DEFAULT_USPS,
    trust: meta.site_trust || '',
    services: clientServices(client.id, { onlyActive: true }),
    hours: parseHoursJson(client.opening_hours_json),
    bookingUrl: `${base}/b/${client.slug}`,
    botKey: client.bot_key,
    baseUrl: base,
    formAction: `${base}/w/${client.slug}/anfrage#kontakt`,
    imprintUrl: `${base}/b/${client.slug}/impressum`,
    privacyUrl: client.privacy_url || `${base}/b/${client.slug}/datenschutz`,
    url: `${base}/w/${client.slug}`,
    ctaLabel: meta.site_cta || '',
    branding: s.widget_branding === '1' ? s.agency_name : '',
    preview: !!opts.preview,
    back: opts.back || '',
    sent: !!opts.sent,
    sentMail: !!opts.sentMail,
    error: opts.error || '',
  };
}

/** Demo-Website fuer einen Lead ("So koennte Ihre neue Website aussehen"). */
export function leadSiteData(lead, opts = {}) {
  const s = getSettings();
  const hours = osmOpeningHoursToJson(lead.opening_hours) || DEFAULT_HOURS;
  const services = (SERVICE_TEMPLATES[lead.category] || SERVICE_TEMPLATES.friseur).map(([name, duration, price]) => ({
    name,
    duration_min: duration,
    price_cents: price,
    description: '',
  }));
  const label = CATEGORIES[lead.category]?.label.replace(/\s*\(.*\)$/, '') || '';
  return {
    name: lead.name,
    category: lead.category,
    categoryLabel: label,
    city: lead.city,
    street: lead.street,
    postcode: lead.postcode,
    phone: lead.phone,
    email: lead.email,
    tagline: defaultTagline(lead.category, lead.city, lead.name),
    about: `Willkommen bei ${lead.name}${lead.city ? ` in ${lead.city}` : ''}. Hier stellen wir uns, unser Team und unsere Leistungen vor – kurz, freundlich und mit allem, was Kundinnen und Kunden wissen wollen.`,
    seo: `${lead.name} ${label ? `– ${label} ` : ''}${lead.city ? `in ${lead.city}` : ''}`.trim(),
    theme: SITE_THEMES[opts.theme] ? opts.theme : lead.category === 'restaurant' ? 'elegant' : 'hell',
    accent: '#4f46e5',
    heroUrl: '',
    usps: DEFAULT_USPS,
    trust: '',
    services,
    hours,
    bookingUrl: '',
    botKey: '',
    baseUrl: '',
    formAction: '#',
    imprintUrl: '#',
    privacyUrl: '#',
    url: '',
    ctaLabel: '',
    branding: s.agency_name,
    preview: true,
    back: opts.back || '',
  };
}
