import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client";

export type Database = PrismaClient;

export function createDatabase(connectionString: string): Database {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

// Reuse one client per process (and across Next.js dev hot reloads).
const globalForDb = globalThis as unknown as { agpDb?: Database };

/**
 * Runtime client connected as the non-owner role subject to RLS (DATABASE_APP_URL).
 * Never use the owner connection (DATABASE_URL) from application code.
 */
export function getDb(): Database {
  if (globalForDb.agpDb) return globalForDb.agpDb;
  const url = process.env.DATABASE_APP_URL;
  if (!url) throw new Error("DATABASE_APP_URL is not configured");
  globalForDb.agpDb = createDatabase(url);
  return globalForDb.agpDb;
}
