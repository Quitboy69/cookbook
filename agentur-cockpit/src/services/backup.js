import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';

export function backupDir() {
  return path.join(config.dataDir, 'backups');
}

function backupFiles() {
  const dir = backupDir();
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.startsWith('cockpit-') && f.endsWith('.db'))
    .sort();
}

/**
 * Sicherung der Datenbank nach data/backups/cockpit-JJJJ-MM-TT-HHMM.db.
 * Funktioniert auch, waehrend das Cockpit laeuft. Behaelt die letzten `keep` Sicherungen.
 */
export function backupDatabase({ keep = 30 } = {}) {
  const dir = backupDir();
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 16).replace('T', '-').replace(':', '');
  const target = path.join(dir, `cockpit-${stamp}.db`);
  if (!existsSync(target)) {
    const db = new DatabaseSync(config.dbFile);
    try {
      db.prepare('VACUUM INTO ?').run(target);
    } finally {
      db.close();
    }
  }
  const files = backupFiles();
  for (const f of files.slice(0, Math.max(0, files.length - keep))) rmSync(path.join(dir, f));
  return target;
}

/** Stunden seit der letzten Sicherung (Infinity, wenn es keine gibt). */
export function hoursSinceLastBackup() {
  const files = backupFiles();
  if (!files.length) return Infinity;
  const mtime = statSync(path.join(backupDir(), files[files.length - 1])).mtimeMs;
  return (Date.now() - mtime) / 3_600_000;
}
