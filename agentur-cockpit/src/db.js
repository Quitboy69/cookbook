import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  id         TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS leads (
  id               INTEGER PRIMARY KEY,
  source           TEXT NOT NULL DEFAULT 'manuell',
  source_ref       TEXT UNIQUE,
  name             TEXT NOT NULL,
  category         TEXT,
  street           TEXT,
  postcode         TEXT,
  city             TEXT,
  phone            TEXT,
  email            TEXT,
  website          TEXT,
  instagram        TEXT,
  lat              REAL,
  lon              REAL,
  opening_hours    TEXT,
  status           TEXT NOT NULL DEFAULT 'neu',
  has_booking      INTEGER,
  booking_provider TEXT,
  web_score        INTEGER,
  lead_score       INTEGER,
  analysis_json    TEXT,
  analyzed_at      TEXT,
  analysis_queued  INTEGER NOT NULL DEFAULT 0,
  ai_summary       TEXT,
  outreach_text    TEXT,
  notes            TEXT,
  next_action_at   TEXT,
  client_id        INTEGER,
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS leads_status ON leads(status);

CREATE TABLE IF NOT EXISTS clients (
  id                  INTEGER PRIMARY KEY,
  lead_id             INTEGER,
  name                TEXT NOT NULL,
  slug                TEXT NOT NULL UNIQUE,
  category            TEXT,
  contact_person      TEXT,
  street              TEXT,
  postcode            TEXT,
  city                TEXT,
  phone               TEXT,
  email               TEXT,
  website             TEXT,
  notify_email        TEXT,
  timezone            TEXT NOT NULL DEFAULT 'Europe/Berlin',
  opening_hours_json  TEXT NOT NULL DEFAULT '{}',
  closed_dates        TEXT NOT NULL DEFAULT '',
  capacity            INTEGER NOT NULL DEFAULT 1,
  slot_interval       INTEGER NOT NULL DEFAULT 15,
  min_notice_hours    INTEGER NOT NULL DEFAULT 2,
  max_days_ahead      INTEGER NOT NULL DEFAULT 30,
  greeting            TEXT,
  faq                 TEXT,
  about               TEXT,
  brand_color         TEXT NOT NULL DEFAULT '#4f46e5',
  privacy_url         TEXT,
  imprint_text        TEXT,
  bot_key             TEXT NOT NULL UNIQUE,
  calendar_token      TEXT NOT NULL UNIQUE,
  plan_name           TEXT NOT NULL DEFAULT 'Starter',
  monthly_price_cents INTEGER NOT NULL DEFAULT 4900,
  setup_fee_cents     INTEGER NOT NULL DEFAULT 0,
  status              TEXT NOT NULL DEFAULT 'test',
  auto_paused         INTEGER NOT NULL DEFAULT 0,
  started_at          TEXT,
  paid_until          TEXT,
  stripe_customer_id  TEXT,
  notes               TEXT,
  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS services (
  id           INTEGER PRIMARY KEY,
  client_id    INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  duration_min INTEGER NOT NULL DEFAULT 30,
  price_cents  INTEGER,
  description  TEXT,
  active       INTEGER NOT NULL DEFAULT 1,
  sort         INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS services_client ON services(client_id);

CREATE TABLE IF NOT EXISTS bookings (
  id             INTEGER PRIMARY KEY,
  client_id      INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  service_id     INTEGER,
  service_name   TEXT NOT NULL,
  date           TEXT NOT NULL,
  start          TEXT NOT NULL,
  end            TEXT NOT NULL,
  customer_name  TEXT NOT NULL,
  customer_phone TEXT,
  customer_email TEXT,
  note           TEXT,
  status         TEXT NOT NULL DEFAULT 'bestaetigt',
  source         TEXT NOT NULL DEFAULT 'widget',
  cancel_token   TEXT NOT NULL UNIQUE,
  reminder_sent  INTEGER NOT NULL DEFAULT 0,
  anonymized     INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS bookings_client_date ON bookings(client_id, date);

CREATE TABLE IF NOT EXISTS payments (
  id           INTEGER PRIMARY KEY,
  client_id    INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  amount_cents INTEGER NOT NULL,
  paid_at      TEXT NOT NULL,
  period_from  TEXT,
  period_to    TEXT,
  method       TEXT NOT NULL DEFAULT 'ueberweisung',
  invoice_no   TEXT UNIQUE,
  note         TEXT,
  external_ref TEXT UNIQUE,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS events (
  id         INTEGER PRIMARY KEY,
  type       TEXT NOT NULL,
  message    TEXT NOT NULL,
  client_id  INTEGER,
  lead_id    INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS outbox (
  id         INTEGER PRIMARY KEY,
  recipient  TEXT NOT NULL,
  subject    TEXT NOT NULL,
  body       TEXT NOT NULL,
  status     TEXT NOT NULL,
  error      TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

export function openDb(file = config.dbFile) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  return db;
}

let db = null;
const cache = new Map();

/** Ersetzt die Datenbank (fuer Tests mit ':memory:'). */
export function useDb(instance) {
  db = instance;
  cache.clear();
}

function conn() {
  if (!db) useDb(openDb());
  return db;
}

function stmt(sql) {
  let s = cache.get(sql);
  if (!s) {
    s = conn().prepare(sql);
    cache.set(sql, s);
  }
  return s;
}

export const all = (sql, ...params) => stmt(sql).all(...params);
export const get = (sql, ...params) => stmt(sql).get(...params);
export const run = (sql, ...params) => stmt(sql).run(...params);

/** Fuehrt fn in einer Transaktion aus. */
export function tx(fn) {
  const c = conn();
  c.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    c.exec('COMMIT');
    return result;
  } catch (err) {
    c.exec('ROLLBACK');
    throw err;
  }
}

/** Baut ein UPDATE aus einem Objekt mit erlaubten Spalten. */
export function updateRow(table, id, data, allowed) {
  const keys = Object.keys(data).filter((k) => allowed.includes(k) && data[k] !== undefined);
  if (!keys.length) return;
  const sets = keys.map((k) => `${k} = ?`).join(', ');
  const values = keys.map((k) => data[k]);
  const touch = table === 'leads' || table === 'clients' ? ", updated_at = datetime('now')" : '';
  conn().prepare(`UPDATE ${table} SET ${sets}${touch} WHERE id = ?`).run(...values, id);
}

export function insertRow(table, data) {
  const keys = Object.keys(data);
  const sql = `INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`;
  const res = conn().prepare(sql).run(...keys.map((k) => (data[k] === undefined ? null : data[k])));
  return Number(res.lastInsertRowid);
}

export function logEvent(type, message, { clientId = null, leadId = null } = {}) {
  run('INSERT INTO events (type, message, client_id, lead_id) VALUES (?, ?, ?, ?)', type, message, clientId, leadId);
}
