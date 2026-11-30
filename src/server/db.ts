import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import * as schema from "./schema";

function open() {
  const path = resolve(process.env.DATABASE_PATH ?? "./data/orderit.db");
  mkdirSync(dirname(path), { recursive: true });
  const sqlite = new Database(path, { create: true });
  sqlite.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: resolve(process.env.MIGRATIONS_PATH ?? "./drizzle") });
  return db;
}

export type DB = ReturnType<typeof open>;

const globalForDb = globalThis as unknown as { __orderitDb?: DB };

export function getDb(): DB {
  globalForDb.__orderitDb ??= open();
  return globalForDb.__orderitDb;
}

export { schema };
