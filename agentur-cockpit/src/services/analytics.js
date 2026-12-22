// Kennzahlen wie in SaaS-Dashboards: MRR, ARR, Churn, Umsatzverlauf, Budget & Ausgaben.
import { REAL_CLIENTS, all, get, run } from '../db.js';
import { addMonths, today } from '../lib/dates.js';
import { labels } from '../lib/i18n.js';
import { getSettings } from '../settings.js';
import { financeSummary } from './billing.js';

/** Budget-Posten aus dem Businessplan (frei aenderbar in den Einstellungen). */
export const BUDGET_CATEGORIES = labels({
  website_branding: ['Website & Branding', 200],
  software: ['Software & Tools', 300],
  gewerbe: ['Gewerbe & Administration', 300],
  marketing: ['Marketing & Kundengewinnung', 500],
  weiterbildung: ['Weiterbildung', 300],
  sonstiges: ['Sonstige Ausgaben', 200],
});

export function budgetFor(key, s = getSettings()) {
  const v = s[`budget_${key}`];
  return v !== undefined && v !== '' ? Number(v) * 100 : BUDGET_CATEGORIES[key][1] * 100;
}

/** MRR des laufenden Monats festhalten (fuer den Verlauf). */
export function snapshotMrr() {
  const f = financeSummary();
  const paying = (f.byStatus.aktiv || 0) + (f.byStatus.ueberfaellig || 0);
  run(
    "INSERT INTO mrr_snapshots (month, mrr_cents, clients) VALUES (?, ?, ?) ON CONFLICT(month) DO UPDATE SET mrr_cents = excluded.mrr_cents, clients = excluded.clients, updated_at = datetime('now')",
    today().slice(0, 7),
    f.mrr,
    paying,
  );
}

export function months(count = 12) {
  const start = `${today().slice(0, 7)}-01`;
  return Array.from({ length: count }, (_, i) => addMonths(start, i - count + 1).slice(0, 7));
}

/** Umsatz je Monat (Abo vs. einmalig) + MRR-Verlauf. */
export function revenueSeries(count = 12) {
  const ms = months(count);
  const rows = all(
    `SELECT substr(COALESCE(settled_on, paid_at),1,7) AS m, SUM(CASE WHEN period_from IS NULL THEN 0 ELSE amount_cents END) AS abo,
            SUM(CASE WHEN period_from IS NULL THEN amount_cents ELSE 0 END) AS einmalig
     FROM payments WHERE open = 0 AND substr(COALESCE(settled_on, paid_at),1,7) >= ? GROUP BY m`,
    ms[0],
  );
  const byMonth = Object.fromEntries(rows.map((r) => [r.m, r]));
  // Rechnung mit erstem Monat und einmaligen Leistungen: den einmaligen Teil richtig zuordnen
  for (const p of all("SELECT items_json, substr(COALESCE(settled_on, paid_at),1,7) AS m FROM payments WHERE open = 0 AND period_from IS NOT NULL AND items_json IS NOT NULL AND substr(COALESCE(settled_on, paid_at),1,7) >= ?", ms[0])) {
    const once = JSON.parse(p.items_json).filter((i) => !i.abo).reduce((n, i) => n + i.price_cents * (i.qty || 1), 0);
    byMonth[p.m].abo -= once;
    byMonth[p.m].einmalig += once;
  }
  const snaps = Object.fromEntries(all('SELECT * FROM mrr_snapshots WHERE month >= ?', ms[0]).map((r) => [r.month, r]));
  const exp = Object.fromEntries(
    all('SELECT substr(spent_on,1,7) AS m, SUM(amount_cents) AS s FROM expenses WHERE substr(spent_on,1,7) >= ? GROUP BY m', ms[0]).map((r) => [r.m, r.s]),
  );
  return ms.map((m) => ({
    month: m,
    abo: byMonth[m]?.abo || 0,
    einmalig: byMonth[m]?.einmalig || 0,
    mrr: snaps[m]?.mrr_cents ?? null,
    ausgaben: exp[m] || 0,
  }));
}

export function saasKpis() {
  const f = financeSummary();
  const paying = (f.byStatus.aktiv || 0) + (f.byStatus.ueberfaellig || 0);
  const lastMonth = addMonths(`${today().slice(0, 7)}-01`, -1).slice(0, 7);
  const prev = get('SELECT mrr_cents FROM mrr_snapshots WHERE month = ?', lastMonth)?.mrr_cents;
  const cancelled30 = get(
    "SELECT COUNT(*) AS n FROM client_meta WHERE key = 'cancelled_at' AND value >= date('now', '-30 days')",
  ).n;
  const churn = paying + cancelled30 ? Math.round((cancelled30 / (paying + cancelled30)) * 1000) / 10 : 0;
  const leadsTotal = get('SELECT COUNT(*) AS n FROM leads').n;
  const won = get('SELECT COUNT(*) AS n FROM leads WHERE client_id IS NOT NULL').n;
  const openInvoices = get('SELECT COUNT(*) AS n, COALESCE(SUM(amount_cents),0) AS s FROM payments WHERE open = 1');
  return {
    mrr: f.mrr,
    arr: f.mrr * 12,
    arpu: paying ? Math.round(f.mrr / paying) : 0,
    paying,
    mrrGrowth: prev ? Math.round(((f.mrr - prev) / prev) * 1000) / 10 : null,
    churn,
    cancelled30,
    conversion: leadsTotal ? Math.round((won / leadsTotal) * 1000) / 10 : 0,
    leadsTotal,
    won,
    openInvoices,
    finance: f,
  };
}

export function planDistribution() {
  return all(
    `SELECT plan_name AS name, COUNT(*) AS n, SUM(monthly_price_cents) AS mrr FROM clients WHERE status IN ('aktiv','ueberfaellig','test') AND id IN ${REAL_CLIENTS} GROUP BY plan_name ORDER BY mrr DESC`,
  );
}

export function areaDistribution() {
  return all("SELECT area, COUNT(*) AS n, SUM(price_cents) AS mrr FROM client_items GROUP BY area ORDER BY mrr DESC");
}

export function geoDistribution() {
  return all(`SELECT COALESCE(NULLIF(city,''),'ohne Ort') AS city, COUNT(*) AS n FROM clients WHERE id IN ${REAL_CLIENTS} GROUP BY city ORDER BY n DESC LIMIT 10`);
}

export function newClientsPerMonth(count = 12) {
  const ms = months(count);
  const rows = Object.fromEntries(
    all(`SELECT substr(created_at,1,7) AS m, COUNT(*) AS n FROM clients WHERE substr(created_at,1,7) >= ? AND id IN ${REAL_CLIENTS} GROUP BY m`, ms[0]).map((r) => [r.m, r.n]),
  );
  return ms.map((m) => ({ month: m, n: rows[m] || 0 }));
}

export function budgetOverview() {
  const s = getSettings();
  const spent = Object.fromEntries(all('SELECT category, SUM(amount_cents) AS s FROM expenses GROUP BY category').map((r) => [r.category, r.s]));
  const rows = Object.entries(BUDGET_CATEGORIES).map(([key, [label]]) => ({ key, label, budget: budgetFor(key, s), spent: spent[key] || 0 }));
  const totalBudget = rows.reduce((n, r) => n + r.budget, 0);
  const totalSpent = rows.reduce((n, r) => n + r.spent, 0);
  const income = get('SELECT COALESCE(SUM(amount_cents),0) AS s FROM payments WHERE open = 0').s;
  return { rows, totalBudget, totalSpent, income, profit: income - totalSpent };
}

/** Planrechnung wie im Businessplan: Anzahl Kunden x Preis. */
export function planCalc(items) {
  let monthly = 0;
  let once = 0;
  for (const it of items) {
    const sum = it.count * it.price_cents;
    if (it.billing === 'monatlich') monthly += sum;
    else once += sum;
  }
  return { monthly, yearly: monthly * 12 + once, once };
}
