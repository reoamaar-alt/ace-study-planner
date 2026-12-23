import "server-only";
import { prisma } from "./db";
import { syncConnection, type SyncResult } from "./sync";
import type { FactoryDeps } from "./lms/factory";

/**
 * Records every sync attempt as a `SyncJob` row (queued → running → succeeded/failed), on top of the
 * existing `syncConnection()` which does the actual work. This is what gives "last synchronized" and
 * sync-status history a durable record, and is the seam a real production job runner would hook into
 * (see runScheduledSyncs() below and docs/ARCHITECTURE.md for what a real queue/cron needs to replace).
 */

export type SyncTrigger = "INITIAL" | "MANUAL" | "SCHEDULED";

export async function runTrackedSync(userId: string, connectionId: string, trigger: SyncTrigger, opts: FactoryDeps & { force?: boolean } = {}): Promise<SyncResult> {
  const job = await prisma.syncJob.create({ data: { userId, connectionId, trigger, status: "RUNNING", startedAt: new Date() } });
  try {
    const result = await syncConnection(userId, connectionId, opts);
    await prisma.syncJob.update({
      where: { id: job.id },
      data: result.ok
        ? { status: "SUCCEEDED", finishedAt: new Date(), coursesSynced: result.courses, assignmentsSynced: result.assignments }
        : { status: "FAILED", finishedAt: new Date(), error: `${result.reason}: ${result.message}` },
    });
    return result;
  } catch (e) {
    await prisma.syncJob.update({ where: { id: job.id }, data: { status: "FAILED", finishedAt: new Date(), error: "Unexpected error during sync" } });
    throw e;
  }
}

export async function getLatestSyncJob(userId: string, connectionId: string) {
  return prisma.syncJob.findFirst({ where: { userId, connectionId }, orderBy: { createdAt: "desc" } });
}

export async function listSyncJobs(userId: string, connectionId: string, limit = 10) {
  return prisma.syncJob.findMany({ where: { userId, connectionId }, orderBy: { createdAt: "desc" }, take: limit });
}

const SCHEDULE_INTERVAL_MS = 6 * 60 * 60 * 1000; // don't refresh a connection more than once per ~6h automatically

/**
 * One pass of a SCHEDULED sync sweep: refreshes every active connection that hasn't synced in
 * SCHEDULE_INTERVAL_MS, one at a time (never in parallel bursts against a school's servers — see the
 * "no aggressive polling" requirement in docs/PRIVACY_SECURITY.md). Intended to be called periodically
 * by a job runner; see `scripts/sync-worker.mjs` for the local dev stand-in and its doc comment for
 * what a real production scheduler needs to provide instead.
 */
export async function runScheduledSyncs(now = new Date()): Promise<{ attempted: number; succeeded: number; failed: number }> {
  const due = await prisma.providerConnection.findMany({
    where: {
      status: "ACTIVE",
      provider: { not: "MOCK" },
      OR: [{ lastSyncAt: null }, { lastSyncAt: { lt: new Date(now.getTime() - SCHEDULE_INTERVAL_MS) } }],
    },
    select: { id: true, userId: true },
  });

  let succeeded = 0;
  let failed = 0;
  for (const conn of due) {
    const result = await runTrackedSync(conn.userId, conn.id, "SCHEDULED", { now });
    if (result.ok) succeeded++;
    else if (result.reason !== "too-soon") failed++;
  }
  return { attempted: due.length, succeeded, failed };
}
