import { REAL_CLIENTS, all, get, insertRow, logEvent, run, tx } from '../db.js';
import { addDays, addMonths, diffDays, formatDateDE, today } from '../lib/dates.js';
import { labels } from '../lib/i18n.js';
import { publish } from '../lib/live.js';
import { getSettings, saveSettings } from '../settings.js';

export const PAYMENT_METHODS = labels({ ueberweisung: 'Überweisung', bar: 'Bar', stripe: 'Stripe', paypal: 'PayPal', kulanz: 'Kulanz (0 €)', sonstig: 'Sonstiges' });

export const STATUS_LABELS = labels({
  test: 'Probezeit',
  aktiv: 'Aktiv',
  ueberfaellig: 'Zahlung überfällig',
  pausiert: 'Pausiert',
  gekuendigt: 'Gekündigt',
});

/** Status, in denen der Bot fuer den Kunden laeuft. */
export const RUNNING_STATUSES = new Set(['test', 'aktiv', 'ueberfaellig']);

/**
 * Berechnet den Soll-Status eines Kunden – der "Kill-Switch":
 * Der Dienst laeuft nur, solange bezahlt ist (plus Kulanzfrist).
 */
export function evaluateStatus(client, todayStr, graceDays) {
  const status = client.status;
  if (status === 'gekuendigt' || status === 'pausiert') return status;
  if (!client.paid_until) return status === 'test' ? 'test' : 'ueberfaellig';
  const overdueBy = diffDays(todayStr, client.paid_until);
  if (status === 'test') return overdueBy > 0 ? 'pausiert' : 'test';
  if (overdueBy > graceDays) return 'pausiert';
  if (overdueBy > 0) return 'ueberfaellig';
  return 'aktiv';
}

export function serviceState(client, todayStr = today(client.timezone), graceDays = Number(getSettings().grace_days)) {
  const status = evaluateStatus(client, todayStr, graceDays);
  return { status, running: RUNNING_STATUSES.has(status) };
}

/** Taeglicher Lauf: Status aller Kunden aktualisieren und Aenderungen melden. */
export function refreshAllStatuses(notify = () => {}) {
  const grace = Number(getSettings().grace_days);
  const changes = [];
  for (const c of all(`SELECT * FROM clients WHERE status NOT IN ('gekuendigt') AND id IN ${REAL_CLIENTS}`)) {
    const next = evaluateStatus(c, today(c.timezone), grace);
    if (next === c.status) continue;
    run("UPDATE clients SET status = ?, auto_paused = ?, updated_at = datetime('now') WHERE id = ?", next, next === 'pausiert' ? 1 : 0, c.id);
    const msg = `${c.name}: ${STATUS_LABELS[c.status]} → ${STATUS_LABELS[next]}`;
    logEvent('abo', msg, { clientId: c.id });
    changes.push(msg);
  }
  if (changes.length) notify(`Abo-Status geändert:\n${changes.join('\n')}`);
  return changes;
}

/** Berechnet den Zeitraum, den eine Zahlung abdeckt. */
export function paymentPeriod(client, todayStr, months, graceDays) {
  let from = todayStr;
  // Laufender Vertrag (noch bezahlt oder nur kurz ueberfaellig): nahtlos anschliessen
  if (client.paid_until && diffDays(todayStr, client.paid_until) <= graceDays && client.status !== 'gekuendigt') {
    from = addDays(client.paid_until, 1);
    if (diffDays(from, todayStr) < 0 && client.status === 'pausiert') from = todayStr;
  }
  const to = addDays(addMonths(from, months), -1);
  return { from, to };
}

export function nextInvoiceNumber(year) {
  const s = getSettings();
  const n = Number.parseInt(s.invoice_next, 10) || 1;
  saveSettings({ invoice_next: String(n + 1) });
  return `${s.invoice_prefix || ''}${year}-${String(n).padStart(4, '0')}`;
}

/**
 * Zahlung erfassen: verlaengert "bezahlt bis" und schaltet den Bot (wieder) frei.
 */
export function recordPayment(clientId, input) {
  const id = storePayment(clientId, input);
  const p = id ? get('SELECT p.amount_cents, c.* FROM payments p JOIN clients c ON c.id = p.client_id WHERE p.id = ?', id) : null;
  if (p?.amount_cents > 0) publish('zahlung', { clientId, name: p.name, category: p.category || '', city: p.city || '', color: p.brand_color, cents: p.amount_cents });
  return id;
}

function storePayment(clientId, { amountCents, months = 1, method = 'ueberweisung', paidAt, note = '', externalRef = null, periodTo = null }) {
  return tx(() => {
    const client = get('SELECT * FROM clients WHERE id = ?', clientId);
    if (!client) throw new Error('Kunde nicht gefunden');
    if (externalRef && get('SELECT id FROM payments WHERE external_ref = ?', externalRef)) return null; // doppelt
    const grace = Number(getSettings().grace_days);
    const todayStr = today(client.timezone);
    const paid = paidAt || todayStr;
    const period = paymentPeriod(client, todayStr, months, grace);
    if (periodTo && periodTo > period.from) period.to = periodTo;
    const amount = amountCents ?? client.monthly_price_cents * months;
    // Kulanz-Monate (0 €) bekommen keine Rechnungsnummer
    const invoiceNo = amount > 0 ? nextInvoiceNumber(paid.slice(0, 4)) : null;
    const id = insertRow('payments', {
      client_id: clientId,
      amount_cents: amount,
      paid_at: paid,
      period_from: period.from,
      period_to: period.to,
      method,
      invoice_no: invoiceNo,
      note,
      external_ref: externalRef,
    });
    const newPaidUntil = client.paid_until && client.paid_until > period.to ? client.paid_until : period.to;
    run(
      "UPDATE clients SET paid_until = ?, status = 'aktiv', auto_paused = 0, started_at = COALESCE(started_at, ?), updated_at = datetime('now') WHERE id = ?",
      newPaidUntil,
      paid,
      clientId,
    );
    logEvent('zahlung', `${client.name}: Zahlung erfasst (${invoiceNo || 'Kulanz'}), bezahlt bis ${formatDateDE(newPaidUntil)}`, { clientId });
    return id;
  });
}

export function setClientStatus(clientId, status) {
  if (!STATUS_LABELS[status]) throw new Error('Unbekannter Status');
  const client = get('SELECT * FROM clients WHERE id = ?', clientId);
  if (!client) throw new Error('Kunde nicht gefunden');
  const updates = { status };
  if (status === 'test' && (!client.paid_until || client.paid_until < today(client.timezone))) {
    updates.paid_until = addDays(today(client.timezone), Number(getSettings().trial_days) || 14);
  }
  run(
    "UPDATE clients SET status = ?, paid_until = COALESCE(?, paid_until), auto_paused = 0, updated_at = datetime('now') WHERE id = ?",
    status,
    updates.paid_until || null,
    clientId,
  );
  if (status === 'gekuendigt' && client.status !== 'gekuendigt') {
    run(
      "INSERT INTO client_meta (client_id, key, value) VALUES (?, 'cancelled_at', date('now')) ON CONFLICT(client_id, key) DO UPDATE SET value = excluded.value",
      clientId,
    );
  }
  logEvent('abo', `${client.name}: Status manuell auf "${STATUS_LABELS[status]}" gesetzt`, { clientId });
}

/** Kennzahlen fuers Dashboard. */
export function financeSummary() {
  const clients = all(`SELECT * FROM clients WHERE id IN ${REAL_CLIENTS}`);
  const grace = Number(getSettings().grace_days);
  let mrr = 0;
  const byStatus = Object.fromEntries(Object.keys(STATUS_LABELS).map((k) => [k, 0]));
  const overdue = [];
  for (const c of clients) {
    const status = evaluateStatus(c, today(c.timezone), grace);
    byStatus[status] = (byStatus[status] || 0) + 1;
    if (status === 'aktiv' || status === 'ueberfaellig') mrr += c.monthly_price_cents;
    if (status === 'ueberfaellig') overdue.push(c);
  }
  const monthStart = today().slice(0, 7);
  const paidOn = 'COALESCE(settled_on, paid_at)';
  const thisMonth = get(`SELECT COALESCE(SUM(amount_cents),0) AS s FROM payments WHERE open = 0 AND substr(${paidOn},1,7) = ?`, monthStart).s;
  const year = get(`SELECT COALESCE(SUM(amount_cents),0) AS s FROM payments WHERE open = 0 AND substr(${paidOn},1,4) = ?`, monthStart.slice(0, 4)).s;
  const potential = clients
    .filter((c) => evaluateStatus(c, today(c.timezone), grace) === 'test')
    .reduce((sum, c) => sum + c.monthly_price_cents, 0);
  return { mrr, byStatus, overdue, thisMonth, year, potential, total: clients.length };
}
