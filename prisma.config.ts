import "dotenv/config";
import { defineConfig } from "prisma/config";

/**
 * CLI-only config (migrate, studio, db push) — NOT what the running app uses (see src/server/db.ts,
 * which always uses DATABASE_URL directly via the pg driver adapter).
 *
 * Prefers DIRECT_URL when set. This matters against Neon: DATABASE_URL is expected to be Neon's
 * *pooled* (PgBouncer) connection string for the app's normal query traffic, while migrations need
 * a *direct* (unpooled) connection — PgBouncer's transaction-pooling mode doesn't reliably support
 * the session-level operations `prisma migrate` uses (advisory locks, some DDL). Local dev has a
 * single plain Postgres with no pooler, so DIRECT_URL is left unset or empty there and this falls back to
 * DATABASE_URL unchanged.
 */
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.DIRECT_URL || process.env.DATABASE_URL || "" },
});
