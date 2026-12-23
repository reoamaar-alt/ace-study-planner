import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { prisma } from "@/server/db";
import { decryptSecret, encryptSecret } from "@/server/crypto";
import { consumeOAuthState, createOAuthState, deleteAccount, disconnectProvider, exportUserData, saveCanvasConnection } from "@/server/connections";
import { getConnectionSafe, listConnections } from "@/server/repos/connections";
import { syncConnection } from "@/server/sync";
import { createSessionRecord, lookupSession } from "@/server/auth/session";
import { sha256Hex } from "@/server/crypto";
import { json, makeUser, resetDb } from "./helpers";

const ACCESS = "canvas-access-token-SECRET-1234567890";
const REFRESH = "canvas-refresh-token-SECRET-0987654321";
const HOST = "https://school.instructure.com";

async function canvasConnection(userId: string) {
  return saveCanvasConnection(userId, HOST, { accessToken: ACCESS, refreshToken: REFRESH, expiresAt: new Date(Date.now() + 3_600_000), externalUserId: "42" });
}

beforeEach(resetDb);
afterAll(resetDb);

describe("provider tokens are encrypted at rest and never leave the server", () => {
  it("stores ciphertext only — the plaintext token appears nowhere in the database", async () => {
    const u = await makeUser();
    const c = await canvasConnection(u.id);
    const raw = await prisma.providerConnection.findUniqueOrThrow({ where: { id: c.id } });
    expect(raw.accessTokenEnc).toMatch(/^v1\./);
    expect(raw.accessTokenEnc).not.toContain(ACCESS);
    expect(raw.refreshTokenEnc).not.toContain(REFRESH);
    expect(decryptSecret(raw.accessTokenEnc!, "provider-access-token")).toBe(ACCESS);
    expect(decryptSecret(raw.refreshTokenEnc!, "provider-refresh-token")).toBe(REFRESH);
    // A full-table dump contains no plaintext either.
    const dump = JSON.stringify(await prisma.$queryRawUnsafe('SELECT * FROM "ProviderConnection"'));
    expect(dump).not.toContain("SECRET");
  });

  it("uses a fresh IV each time and binds ciphertext to its purpose", () => {
    const a = encryptSecret("same", "provider-access-token");
    const b = encryptSecret("same", "provider-access-token");
    expect(a).not.toBe(b);
    expect(() => decryptSecret(a, "provider-refresh-token")).toThrow(); // swapped column
  });

  it("detects tampering", () => {
    const enc = encryptSecret("value", "p");
    const [v, body] = enc.split(".") as [string, string];
    const buf = Buffer.from(body, "base64");
    buf[buf.length - 1]! ^= 1;
    expect(() => decryptSecret(`${v}.${buf.toString("base64")}`, "p")).toThrow();
    expect(() => decryptSecret("v9.abc", "p")).toThrow();
  });

  it("client-facing connection queries never select token columns", async () => {
    const u = await makeUser();
    const c = await canvasConnection(u.id);
    const list = await listConnections(u.id);
    const one = await getConnectionSafe(u.id, c.id);
    for (const row of [...list, one]) {
      expect(Object.keys(row!)).not.toEqual(expect.arrayContaining(["accessTokenEnc"]));
      expect(JSON.stringify(row)).not.toMatch(/Enc|SECRET|v1\./);
    }
  });

  it("the data export contains no credentials or session data", async () => {
    const u = await makeUser();
    await canvasConnection(u.id);
    await createSessionRecord(u.id);
    const exported = JSON.stringify(await exportUserData(u.id));
    expect(exported).not.toMatch(/SECRET|accessTokenEnc|refreshTokenEnc|v1\.|tokenHash|passwordHash/);
    expect(exported).toContain(HOST);
  });

  it("no client component imports server-only code (static check)", () => {
    const root = path.resolve(import.meta.dirname, "../../src");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const full = path.join(dir, f);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(f)) files.push(full);
      }
    };
    walk(root);
    const clientFiles = files.filter((f) => /^\s*["']use client["']/.test(readFileSync(f, "utf8").trimStart().split("\n")[0] ?? ""));
    expect(clientFiles.length).toBeGreaterThan(3);
    for (const f of clientFiles) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/from ["']@\/(server|generated)|from ["']server-only["']|node:crypto|process\.env\.(?!NEXT_PUBLIC)/);
    }
    // And the modules that touch secrets are marked server-only.
    for (const rel of ["server/lms/factory.ts", "server/sync.ts", "server/connections.ts", "server/auth/session.ts", "server/repos/connections.ts"]) {
      expect(readFileSync(path.join(root, rel), "utf8")).toMatch(/^import "server-only";/);
    }
  });
});

describe("disconnecting a provider removes its credentials and data", () => {
  it("revokes at Canvas, deletes the encrypted tokens and cascades all synced data", async () => {
    const u = await makeUser();
    const conn = await canvasConnection(u.id);
    const course = await prisma.course.create({
      data: { userId: u.id, connectionId: conn.id, externalId: "1", name: "Chem", scheme: "POINTS" },
    });
    await prisma.assignment.create({ data: { userId: u.id, courseId: course.id, externalId: "a", name: "Lab", score: 5, pointsPossible: 10 } });
    await prisma.courseModule.create({ data: { userId: u.id, courseId: course.id, externalId: "m", name: "Unit", items: [] } });
    await prisma.officialGradeSnapshot.create({ data: { userId: u.id, courseId: course.id, score: 90 } });
    await prisma.scenario.create({ data: { userId: u.id, courseId: course.id, name: "s", targetPercent: 90, overrides: {} } });
    await prisma.topicProgress.create({ data: { userId: u.id, courseId: course.id, conceptKey: "k", label: "K", status: "REVIEW" } });

    const fetchImpl = vi.fn(async () => json({}));
    expect(await disconnectProvider(u.id, conn.id, { fetchImpl: fetchImpl as unknown as typeof fetch })).toBe(true);

    // The revoke call went to that school's Canvas with the DECRYPTED token.
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toBe(`${HOST}/login/oauth2/token`);
    expect(init.method).toBe("DELETE");
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${ACCESS}`);

    // Nothing remains: credentials, courses, assignments, modules, snapshots, scenarios, progress.
    expect(await prisma.providerConnection.count()).toBe(0);
    for (const t of ["course", "assignment", "courseModule", "officialGradeSnapshot", "scenario", "topicProgress"] as const) {
      expect(await (prisma[t] as unknown as { count: () => Promise<number> }).count(), t).toBe(0);
    }
    expect(JSON.stringify(await prisma.$queryRawUnsafe('SELECT * FROM "ProviderConnection"'))).toBe("[]");
    expect(await prisma.user.count()).toBe(1); // the account itself is untouched
  });

  it("still removes credentials locally when the provider is unreachable", async () => {
    const u = await makeUser();
    const conn = await canvasConnection(u.id);
    const failing = vi.fn(async () => {
      throw new Error("network down");
    });
    expect(await disconnectProvider(u.id, conn.id, { fetchImpl: failing as unknown as typeof fetch })).toBe(true);
    expect(await prisma.providerConnection.count()).toBe(0);
  });

  it("deleting the account wipes everything tied to it", async () => {
    const u = await makeUser();
    const other = await makeUser();
    const conn = await canvasConnection(u.id);
    await canvasConnection(other.id);
    await prisma.course.create({ data: { userId: u.id, connectionId: conn.id, externalId: "1", name: "Chem", scheme: "POINTS" } });
    await createSessionRecord(u.id);
    const fetchImpl = vi.fn(async () => json({}));
    await deleteAccount(u.id, { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(await prisma.user.findUnique({ where: { id: u.id } })).toBeNull();
    expect(await prisma.providerConnection.count({ where: { userId: u.id } })).toBe(0);
    expect(await prisma.course.count({ where: { userId: u.id } })).toBe(0);
    expect(await prisma.session.count({ where: { userId: u.id } })).toBe(0);
    expect(await prisma.user.findUnique({ where: { id: other.id } })).not.toBeNull();
    expect(await prisma.providerConnection.count({ where: { userId: other.id } })).toBe(1);
  });

  it("marks a connection as needing re-authorization when the token is rejected, keeping data intact", async () => {
    const u = await makeUser();
    const conn = await canvasConnection(u.id);
    const course = await prisma.course.create({ data: { userId: u.id, connectionId: conn.id, externalId: "1", name: "Chem", scheme: "POINTS" } });
    const rejecting = vi.fn(async () => json({ errors: [{ message: "Invalid access token." }] }, 401));
    const r = await syncConnection(u.id, conn.id, { force: true, fetchImpl: rejecting as unknown as typeof fetch });
    expect(r).toMatchObject({ ok: false, reason: "failed" });
    const after = await prisma.providerConnection.findUniqueOrThrow({ where: { id: conn.id } });
    expect(after.status).toBe("NEEDS_REAUTH");
    expect(after.lastSyncError).toMatch(/sign in again/);
    expect(after.lastSyncError).not.toMatch(/SECRET|Bearer/);
    expect(await prisma.course.count({ where: { id: course.id } })).toBe(1);
  });
});

describe("OAuth state", () => {
  it("is single-use, bound to the user, and expires", async () => {
    const u = await makeUser();
    const other = await makeUser();
    const { state } = await createOAuthState(u.id, HOST);
    expect(state.length).toBeGreaterThan(30);
    expect(JSON.stringify(await prisma.oAuthState.findMany())).not.toContain(state); // only the hash is stored
    expect(await consumeOAuthState(other.id, state)).toBeNull(); // wrong user (and consumed)
    expect(await consumeOAuthState(u.id, state)).toBeNull(); // already burnt

    const created = await createOAuthState(u.id, HOST);
    const consumed = await consumeOAuthState(u.id, created.state);
    expect(consumed).toMatchObject({ baseUrl: HOST });
    expect(await consumeOAuthState(u.id, created.state)).toBeNull(); // replay

    const stale = await createOAuthState(u.id, HOST);
    await prisma.oAuthState.updateMany({ where: { stateHash: sha256Hex(stale.state) }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await consumeOAuthState(u.id, stale.state)).toBeNull();
    expect(await consumeOAuthState(u.id, "made-up-state")).toBeNull();
  });

  it("generates a PKCE code verifier/challenge pair that survives the round trip", async () => {
    const u = await makeUser();
    const { state, codeChallenge } = await createOAuthState(u.id, HOST);
    expect(codeChallenge.length).toBeGreaterThan(20);
    expect(codeChallenge).not.toMatch(/[+/=]/); // base64url, not base64
    const consumed = await consumeOAuthState(u.id, state);
    expect(consumed?.codeVerifier).toBeTruthy();
    expect(consumed?.codeVerifier?.length).toBeGreaterThan(20);
  });
});

describe("sessions", () => {
  it("stores only a hash of the cookie token and rejects expired or unknown tokens", async () => {
    const u = await makeUser();
    const { token } = await createSessionRecord(u.id);
    expect(JSON.stringify(await prisma.session.findMany())).not.toContain(token);
    expect((await lookupSession(token))?.user.id).toBe(u.id);
    expect(await lookupSession("nope")).toBeNull();
    expect(await lookupSession(token, new Date(Date.now() + 30 * 86_400_000))).toBeNull();
    await prisma.session.deleteMany({ where: { userId: u.id } });
    expect(await lookupSession(token)).toBeNull();
  });
});
