import { backupDatabase, hoursSinceLastBackup } from './backup.js';
import { refreshAllStatuses } from './billing.js';
import { anonymizeOldBookings, sendReminders } from './bookings.js';
import { processAnalysisQueue } from './leads.js';
import { notifyAdmin } from './notify.js';
import { getSettings } from '../settings.js';

/** Hintergrundaufgaben: laufen automatisch, solange der Server laeuft. */
export function startJobs() {
  const safe = (name, fn) => async () => {
    try {
      await fn();
    } catch (err) {
      console.error(`[job ${name}]`, err);
    }
  };

  const billing = safe('abo', () => refreshAllStatuses((msg) => notifyAdmin(msg)));
  const reminders = safe('erinnerungen', sendReminders);
  const cleanup = safe('dsgvo', () => anonymizeOldBookings(getSettings().retention_days));
  const queue = safe('analyse', () => processAnalysisQueue());
  // Taegliche Sicherung der Datenbank (data/backups, die letzten 30 bleiben)
  const backup = safe('sicherung', () => {
    if (hoursSinceLastBackup() >= 24) backupDatabase();
  });

  billing();
  cleanup();
  backup();
  const timers = [
    setInterval(billing, 60 * 60 * 1000), // stuendlich
    setInterval(reminders, 15 * 60 * 1000), // alle 15 Minuten
    setInterval(cleanup, 24 * 60 * 60 * 1000), // taeglich
    setInterval(queue, 20 * 1000), // Analyse-Warteschlange
    setInterval(backup, 60 * 60 * 1000), // prueft stuendlich, sichert taeglich
  ];
  for (const t of timers) t.unref();
  return () => timers.forEach(clearInterval);
}
