import { snapshotMrr } from './analytics.js';
import { logExecution, track } from './automations.js';
import { backupDatabase, hoursSinceLastBackup } from './backup.js';
import { refreshAllStatuses } from './billing.js';
import { anonymizeOldBookings, sendReminders } from './bookings.js';
import { anonymizeOldInquiries } from './inquiries.js';
import { processAnalysisQueue } from './leads.js';
import { locateClients } from './network.js';
import { notifyAdmin } from './notify.js';
import { anonymizeWaitlist, retterTick } from './retter.js';
import { getSettings } from '../settings.js';
import { cleanupShows } from './show.js';

/** Hintergrundaufgaben: laufen automatisch, solange der Server laeuft. */
export function startJobs() {
  const safe = (name, fn) => async () => {
    try {
      await fn();
    } catch (err) {
      console.error(`[job ${name}]`, err);
    }
  };

  const billing = safe('abo', () =>
    track('abo', 'zeitplan', () => {
      refreshAllStatuses((msg) => notifyAdmin(msg));
      snapshotMrr(); // MRR-Verlauf fuer das Finanz-Dashboard
    }),
  );
  const reminders = safe('erinnerungen', async () => {
    const t0 = performance.now();
    const sent = await sendReminders();
    if (sent) logExecution('erinnerung', 'zeitplan', 'ok', performance.now() - t0, `Verschickte Erinnerungen: ${sent}`);
  });
  const cleanup = safe('dsgvo', () =>
    track('dsgvo', 'zeitplan', () => {
      const days = getSettings().retention_days;
      anonymizeOldBookings(days);
      anonymizeOldInquiries(days);
      anonymizeWaitlist(days);
      cleanupShows(); // Vorfuehrungen, aus denen nichts wurde
    }),
  );
  const queue = safe('analyse', () => processAnalysisQueue());
  const retter = safe('retter', () => retterTick()); // naechste Welle, Ablauf, Automatik am Morgen
  const places = safe('karte', () => locateClients()); // Adressen der Kunden einmal nachschlagen (Karte, Gehminuten)
  // Taegliche Sicherung der Datenbank (data/backups, die letzten 30 bleiben)
  const backup = safe('sicherung', () => {
    if (hoursSinceLastBackup() >= 24) return track('sicherung', 'zeitplan', () => backupDatabase());
  });

  billing();
  cleanup();
  backup();
  const timers = [
    setInterval(billing, 60 * 60 * 1000), // stuendlich
    setInterval(reminders, 15 * 60 * 1000), // alle 15 Minuten
    setInterval(cleanup, 24 * 60 * 60 * 1000), // taeglich
    setInterval(queue, 20 * 1000), // Analyse-Warteschlange
    setInterval(retter, 60 * 1000), // Luecken-Retter: jede Minute
    setInterval(places, 60 * 1000), // hoechstens eine Adresse pro Minute
    setInterval(backup, 60 * 60 * 1000), // prueft stuendlich, sichert taeglich
  ];
  for (const t of timers) t.unref();
  return () => timers.forEach(clearInterval);
}
