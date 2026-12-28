import { get, logEvent, run } from '../db.js';
import { labels } from '../lib/i18n.js';
import { analyzeWebsite, computeLeadScore } from './analyzer.js';
import { track } from './automations.js';

export const LEAD_STATUS = labels({
  neu: 'Neu',
  analysiert: 'Analysiert',
  kontaktiert: 'Kontaktiert',
  interessiert: 'Interessiert / Demo',
  gewonnen: 'Gewonnen',
  verloren: 'Kein Interesse',
  ungeeignet: 'Ungeeignet (hat schon Buchung)',
});

/** Website eines Leads pruefen und Ergebnis speichern. */
export async function analyzeLead(leadId, opts = {}) {
  const lead = get('SELECT * FROM leads WHERE id = ?', leadId);
  if (!lead) throw new Error('Lead nicht gefunden');
  const analysis = await analyzeWebsite(lead.website, opts);
  const leadScore = computeLeadScore(lead, analysis);
  // Socials von der Website uebernehmen, falls noch leer
  const insta = lead.instagram || analysis.socials?.instagram || null;
  let status = lead.status;
  if (status === 'neu') status = analysis.booking?.detected ? 'ungeeignet' : 'analysiert';
  run(
    `UPDATE leads SET analysis_json = ?, analyzed_at = datetime('now'), analysis_queued = 0, web_score = ?, lead_score = ?,
       has_booking = ?, booking_provider = ?, instagram = ?, status = ?, updated_at = datetime('now') WHERE id = ?`,
    JSON.stringify(analysis),
    analysis.hasWebsite ? analysis.webScore : null,
    leadScore,
    analysis.booking?.detected ? 1 : 0,
    analysis.booking?.provider || null,
    insta,
    status,
    leadId,
  );
  logEvent(
    'analyse',
    `${lead.name}: ${analysis.booking?.detected ? `hat bereits ${analysis.booking.provider}` : 'keine Online-Buchung'}, Website-Score ${analysis.hasWebsite ? analysis.webScore : '–'}`,
    { leadId },
  );
  return analysis;
}

let queueRunning = false;

/** Arbeitet vorgemerkte Analysen nacheinander ab (schont fremde Server). */
export async function processAnalysisQueue({ max = 25, delayMs = 1500 } = {}) {
  if (queueRunning) return 0;
  queueRunning = true;
  let done = 0;
  try {
    for (let i = 0; i < max; i++) {
      const next = get('SELECT id FROM leads WHERE analysis_queued = 1 ORDER BY id LIMIT 1');
      if (!next) break;
      try {
        await track('analyse', 'warteschlange', () => analyzeLead(next.id));
      } catch (err) {
        run('UPDATE leads SET analysis_queued = 0 WHERE id = ?', next.id);
        logEvent('analyse', `Analyse fehlgeschlagen: ${err.message}`, { leadId: next.id });
      }
      done++;
      await new Promise((r) => setTimeout(r, delayMs));
    }
  } finally {
    queueRunning = false;
  }
  return done;
}

export function queuedCount() {
  return get('SELECT COUNT(*) AS n FROM leads WHERE analysis_queued = 1').n;
}
