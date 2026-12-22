// „Naechster Schritt“: was gerade am meisten bringt.
// Reihenfolge: offenes Geld → wer auf Antwort wartet → wer fast Kunde ist → neue Kunden.
import { REAL_CLIENTS, all, get } from '../db.js';
import { addDays, formatDateDE, today } from '../lib/dates.js';
import { money } from '../lib/html.js';
import { t as say } from '../lib/i18n.js';
import { getSettings } from '../settings.js';
import { financeSummary } from './billing.js';
import { quoteItems, quoteTotals } from './catalog.js';
import { planTour, tourStops } from './tour.js';

const tel = (phone) => (phone ? { label: say('Anrufen'), url: `tel:${phone.replace(/[^\d+]/g, '')}` } : null);
const OPEN_LEADS = "status IN ('neu','analysiert') AND (has_booking IS NULL OR has_booking = 0)";

const MOVES = [
  function payment(t) {
    const c = financeSummary().overdue[0];
    return c && { why: say`Zahlung offen seit ${formatDateDE(c.paid_until)}`, title: say`${c.name} an die Zahlung erinnern`, go: { label: say('Kunde öffnen'), url: `/admin/kunden/${c.id}#abo` }, extra: tel(c.phone) };
  },
  function invoice(t) {
    const p = get(`SELECT p.*, c.name, c.phone FROM payments p JOIN clients c ON c.id = p.client_id WHERE p.open = 1 AND p.paid_at <= ? AND c.id IN ${REAL_CLIENTS} ORDER BY p.paid_at LIMIT 1`, addDays(t, -14));
    return p && { why: say`Rechnung ${p.invoice_no || ''} über ${money(p.amount_cents)} ist seit ${formatDateDE(p.paid_at)} offen`, title: say`Bei ${p.name} nachfragen`, go: { label: say('Kunde öffnen'), url: `/admin/kunden/${p.client_id}#abo` }, extra: tel(p.phone) };
  },
  function inquiry() {
    const q = get(`SELECT i.*, c.name AS client FROM inquiries i JOIN clients c ON c.id = i.client_id WHERE i.urgent = 1 AND i.status = 'neu' AND c.id IN ${REAL_CLIENTS} ORDER BY i.id LIMIT 1`);
    return q && { why: say`Dringende Anfrage bei ${q.client}`, title: say('Dringende Anfrage beantworten'), go: { label: say('Anfrage öffnen'), url: '/admin/anfragen?status=neu' } };
  },
  function followUp(t) {
    const l = get("SELECT * FROM leads WHERE next_action_at IS NOT NULL AND next_action_at <> '' AND next_action_at <= ? AND status NOT IN ('gewonnen','verloren','ungeeignet') ORDER BY status = 'interessiert' DESC, next_action_at LIMIT 1", t);
    return l && { why: l.status === 'interessiert' ? say('Hat Interesse gezeigt') : say`Wiedervorlage vom ${formatDateDE(l.next_action_at)}`, title: say`Bei ${l.name} melden`, go: { label: say('Lead öffnen'), url: `/admin/leads/${l.id}` }, extra: tel(l.phone) };
  },
  function quote(t) {
    const q = get("SELECT q.*, COALESCE(c.name, l.name) AS who, COALESCE(c.phone, l.phone) AS phone FROM quotes q LEFT JOIN clients c ON c.id = q.client_id LEFT JOIN leads l ON l.id = q.lead_id WHERE q.status = 'gesendet' AND date(q.created_at) <= ? ORDER BY q.id LIMIT 1", addDays(t, -2));
    if (!q) return null;
    const { monthly, once } = quoteTotals(quoteItems(q));
    return { why: monthly ? say`Angebot ${q.number} vom ${formatDateDE(q.created_at)} über ${money(monthly)} im Monat` : say`Angebot ${q.number} vom ${formatDateDE(q.created_at)} über ${money(once)}`, title: say`Angebot bei ${q.who || q.title} nachfassen`, go: { label: say('Angebot öffnen'), url: `/admin/angebote/${q.id}` }, extra: tel(q.phone) };
  },
  function tour() {
    if (get(`SELECT COUNT(*) AS n FROM leads WHERE ${OPEN_LEADS} AND lat IS NOT NULL`).n < 3) return null;
    const { stops, walking } = tourStops(planTour({ count: 5 }));
    return stops.length >= 3 && { why: say`Sie liegen nah beieinander: ${stops.map((s) => s.lead.name).slice(0, 3).join(', ')}`, title: say`${stops.length} Betriebe besuchen, ${walking} Minuten zu Fuß`, go: { label: say('Tour ansehen'), url: '/admin/tour?halte=5' } };
  },
  function lead() {
    const l = get(`SELECT * FROM leads WHERE ${OPEN_LEADS} ORDER BY lead_score DESC, id DESC LIMIT 1`);
    return l && { why: [l.website ? '' : say('keine Website'), l.has_booking === 0 ? say('keine Online-Buchung') : ''].filter(Boolean).join(', ') || say('Bester offener Lead'), title: say`${l.name} besuchen`, go: { label: say('Vorführung vorbereiten'), url: `/admin/show/neu?lead=${l.id}` }, extra: tel(l.phone) };
  },
];

/** Die besten Schritte, wichtigster zuerst. Es gibt immer mindestens einen. */
export function nextMoves(limit = 3) {
  const t = today(getSettings().default_timezone);
  const found = [];
  for (const move of MOVES) {
    const step = found.length < limit && move(t);
    if (step) found.push(step);
  }
  return found.length ? found : [{ why: all('SELECT 1 FROM leads LIMIT 1').length ? say('Alle Leads sind abgearbeitet') : say('Der erste Schritt'), title: say('Betriebe in der Umgebung suchen'), go: { label: say('Leads suchen'), url: '/admin/leads/suche' } }];
}
