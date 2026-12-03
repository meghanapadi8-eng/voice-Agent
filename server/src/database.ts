import "./env.js";
import { DatabaseSync } from "node:sqlite";
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

export type MarketPrice = {
  id: number;
  crop: string;
  cropTe: string;
  market: string;
  pricePerQuintal: number;
  change: number;
  updatedAt: string;
};

export type SaleRecord = {
  id: number;
  crop: string;
  quantityKg: number;
  pricePerQuintal: number;
  totalAmount: number;
  paymentStatus: "paid" | "pending";
  createdAt: string;
};

export type LorryBooking = {
  id: number;
  pickup: string;
  destination: string;
  loadTons: number;
  contact: string;
  status: "confirmed" | "pending";
  createdAt: string;
};

export type CropIssue = {
  id: number;
  crop: string;
  symptoms: string;
  severity: string;
  createdAt: string;
};

const now = () => new Date().toISOString();
const databasePath = resolve(process.env.DATABASE_PATH ?? "./data/rythu.sqlite");
mkdirSync(dirname(databasePath), { recursive: true });

type StatementAdapter = {
  all: (...params: unknown[]) => unknown[];
  get: (...params: unknown[]) => unknown;
  run: (...params: unknown[]) => { changes: number | bigint; lastInsertRowid: number | bigint };
};

type SqlParam = string | number | bigint | null | Uint8Array;

type DatabaseAdapter = {
  exec: (sql: string) => void;
  pragma: (sql: string) => void;
  prepare: (sql: string) => StatementAdapter;
  close: () => void;
  transaction?: (operation: () => void) => () => void;
};

function createDatabase(): DatabaseAdapter {
  try {
    const require = createRequire(import.meta.url);
    const BetterDatabase = require("better-sqlite3") as new (path: string) => DatabaseAdapter;
    const db = new BetterDatabase(databasePath);
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
    return db;
  } catch {
    const db = new DatabaseSync(databasePath);
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("PRAGMA foreign_keys = ON");
    return {
      exec: (sql) => db.exec(sql),
      pragma: (sql) => db.exec(`PRAGMA ${sql}`),
      prepare: (sql) => {
        const statement = db.prepare(sql);
        return {
          all: (...params) => statement.all(...(params as SqlParam[])) as unknown[],
          get: (...params) => statement.get(...(params as SqlParam[])),
          run: (...params) => {
            const result = statement.run(...(params as SqlParam[]));
            return {
              changes: result.changes,
              lastInsertRowid: result.lastInsertRowid,
            };
          },
        };
      },
      close: () => db.close(),
    };
  }
}

export const db = createDatabase();

db.exec(`
  CREATE TABLE IF NOT EXISTS mandi_prices (
    id INTEGER PRIMARY KEY,
    crop TEXT NOT NULL,
    crop_te TEXT NOT NULL,
    market TEXT NOT NULL,
    price_per_quintal INTEGER NOT NULL,
    change REAL NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sales (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    crop TEXT NOT NULL,
    quantity_kg REAL NOT NULL,
    price_per_quintal INTEGER NOT NULL,
    total_amount REAL NOT NULL,
    payment_status TEXT NOT NULL CHECK(payment_status IN ('paid', 'pending')),
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS lorry_bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pickup TEXT NOT NULL,
    destination TEXT NOT NULL,
    load_tons REAL NOT NULL,
    contact TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('confirmed', 'pending')),
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS crop_issues (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    crop TEXT NOT NULL,
    symptoms TEXT NOT NULL,
    severity TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

export function seedDatabase(): void {
  const insertPrice = db.prepare(`
    INSERT OR IGNORE INTO mandi_prices (id, crop, crop_te, market, price_per_quintal, change, updated_at)
    VALUES (@id, @crop, @cropTe, @market, @pricePerQuintal, @change, @updatedAt)
  `);
  const prices: MarketPrice[] = [
    { id: 1, crop: "Turmeric", cropTe: "పసుపు", market: "Duggirala", pricePerQuintal: 12850, change: 3.2, updatedAt: now() },
    { id: 2, crop: "Chilli", cropTe: "మిరప", market: "Guntur", pricePerQuintal: 18400, change: 1.8, updatedAt: now() },
    { id: 3, crop: "Cotton", cropTe: "పత్తి", market: "Warangal", pricePerQuintal: 7120, change: -0.6, updatedAt: now() },
    { id: 4, crop: "Paddy", cropTe: "వరి", market: "Anantapur", pricePerQuintal: 2380, change: 0.9, updatedAt: now() },
  ];
  if (db.transaction) {
    const transaction = db.transaction(() => {
      prices.forEach((price) => insertPrice.run(price));
    });
    transaction();
  } else {
    db.exec("BEGIN");
    try {
      prices.forEach((price) => insertPrice.run(price));
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
}

seedDatabase();

export function getPrices(crop?: string): MarketPrice[] {
  const rows = crop
    ? db.prepare("SELECT * FROM mandi_prices WHERE crop LIKE ? OR crop_te LIKE ? ORDER BY price_per_quintal DESC").all(`%${crop}%`, `%${crop}%`)
    : db.prepare("SELECT * FROM mandi_prices ORDER BY price_per_quintal DESC").all();
  return rows.map((row) => {
    const item = row as Record<string, unknown>;
    return {
      id: Number(item.id),
      crop: String(item.crop),
      cropTe: String(item.crop_te),
      market: String(item.market),
      pricePerQuintal: Number(item.price_per_quintal),
      change: Number(item.change),
      updatedAt: String(item.updated_at),
    };
  });
}

export function getLatestSales(limit = 5): SaleRecord[] {
  const rows = db.prepare("SELECT * FROM sales ORDER BY id DESC LIMIT ?").all(limit);
  return rows.map((row) => {
    const item = row as Record<string, unknown>;
    return {
      id: Number(item.id),
      crop: String(item.crop),
      quantityKg: Number(item.quantity_kg),
      pricePerQuintal: Number(item.price_per_quintal),
      totalAmount: Number(item.total_amount),
      paymentStatus: item.payment_status as SaleRecord["paymentStatus"],
      createdAt: String(item.created_at),
    };
  });
}

export function getOverview() {
  const sales = db.prepare(`
    SELECT COUNT(*) AS count, COALESCE(SUM(total_amount), 0) AS total,
      COALESCE(SUM(CASE WHEN payment_status = 'pending' THEN total_amount ELSE 0 END), 0) AS pending
    FROM sales
  `).get() as { count: number; total: number; pending: number };
  const bookings = db.prepare("SELECT COUNT(*) AS count FROM lorry_bookings WHERE status = 'confirmed'").get() as { count: number };
  const issues = db.prepare("SELECT COUNT(*) AS count FROM crop_issues").get() as { count: number };
  return {
    salesCount: sales.count,
    salesTotal: sales.total,
    pendingPayments: sales.pending,
    lorryBookings: bookings.count,
    cropIssues: issues.count,
    latestSales: getLatestSales(4),
  };
}

export function lookupMandiPrice(crop: string) {
  const normalized = crop.trim().toLowerCase();
  const aliases: Record<string, string> = {
    chili: "chilli",
    chilies: "chilli",
    chillies: "chilli",
  };
  return getPrices(aliases[normalized] ?? crop);
}

export function bookLorry(input: {
  pickup: string;
  destination: string;
  loadTons: number;
  contact: string;
}) {
  const result = db.prepare(`
    INSERT INTO lorry_bookings (pickup, destination, load_tons, contact, status, created_at)
    VALUES (?, ?, ?, ?, 'confirmed', ?)
  `).run(input.pickup, input.destination, input.loadTons, input.contact, now());
  return {
    id: Number(result.lastInsertRowid),
    ...input,
    status: "confirmed" as const,
  };
}

export function recordSale(input: {
  crop: string;
  quantityKg: number;
  pricePerQuintal: number;
  paymentStatus: "paid" | "pending";
}) {
  const totalAmount = Math.round(input.quantityKg * input.pricePerQuintal / 100);
  const result = db.prepare(`
    INSERT INTO sales (crop, quantity_kg, price_per_quintal, total_amount, payment_status, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(input.crop, input.quantityKg, input.pricePerQuintal, totalAmount, input.paymentStatus, now());
  return { id: Number(result.lastInsertRowid), ...input, totalAmount };
}

export function logCropIssue(input: { crop: string; symptoms: string; severity: string }) {
  const createdAt = now();
  const result = db.prepare(`
    INSERT INTO crop_issues (crop, symptoms, severity, created_at)
    VALUES (?, ?, ?, ?)
  `).run(input.crop, input.symptoms, input.severity, createdAt);
  return { id: Number(result.lastInsertRowid), ...input, createdAt };
}

export function closeDatabase(): void {
  db.close();
}
