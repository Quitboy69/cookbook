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

CREATE TABLE IF NOT EXISTS client_meta (
  client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  key       TEXT NOT NULL,
  value     TEXT,
  PRIMARY KEY (client_id, key)
);
CREATE TABLE IF NOT EXISTS products (
  id          INTEGER PRIMARY KEY,
  area        TEXT NOT NULL,
  name        TEXT NOT NULL,
  billing     TEXT NOT NULL DEFAULT 'monatlich',
  price_cents INTEGER NOT NULL DEFAULT 0,
  description TEXT,
  quota       INTEGER,
  active      INTEGER NOT NULL DEFAULT 1,
  sort        INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS client_items (
  id          INTEGER PRIMARY KEY,
  client_id   INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  product_id  INTEGER,
  area        TEXT,
  name        TEXT NOT NULL,
  price_cents INTEGER NOT NULL DEFAULT 0,
  quota       INTEGER,
  quote_id    INTEGER,
  started_at  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS quotes (
  id          INTEGER PRIMARY KEY,
  number      TEXT UNIQUE,
  client_id   INTEGER REFERENCES clients(id) ON DELETE SET NULL,
  lead_id     INTEGER,
  title       TEXT NOT NULL,
  intro       TEXT,
  items_json  TEXT NOT NULL DEFAULT '[]',
  status      TEXT NOT NULL DEFAULT 'entwurf',
  valid_until TEXT,
  decided_at  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS inquiries (
  id          INTEGER PRIMARY KEY,
  client_id   INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  email       TEXT,
  phone       TEXT,
  message     TEXT NOT NULL,
  category    TEXT,
  urgent      INTEGER NOT NULL DEFAULT 0,
  status      TEXT NOT NULL DEFAULT 'neu',
  source      TEXT NOT NULL DEFAULT 'formular',
  reply_draft TEXT,
  anonymized  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS inquiries_client ON inquiries(client_id, status);
CREATE TABLE IF NOT EXISTS social_posts (
  id           INTEGER PRIMARY KEY,
  client_id    INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  platform     TEXT NOT NULL DEFAULT 'instagram',
  format       TEXT NOT NULL DEFAULT 'beitrag',
  title        TEXT NOT NULL,
  caption      TEXT,
  hashtags     TEXT,
  planned_date TEXT,
  planned_time TEXT,
  status       TEXT NOT NULL DEFAULT 'idee',
  link         TEXT,
  reach        INTEGER,
  likes        INTEGER,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS social_posts_client ON social_posts(client_id, planned_date);
CREATE TABLE IF NOT EXISTS social_stats (
  id         INTEGER PRIMARY KEY,
  client_id  INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  month      TEXT NOT NULL,
  platform   TEXT NOT NULL,
  followers  INTEGER,
  reach      INTEGER,
  impressions INTEGER,
  engagement REAL,
  sentiment_pos INTEGER,
  sentiment_neu INTEGER,
  sentiment_neg INTEGER,
  UNIQUE (client_id, month, platform)
);
CREATE TABLE IF NOT EXISTS social_competitors (
  id        INTEGER PRIMARY KEY,
  client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  name      TEXT NOT NULL,
  platform  TEXT NOT NULL DEFAULT 'instagram',
  followers INTEGER,
  engagement REAL,
  note      TEXT
);
CREATE TABLE IF NOT EXISTS tasks (
  id         INTEGER PRIMARY KEY,
  client_id  INTEGER REFERENCES clients(id) ON DELETE CASCADE,
  area       TEXT NOT NULL DEFAULT 'allgemein',
  title      TEXT NOT NULL,
  details    TEXT,
  status     TEXT NOT NULL DEFAULT 'offen',
  priority   TEXT NOT NULL DEFAULT 'normal',
  assignee   TEXT,
  due_date   TEXT,
  minutes    INTEGER NOT NULL DEFAULT 0,
  done_at    TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS it_assets (
  id         INTEGER PRIMARY KEY,
  client_id  INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL DEFAULT 'geraet',
  name       TEXT NOT NULL,
  details    TEXT,
  expires_on TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS expenses (
  id           INTEGER PRIMARY KEY,
  spent_on     TEXT NOT NULL,
  category     TEXT NOT NULL,
  description  TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS client_logins (
  client_id     INTEGER PRIMARY KEY REFERENCES clients(id) ON DELETE CASCADE,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  last_login    TEXT
);
CREATE TABLE IF NOT EXISTS client_sessions (
  id         TEXT PRIMARY KEY,
  client_id  INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS rules (
  id            INTEGER PRIMARY KEY,
  client_id     INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  event         TEXT NOT NULL,
  cond_category TEXT,
  cond_urgent   INTEGER NOT NULL DEFAULT 0,
  cond_keyword  TEXT,
  steps_json    TEXT NOT NULL DEFAULT '[]',
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS executions (
  id          INTEGER PRIMARY KEY,
  workflow    TEXT NOT NULL,
  mode        TEXT NOT NULL DEFAULT 'webhook',
  status      TEXT NOT NULL DEFAULT 'ok',
  duration_ms INTEGER NOT NULL DEFAULT 0,
  detail      TEXT,
  client_id   INTEGER,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS executions_created ON executions(created_at);
CREATE TABLE IF NOT EXISTS mrr_snapshots (
  month      TEXT PRIMARY KEY,
  mrr_cents  INTEGER NOT NULL,
  clients    INTEGER NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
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

CREATE TABLE IF NOT EXISTS waitlist (
  id           INTEGER PRIMARY KEY,
  client_id    INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  service_id   INTEGER,
  service_name TEXT NOT NULL,
  name         TEXT NOT NULL,
  phone        TEXT,
  email        TEXT,
  date_from    TEXT NOT NULL,
  date_to      TEXT NOT NULL,
  daytime      TEXT NOT NULL DEFAULT 'egal',
  status       TEXT NOT NULL DEFAULT 'wartet',
  token        TEXT NOT NULL UNIQUE,
  booking_id   INTEGER,
  anonymized   INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS waitlist_client ON waitlist(client_id, status);

CREATE TABLE IF NOT EXISTS gaps (
  id           INTEGER PRIMARY KEY,
  client_id    INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL DEFAULT 'absage',
  service_id   INTEGER,
  service_name TEXT NOT NULL DEFAULT '',
  date         TEXT NOT NULL,
  start        TEXT NOT NULL,
  end          TEXT NOT NULL,
  value_cents  INTEGER,
  status       TEXT NOT NULL DEFAULT 'offen',
  wave         INTEGER NOT NULL DEFAULT 0,
  next_wave_at INTEGER,
  booking_id   INTEGER,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  closed_at    TEXT
);
CREATE INDEX IF NOT EXISTS gaps_open ON gaps(status, date);

CREATE TABLE IF NOT EXISTS offers (
  id          INTEGER PRIMARY KEY,
  gap_id      INTEGER NOT NULL REFERENCES gaps(id) ON DELETE CASCADE,
  waitlist_id INTEGER NOT NULL REFERENCES waitlist(id) ON DELETE CASCADE,
  service_id  INTEGER NOT NULL,
  start       TEXT NOT NULL,
  token       TEXT NOT NULL UNIQUE,
  status      TEXT NOT NULL DEFAULT 'offen',
  mailed      INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (gap_id, waitlist_id)
);
`;

export function openDb(file = config.dbFile) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

/** Spalten, die nach der ersten Version dazugekommen sind. */
function migrate(db) {
  const addColumn = (table, column, definition) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  };
  addColumn('payments', 'items_json', 'TEXT');
  addColumn('leads', 'source_note', 'TEXT');
  addColumn('payments', 'open', 'INTEGER NOT NULL DEFAULT 0');
  addColumn('payments', 'settled_on', 'TEXT');
  addColumn('bookings', 'attendance', 'TEXT');
  addColumn('bookings', 'price_cents', 'INTEGER'); // Preis zum Zeitpunkt der Buchung (mit Vorteil)
  addColumn('bookings', 'gap_id', 'INTEGER'); // gerettete Luecke
  addColumn('bookings', 'combo', 'TEXT'); // gemeinsame Kennung von Kombi-Terminen (ohne Bezug zum anderen Betrieb)
  addColumn('products', 'hint', 'TEXT'); // Notiz nur fuer die Agentur
  addColumn('bookings', 'lang', 'TEXT'); // Sprache der Kundschaft fuer Bestaetigung und Erinnerung
  addColumn('waitlist', 'lang', 'TEXT');
  addColumn('quotes', 'signed_name', 'TEXT');
  addColumn('quotes', 'signature', 'TEXT'); // Unterschrift als SVG-Pfad
  addColumn('quotes', 'signed_at', 'TEXT');
  addColumn('quotes', 'token', 'TEXT'); // Link zum Unterschreiben (/angebot/<token>)
  addColumn('clients', 'lat', 'REAL');
  addColumn('clients', 'lon', 'REAL');
  // Frueher war Deutschland voreingestellt. Vierstellige Postleitzahlen gibt es dort nicht: Oesterreich, sonst stehen
  // der falsche Steuerhinweis auf Rechnungen und die falsche Vorwahl in WhatsApp-Links.
  db.exec(`UPDATE settings SET value = 'AT' WHERE key = 'country' AND value = 'DE' AND EXISTS (SELECT 1 FROM settings WHERE key = 'agency_postcode' AND trim(value) GLOB '[1-9][0-9][0-9][0-9]');
    UPDATE settings SET value = 'Europe/Vienna' WHERE key = 'default_timezone' AND value = 'Europe/Berlin' AND EXISTS (SELECT 1 FROM settings WHERE key = 'country' AND value = 'AT');
    UPDATE clients SET timezone = 'Europe/Vienna' WHERE timezone = 'Europe/Berlin' AND trim(postcode) GLOB '[1-9][0-9][0-9][0-9]'`);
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

/** Gehoert dieser Betrieb zu einer Vorfuehrung? */
export const isDemoClient = (id) => Boolean(get("SELECT 1 AS x FROM client_meta WHERE client_id = ? AND key = 'demo' AND value = '1'", id));
/** Alle echten Kunden ohne die Betriebe aus Vorfuehrungen – fuer Zahlen, Listen und Auswertungen: `client_id IN ${REAL_CLIENTS}`. */
export const REAL_CLIENTS = "(SELECT id FROM clients WHERE id NOT IN (SELECT client_id FROM client_meta WHERE key = 'demo' AND value = '1'))";

let txDepth = 0;

/**
 * Fuehrt fn (synchron) in einer Transaktion aus. Verschachtelt nutzbar:
 * innere Aufrufe werden zu SAVEPOINTs, ein Fehler rollt nur ihren Teil zurueck.
 */
export function tx(fn) {
  const c = conn();
  const nested = txDepth > 0;
  const sp = `sp${txDepth}`;
  c.exec(nested ? `SAVEPOINT ${sp}` : 'BEGIN IMMEDIATE');
  txDepth++;
  try {
    const result = fn();
    c.exec(nested ? `RELEASE ${sp}` : 'COMMIT');
    return result;
  } catch (err) {
    if (nested) {
      c.exec(`ROLLBACK TO ${sp}`);
      c.exec(`RELEASE ${sp}`);
    } else c.exec('ROLLBACK');
    throw err;
  } finally {
    txDepth--;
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
