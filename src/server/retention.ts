import { getEnv } from "@/lib/env";
import { prisma } from "./db";

/**
 * Data-retention job. Run daily (cron, a scheduled function, or `npm run retention`).
 *
 *  - expired sessions and OAuth states are removed;
 *  - imported courses that ENDED more than COURSE_RETENTION_DAYS ago are removed (with their
 *    assignments, scores, snapshots, scenarios and study progress via ON DELETE CASCADE);
 *  - connections that have not synced for INACTIVE_CONNECTION_DAYS are marked as needing re-authorization
 *    and their imported courses are removed, so stale student records don't sit around indefinitely.
 *
 * Returns counts so the run can be logged/monitored. Nothing here touches account rows.
 * Disconnecting a provider or deleting the account is IMMEDIATE and unaffected by this schedule
 * (see disconnectProvider()/deleteAccount() in src/server/connections.ts).
 */
export const COURSE_RETENTION_DAYS = getEnv().COURSE_RETENTION_DAYS; // 365 by default; configurable per deployment
export const INACTIVE_CONNECTION_DAYS = 180;

const DAY = 86_400_000;

export interface RetentionResult {
  sessions: number;
  oauthStates: number;
  endedCourses: number;
  inactiveConnectionCourses: number;
}

export async function runRetention(now: Date = new Date()): Promise<RetentionResult> {
  const sessions = await prisma.session.deleteMany({ where: { expiresAt: { lt: now } } });
  const oauthStates = await prisma.oAuthState.deleteMany({ where: { expiresAt: { lt: now } } });
  const endedCourses = await prisma.course.deleteMany({ where: { endAt: { lt: new Date(now.getTime() - COURSE_RETENTION_DAYS * DAY) } } });

  const cutoff = new Date(now.getTime() - INACTIVE_CONNECTION_DAYS * DAY);
  const stale = await prisma.providerConnection.findMany({
    where: { OR: [{ lastSyncAt: { lt: cutoff } }, { lastSyncAt: null, createdAt: { lt: cutoff } }] },
    select: { id: true },
  });
  let inactive = 0;
  if (stale.length > 0) {
    const ids = stale.map((s) => s.id);
    inactive = (await prisma.course.deleteMany({ where: { connectionId: { in: ids } } })).count;
    await prisma.providerConnection.updateMany({ where: { id: { in: ids } }, data: { status: "NEEDS_REAUTH", lastSyncError: "This connection was inactive for a long time, so its imported data was removed. Refresh or reconnect to import it again." } });
  }
  return { sessions: sessions.count, oauthStates: oauthStates.count, endedCourses: endedCourses.count, inactiveConnectionCourses: inactive };
}
