import { createHmac, timingSafeEqual } from 'node:crypto';
import { get, logEvent } from '../db.js';
import { recordPayment, setClientStatus } from './billing.js';
import { notifyAdmin } from './notify.js';

/**
 * Optional: Stripe-Webhook. Verknuepfung ueber die Stripe-Kunden-ID (cus_...),
 * die du beim Kunden im Cockpit hinterlegst.
 */
export function verifyStripeSignature(payload, header, secret, toleranceSec = 300, nowSec = Math.floor(Date.now() / 1000)) {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(
    String(header)
      .split(',')
      .map((p) => p.split('='))
      .filter((p) => p.length === 2)
      .map(([k, v]) => [k.trim(), v.trim()]),
  );
  const signatures = String(header)
    .split(',')
    .filter((p) => p.trim().startsWith('v1='))
    .map((p) => p.trim().slice(3));
  const t = Number(parts.t);
  if (!t || Math.abs(nowSec - t) > toleranceSec || !signatures.length) return false;
  const expected = createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex');
  return signatures.some((sig) => sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected)));
}

export function handleStripeEvent(event) {
  const obj = event?.data?.object || {};
  const customerId = obj.customer;
  const client = customerId ? get('SELECT * FROM clients WHERE stripe_customer_id = ?', customerId) : null;
  if (!client) return { handled: false, reason: 'Kein Kunde mit dieser Stripe-ID' };

  switch (event.type) {
    case 'invoice.paid':
    case 'invoice.payment_succeeded': {
      const periodEnd = obj.lines?.data?.[0]?.period?.end;
      const periodTo = periodEnd ? new Date((periodEnd - 1) * 1000).toISOString().slice(0, 10) : null;
      const id = recordPayment(client.id, {
        amountCents: obj.amount_paid ?? obj.total ?? client.monthly_price_cents,
        method: 'stripe',
        externalRef: `stripe:${obj.id}`,
        note: obj.number ? `Stripe-Rechnung ${obj.number}` : 'Stripe',
        periodTo,
      });
      return { handled: true, paymentId: id };
    }
    case 'invoice.payment_failed':
      logEvent('zahlung', `${client.name}: Stripe-Zahlung fehlgeschlagen`, { clientId: client.id });
      notifyAdmin(`⚠️ Zahlung fehlgeschlagen: ${client.name}`);
      return { handled: true };
    case 'customer.subscription.deleted':
      setClientStatus(client.id, 'gekuendigt');
      notifyAdmin(`❌ Abo gekündigt (Stripe): ${client.name}`);
      return { handled: true };
    default:
      return { handled: false, reason: 'Ereignis ignoriert' };
  }
}
