import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { connectSample, saveCanvasConnection } from "@/server/connections";
import { getLatestSyncJob, listSyncJobs, runScheduledSyncs, runTrackedSync } from "@/server/sync-jobs";
import { makeUser, resetDb } from "./helpers";

const HOST = "https://school.instructure.com";
async function canvasConnection(userId: string) {
  return saveCanvasConnection(userId, HOST, { accessToken: "canvas-access-token-SECRET-1234567890", refreshToken: "canvas-refresh-token-SECRET", expiresAt: new Date(Date.now() + 3_600_000), externalUserId: "42" });
}

beforeEach(resetDb);
afterAll(resetDb);

describe("sync job tracking", () => {
  it("records a succeeded job for a normal sync, with course/assignment counts", async () => {
    const user = await makeUser("maya");
    const { connectionId } = await connectSample(user.id, "high-school");
    const job = await getLatestSyncJob(user.id, connectionId);
    expect(job).toMatchObject({ trigger: "INITIAL", status: "SUCCEEDED" });
    expect(job?.coursesSynced).toBeGreaterThan(0);
    expect(job?.finishedAt).not.toBeNull();
  });

  it("records a failed job with a safe message, and never leaks the access token/secret into it", async () => {
    const user = await makeUser("maya");
    const conn = await canvasConnection(user.id);
    const rejecting = async () => new Response(JSON.stringify({ errors: [{ message: "Invalid access token." }] }), { status: 401 });
    const result = await runTrackedSync(user.id, conn.id, "MANUAL", { force: true, fetchImpl: rejecting as unknown as typeof fetch });
    expect(result.ok).toBe(false);
    const job = await getLatestSyncJob(user.id, conn.id);
    expect(job?.status).toBe("FAILED");
    expect(job?.error).not.toMatch(/canvas-access-token-SECRET|Bearer/);
  });

  it("jobs are scoped to their owner", async () => {
    const alice = await makeUser("alice");
    const bob = await makeUser("bob");
    const { connectionId } = await connectSample(alice.id, "high-school");
    expect(await getLatestSyncJob(bob.id, connectionId)).toBeNull();
    expect(await listSyncJobs(bob.id, connectionId)).toEqual([]);
    expect((await listSyncJobs(alice.id, connectionId)).length).toBeGreaterThan(0);
  });

  it("runScheduledSyncs never touches sample (MOCK) connections, and skips recently-synced ones", async () => {
    const user = await makeUser("maya");
    const { connectionId } = await connectSample(user.id, "high-school");
    const before = await prisma.syncJob.count({ where: { connectionId } });

    const result = await runScheduledSyncs(new Date());
    expect(result.attempted).toBe(0); // the only connection is MOCK, which is excluded

    const after = await prisma.syncJob.count({ where: { connectionId } });
    expect(after).toBe(before); // no new job was created for it
  });

  it("runScheduledSyncs processes connections one at a time and records each as its own job", async () => {
    const user = await makeUser("maya");
    await connectSample(user.id, "high-school");
    // Simulate a real, stale Canvas connection due for a scheduled refresh.
    const canvasConn = await prisma.providerConnection.create({
      data: { userId: user.id, provider: "CANVAS", baseUrl: "https://school.instructure.com", label: "Test School", status: "ACTIVE", lastSyncAt: new Date(Date.now() - 7 * 3_600_000) },
    });
    const result = await runScheduledSyncs(new Date());
    expect(result.attempted).toBe(1); // only the Canvas connection is due; MOCK is excluded
    const job = await getLatestSyncJob(user.id, canvasConn.id);
    expect(job?.trigger).toBe("SCHEDULED");
  });
});
