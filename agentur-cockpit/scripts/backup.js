// Sicherung der Datenbank: npm run backup  ->  data/backups/cockpit-JJJJ-MM-TT-HHMM.db
// Funktioniert auch, waehrend der Server laeuft.
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../src/config.js';

const dir = path.join(config.dataDir, 'backups');
mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().slice(0, 16).replace('T', '-').replace(':', '');
const target = path.join(dir, `cockpit-${stamp}.db`);
const db = new DatabaseSync(config.dbFile);
db.prepare('VACUUM INTO ?').run(target);
db.close();

// Nur die letzten 30 Sicherungen behalten
const files = readdirSync(dir).filter((f) => f.startsWith('cockpit-') && f.endsWith('.db')).sort();
for (const f of files.slice(0, Math.max(0, files.length - 30))) rmSync(path.join(dir, f));
console.log(`✔ Sicherung erstellt: ${target}`);
