// Sicherung der Datenbank: npm run backup  ->  data/backups/cockpit-JJJJ-MM-TT-HHMM.db
// Funktioniert auch, waehrend der Server laeuft. Das Cockpit sichert ausserdem einmal taeglich automatisch.
import { backupDatabase } from '../src/services/backup.js';

console.log(`✔ Sicherung erstellt: ${backupDatabase()}`);
