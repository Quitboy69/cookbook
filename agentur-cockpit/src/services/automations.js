// Automationen wie in n8n/Make: Ausfuehrungsprotokoll, Webhook-Trigger, Weiterleitung an andere Tools.
import { randomBytes } from 'node:crypto';
import { config } from '../config.js';
import { REAL_CLIENTS, all, get, insertRow, run } from '../db.js';
import { labels, t } from '../lib/i18n.js';
import { assertPublicUrl } from '../lib/safe-fetch.js';
import { sourceLabel } from '../lib/sources.js';
import { getSettings, saveInternalSettings } from '../settings.js';

const STARTED = Date.now();

/** Alle Ablaeufe, die das Cockpit automatisch ausfuehrt (Anzeige unter "Automationen"). */
export const WORKFLOWS = labels({
  buchung: {
    label: 'Online-Terminbuchung',
    trigger: 'Webhook',
    steps: ['Buchungsseite / Widget', 'Freie Zeit prüfen', 'Termin speichern', 'Bestätigung an Kunde', 'Info an Betrieb', 'Kalender-Abo', 'Weiterleitung (HTTP)'],
  },
  anfrage: {
    label: 'Anfrage → CRM',
    trigger: 'Webhook',
    steps: ['Kontaktformular', 'Kategorie erkennen (KI)', 'Eingangsbestätigung', 'Antwortentwurf (KI)', 'Übersicht für Betrieb', 'Weiterleitung (HTTP)'],
  },
  retter: {
    label: 'Lücken-Retter',
    trigger: 'Absage',
    steps: ['Absage erkennen', 'Passende Warteliste suchen', 'Die ersten 3 anschreiben', 'Nach 15 Min. alle', 'Blitz-Termin online', 'Zusage mit 1 Klick', 'Info an Betrieb'],
  },
  erinnerung: {
    label: 'Termin-Erinnerungen',
    trigger: 'Zeitplan · 15 Min.',
    steps: ['Termine morgen suchen', 'Erinnerung per E-Mail', 'Als erinnert markieren'],
  },
  abo: {
    label: 'Abo-Überwachung (Kill-Switch)',
    trigger: 'Zeitplan · stündlich',
    steps: ['Zahlstatus prüfen', 'Kulanzfrist', 'Bot pausieren / freischalten', 'Nachricht an dich'],
  },
  analyse: {
    label: 'Lead-Analyse',
    trigger: 'Warteschlange',
    steps: ['Website laden', 'Buchungssystem erkennen', 'Schwächen bewerten', 'Lead-Score'],
  },
  lead: {
    label: 'Lead-Eingang (Webhook)',
    trigger: 'Webhook',
    steps: ['POST /lead', 'Lead anlegen', 'Website-Check einreihen'],
  },
  ticket: {
    label: 'Support-Ticket (Webhook)',
    trigger: 'Webhook',
    steps: ['POST /ticket', 'Aufgabe anlegen', 'Nachricht an dich'],
  },
  kunde: {
    label: 'Kunden-Update (Webhook)',
    trigger: 'Webhook',
    steps: ['POST /kunde', 'Kontaktdaten prüfen', 'Kunde aktualisieren'],
  },
  daten: {
    label: 'Integrations-Daten (Webhook)',
    trigger: 'Webhook',
    steps: ['POST /daten', 'Social-Kennzahlen prüfen', 'Statistik speichern'],
  },
  sicherung: {
    label: 'Datensicherung',
    trigger: 'Zeitplan · täglich',
    steps: ['Datenbank sichern', 'Alte Sicherungen löschen'],
  },
  dsgvo: {
    label: 'DSGVO-Bereinigung',
    trigger: 'Zeitplan · täglich',
    steps: ['Alte Termine anonymisieren', 'Alte Anfragen anonymisieren'],
  },
  zahlung: {
    label: 'Stripe-Zahlungen',
    trigger: 'Webhook',
    steps: ['Signatur prüfen', 'Zahlung buchen', 'Bot freischalten'],
  },
});

const MODES = labels({ manuell: 'Von Hand', test: 'Von Hand', anfrage: 'Anfrage', buchung: 'Buchung', storno: 'Storno', weiterleitung: 'Weiterleitung', zeitplan: 'Zeitplan', absage: 'Absage', leerlauf: 'Freie Zeit', 'website-check': 'Website-Check' });
/** Wodurch ein Lauf gestartet wurde */
export const modeLabel = (mode) => MODES[mode] || sourceLabel(mode);

/** Ausfuehrung protokollieren (Dauer, Erfolg) – wie die "Execution History" in n8n. */
export async function track(workflow, mode, fn, { clientId = null } = {}) {
  const start = performance.now();
  try {
    const result = await fn();
    logExecution(workflow, mode, 'ok', performance.now() - start, null, clientId);
    return result;
  } catch (err) {
    logExecution(workflow, mode, 'fehler', performance.now() - start, String(err?.message || err).slice(0, 300), clientId);
    throw err;
  }
}

export function logExecution(workflow, mode, status, durationMs, detail = null, clientId = null) {
  try {
    insertRow('executions', { workflow, mode, status, duration_ms: Math.round(durationMs), detail, client_id: clientId });
    if (Math.random() < 0.02) run("DELETE FROM executions WHERE created_at < datetime('now', '-90 days')");
  } catch {
    // Protokoll darf nie den eigentlichen Ablauf stoppen
  }
}

export function workflowStats(days = 7) {
  const rows = all(
    `SELECT workflow, COUNT(*) AS runs, SUM(status = 'ok') AS ok, AVG(duration_ms) AS avg_ms, MAX(created_at) AS last_run
     FROM executions WHERE created_at >= datetime('now', ?) GROUP BY workflow`,
    `-${days} days`,
  );
  return Object.fromEntries(rows.map((r) => [r.workflow, r]));
}

export function systemOverview(days = 7) {
  const t = get(
    "SELECT COUNT(*) AS runs, SUM(status = 'ok') AS ok, AVG(duration_ms) AS avg_ms FROM executions WHERE created_at >= datetime('now', ?)",
    `-${days} days`,
  );
  const mails = get(
    "SELECT COUNT(*) AS total, SUM(status = 'fehler') AS errors FROM outbox WHERE created_at >= datetime('now', ?)",
    `-${days} days`,
  );
  return {
    uptimeMs: Date.now() - STARTED,
    runs: t.runs || 0,
    successRate: t.runs ? Math.round((t.ok / t.runs) * 1000) / 10 : 100,
    errors: (t.runs || 0) - (t.ok || 0),
    avgMs: Math.round(t.avg_ms || 0),
    mails: mails.total || 0,
    mailErrors: mails.errors || 0,
  };
}

export function recentExecutions(limit = 40) {
  return all(
    `SELECT e.*, c.name AS client_name FROM executions e LEFT JOIN clients c ON c.id = e.client_id WHERE e.client_id IS NULL OR e.client_id IN ${REAL_CLIENTS} ORDER BY e.id DESC LIMIT ?`,
    limit,
  );
}

/** Geheimer Schluessel fuer eingehende Webhooks (n8n, Make, Zapier, Formulare). */
export function webhookToken() {
  let token = getSettings().webhook_token;
  if (!token) {
    token = randomBytes(18).toString('base64url');
    saveInternalSettings({ webhook_token: token });
  }
  return token;
}

export function webhookUrls() {
  const base = `${config.baseUrl}/hook/${webhookToken()}`;
  return {
    lead: `${base}/lead`,
    anfrage: `${base}/anfrage`,
    ticket: `${base}/ticket`,
    kunde: `${base}/kunde`,
    daten: `${base}/daten`,
  };
}

/**
 * Ereignis an ein anderes Tool weiterleiten (Slack, Google Sheets ueber Apps Script, n8n, Make, Zapier).
 * Das Feld "text" sorgt dafuer, dass Slack-Webhooks die Nachricht direkt anzeigen.
 */
export async function forwardEvent(client, type, data, url) {
  if (!url) return false;
  const start = performance.now();
  try {
    await assertPublicUrl(url);
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': config.userAgent },
      body: JSON.stringify({ event: type, client: client.name, text: `${client.name}: ${data.summary || type}`, ...data }),
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    logExecution(type, 'weiterleitung', 'ok', performance.now() - start, null, client.id);
    return true;
  } catch (err) {
    logExecution(type, 'weiterleitung', 'fehler', performance.now() - start, `Weiterleitung: ${err.message}`.slice(0, 300), client.id);
    return false;
  }
}

export function formatDuration(ms) {
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return d ? t`${d} Tg. ${h} Std.` : h ? t`${h} Std. ${m} Min.` : t`${m} Min.`;
}
