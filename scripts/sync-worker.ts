import "dotenv/config";
import { runScheduledSyncs } from "../src/server/sync-jobs";
import { prisma } from "../src/server/db";

/**
 * DEV-ONLY stand-in for a production background-sync scheduler. It runs one (or, with --watch,
 * repeated) pass(es) of runScheduledSyncs(), which refreshes each ACTIVE, non-sample connection
 * that hasn't synced in the last ~6 hours — one connection at a time, never in parallel bursts
 * against a school's servers.
 *
 * Usage:
 *   npm run sync:worker            # one pass, exits — schedule this externally (cron, Task Scheduler)
 *   npm run sync:worker -- --watch  # loops locally every 15 minutes, for convenience in dev
 *
 * What a REAL production job runner needs that this script does not provide:
 *   - Durable queueing/retry with exponential backoff on transient failures (this script just tries
 *     once per connection per pass and relies on the next scheduled pass to retry).
 *   - Horizontal scaling / locking so multiple instances don't sync the same connection concurrently.
 *   - Alerting on repeated failures, and a real cron/scheduler (this script does not daemonize itself
 *     safely for production — --watch is a plain in-process interval, fine for one dev machine only).
 *   - Metrics/observability beyond the SyncJob rows and stdout logging below.
 */

const WATCH_INTERVAL_MS = 15 * 60 * 1000;

async function runOnce() {
  const started = new Date();
  const result = await runScheduledSyncs(started);
  console.log(`[sync-worker] ${started.toISOString()} — attempted ${result.attempted}, succeeded ${result.succeeded}, failed ${result.failed}`);
}

async function main() {
  const watch = process.argv.includes("--watch");
  await runOnce();
  if (!watch) return;
  console.log(`[sync-worker] watching — running again every ${WATCH_INTERVAL_MS / 60_000} minutes (Ctrl+C to stop)`);
  setInterval(() => {
    runOnce().catch((e) => console.error("[sync-worker] pass failed:", e instanceof Error ? e.message : e));
  }, WATCH_INTERVAL_MS);
}

main()
  .catch((e) => {
    console.error("[sync-worker] fatal error:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => {
    if (!process.argv.includes("--watch")) void prisma.$disconnect();
  });
