import { createClient, type Client, type InValue } from "@libsql/client";
import { mkdirSync } from "node:fs";
import path from "node:path";

const url = process.env.DATABASE_URL || "file:data/resa.db";
if (url.startsWith("file:")) {
  mkdirSync(path.dirname(path.resolve(process.cwd(), url.slice(5))), { recursive: true });
}

const g = globalThis as unknown as { __db?: Client; __dbReady?: Promise<void> };
export const db: Client =
  g.__db ?? createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN || undefined });
g.__db = db;

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    business_name TEXT NOT NULL DEFAULT 'Mon Institut',
    tagline TEXT NOT NULL DEFAULT 'Réservez votre soin en quelques clics',
    description TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    legal_name TEXT NOT NULL DEFAULT '',
    siret TEXT NOT NULL DEFAULT '',
    timezone TEXT NOT NULL DEFAULT 'Europe/Paris',
    slot_step_min INTEGER NOT NULL DEFAULT 30,
    buffer_min INTEGER NOT NULL DEFAULT 0,
    min_notice_hours INTEGER NOT NULL DEFAULT 12,
    max_advance_days INTEGER NOT NULL DEFAULT 60,
    cancel_hours INTEGER NOT NULL DEFAULT 24
  )`,
  `INSERT OR IGNORE INTO settings (id) VALUES (1)`,
  `CREATE TABLE IF NOT EXISTS services (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    duration_min INTEGER NOT NULL,
    price_cents INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    position INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS opening_hours (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
    start_min INTEGER NOT NULL,
    end_min INTEGER NOT NULL CHECK (end_min > start_min)
  )`,
  `CREATE TABLE IF NOT EXISTS closures (
    date TEXT PRIMARY KEY,
    reason TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE TABLE IF NOT EXISTS bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token TEXT NOT NULL UNIQUE,
    service_id INTEGER NOT NULL REFERENCES services(id),
    service_name TEXT NOT NULL,
    price_cents INTEGER NOT NULL DEFAULT 0,
    date TEXT NOT NULL,
    start_min INTEGER NOT NULL,
    duration_min INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed','cancelled')),
    customer_name TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_bookings_date ON bookings(date, status)`,
];

/** Crée les tables au premier appel (idempotent). */
export function ready(): Promise<void> {
  if (!g.__dbReady) {
    g.__dbReady = (async () => {
      for (const sql of SCHEMA) await db.execute(sql);
    })();
    g.__dbReady.catch(() => { g.__dbReady = undefined; });
  }
  return g.__dbReady;
}

export async function q<T = Record<string, unknown>>(sql: string, args: InValue[] = []): Promise<T[]> {
  await ready();
  const r = await db.execute({ sql, args });
  return r.rows.map((row) => ({ ...row })) as unknown as T[];
}

export async function run(sql: string, args: InValue[] = []) {
  await ready();
  return db.execute({ sql, args });
}
