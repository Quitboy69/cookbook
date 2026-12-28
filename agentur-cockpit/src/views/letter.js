import { html, raw } from '../lib/html.js';

/**
 * Briefkopf fuer Rechnung und Angebot (DIN-5008-artig).
 * Leere Felder werden weggelassen, damit keine "· ·" oder Leerzeilen entstehen.
 */
const filled = (parts) => parts.map((p) => String(p ?? '').trim()).filter(Boolean);

const lines = (parts) => filled(parts).map((p, i) => (i ? html`<br>${p}` : html`${p}`));

export function letterHead(s) {
  const cityLine = filled([s.agency_postcode, s.agency_city]).join(' ');
  return html`<header class="inv-head">
    <div class="sender">${filled([s.agency_name, s.agency_street, cityLine]).join(' · ')}</div>
    <div class="from"><strong>${s.agency_name}</strong>${filled([s.owner_name, s.agency_street, cityLine, s.agency_phone, s.agency_email]).map((p) => html`<br>${p}`)}</div>
  </header>`;
}

export function recipientBlock(r = {}) {
  return html`<div class="to">${lines([r.name, r.contact_person, r.street, filled([r.postcode, r.city]).join(' ')])}</div>`;
}

/** Gespeicherte Unterschrift als Bild. Der Pfad wurde beim Speichern geprueft (nur Zahlen und M/L/Q). */
export const signature = (q) => (q.signature ? raw(`<svg class="unterschrift" viewBox="0 0 600 200" role="img" aria-label="Unterschrift"><path d="${q.signature}" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`) : '');
