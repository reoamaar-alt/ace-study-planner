import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { connectSample } from "@/server/connections";
import { syncConnection } from "@/server/sync";
import { resetEnvCache } from "@/lib/env";
import { authenticate, registerUser } from "@/server/auth/accounts";
import { hashPassword, verifyPassword } from "@/server/password";
import { rateLimit, resetRateLimits } from "@/server/rate-limit";
import { makeUser, resetDb } from "./helpers";

beforeEach(resetDb);
afterAll(resetDb);

describe("sync of sample data", () => {
  it("stores both personas' courses with groups, assignments, modules and official snapshots", async () => {
    const hs = await makeUser();
    const col = await makeUser();
    const r1 = await connectSample(hs.id, "high-school");
    const r2 = await connectSample(col.id, "college");
    expect(r1.sync).toMatchObject({ ok: true, courses: 4 });
    expect(r2.sync).toMatchObject({ ok: true, courses: 4 });
    const courses = await prisma.course.findMany({ where: { userId: hs.id }, include: { groups: true, assignments: true, modules: true } });
    expect(courses.map((c) => c.name).sort()).toEqual(["Algebra II", "Biology (Honors)", "English 11: American Literature", "US History (Period 3)"]);
    const alg = courses.find((c) => c.name === "Algebra II")!;
    expect(alg.scheme).toBe("WEIGHTED");
    expect(alg.groups.find((g) => g.name === "Quizzes")).toMatchObject({ weight: 25, dropLowest: 1 });
    expect(alg.assignments.some((a) => a.kind === "FINAL_EXAM" && a.dueAt! > new Date())).toBe(true);
    expect(alg.modules.length).toBeGreaterThan(3);
    expect(await prisma.officialGradeSnapshot.count({ where: { userId: hs.id } })).toBeGreaterThan(0);
  });

  it("covers the required scenarios: missing, excused, extra credit, rubrics, hidden grades, weights that don't sum to 100", async () => {
    const hs = await makeUser();
    const col = await makeUser();
    await connectSample(hs.id, "high-school");
    await connectSample(col.id, "college");
    const hist = await prisma.assignment.findMany({ where: { userId: hs.id, course: { name: { startsWith: "US History" } } } });
    expect(hist.some((a) => a.missing)).toBe(true);
    expect(hist.some((a) => a.excused)).toBe(true);
    expect(await prisma.assignment.count({ where: { userId: col.id, extraCredit: true } })).toBeGreaterThan(0);
    expect(await prisma.assignment.count({ where: { userId: hs.id, rubric: { not: undefined } } })).toBeGreaterThan(0);
    const eng = await prisma.course.findFirstOrThrow({ where: { userId: hs.id, name: { startsWith: "English" } }, include: { groups: true } });
    expect(eng.officialCurrentScore).toBeNull();
    expect(eng.groups.every((g) => g.weight === null)).toBe(true);
    const stat = await prisma.course.findFirstOrThrow({ where: { userId: col.id, name: "Introductory Statistics" }, include: { groups: true } });
    expect(stat.groups.reduce((s, g) => s + (g.weight ?? 0), 0)).toBe(60);
  });

  it("sanitizes LMS HTML before storing it (hostile fixture content is neutralized)", async () => {
    const u = await makeUser();
    await connectSample(u.id, "high-school");
    const rr5 = await prisma.assignment.findFirstOrThrow({ where: { userId: u.id, name: { startsWith: "Reading Response 5" } } });
    expect(rr5.descriptionHtml).toContain("Federalists");
    expect(rr5.descriptionHtml).not.toMatch(/<script|onerror|javascript:|<img|__xss_from_lms/i);
    const courses = await prisma.course.findMany({ where: { userId: u.id } });
    for (const c of courses) expect(c.syllabusHtml ?? "").not.toMatch(/<script|onerror|javascript:/i);
  });

  it("is idempotent, removes vanished data, and rate-limits rapid refreshes", async () => {
    const u = await makeUser();
    const { connectionId } = await connectSample(u.id, "high-school");
    const counts = async () => [await prisma.course.count(), await prisma.assignment.count(), await prisma.assignmentGroup.count(), await prisma.courseModule.count()];
    const first = await counts();
    expect(await syncConnection(u.id, connectionId)).toMatchObject({ ok: false, reason: "too-soon" });
    expect(await syncConnection(u.id, connectionId, { force: true })).toMatchObject({ ok: true });
    expect(await counts()).toEqual(first);
    // Pretend a sync happened long ago, plant a stale assignment and confirm it gets pruned.
    const course = await prisma.course.findFirstOrThrow({ where: { userId: u.id } });
    await prisma.assignment.create({ data: { userId: u.id, courseId: course.id, externalId: "gone", name: "Removed upstream", pointsPossible: 5 } });
    await prisma.providerConnection.update({ where: { id: connectionId }, data: { lastSyncAt: new Date(Date.now() - 3_600_000) } });
    expect(await syncConnection(u.id, connectionId)).toMatchObject({ ok: true });
    expect(await prisma.assignment.count({ where: { name: "Removed upstream" } })).toBe(0);
  });

  it("switching sample persona replaces the previous sample courses", async () => {
    const u = await makeUser();
    await connectSample(u.id, "high-school");
    await connectSample(u.id, "college");
    const names = (await prisma.course.findMany({ where: { userId: u.id } })).map((c) => c.name);
    expect(names).toContain("Data Structures");
    expect(names).not.toContain("Algebra II");
  });

  it("keeps only minimal data: no submission content, comments or files columns exist", async () => {
    const cols = (await prisma.$queryRawUnsafe<{ column_name: string }[]>(`SELECT column_name FROM information_schema.columns WHERE table_name IN ('Assignment','Course','CourseModule')`)).map((c) => c.column_name);
    expect(cols.join(",")).not.toMatch(/comment|body|attachment|file|password|token/i);
  });
});

describe("accounts", () => {
  const valid = { displayName: "Sam", email: "Sam@Example.TEST", password: "correct-horse-battery", studentLevel: "COLLEGE", attested13Plus: true };

  it("registers, hashes passwords with scrypt and authenticates case-insensitively on email", async () => {
    const r = await registerUser(valid);
    expect(r.ok).toBe(true);
    const row = await prisma.user.findUniqueOrThrow({ where: { email: "sam@example.test" } });
    expect(row.passwordHash).toMatch(/^scrypt\$/);
    expect(row.passwordHash).not.toContain(valid.password);
    expect(await authenticate({ email: "SAM@example.test", password: valid.password })).toBe(row.id);
    expect(await authenticate({ email: "sam@example.test", password: "wrong-password-1" })).toBeNull();
    expect(await authenticate({ email: "nobody@example.test", password: valid.password })).toBeNull();
    expect(await authenticate({ email: "not-an-email", password: "x" })).toBeNull();
  });

  it("enforces the 13+ attestation and password rules", async () => {
    const under = await registerUser({ ...valid, attested13Plus: false });
    expect(under).toMatchObject({ ok: false });
    expect(!under.ok && under.fieldErrors?.attested13Plus?.[0]).toMatch(/13 or older/);
    expect((await registerUser({ ...valid, email: "a@example.test", password: "short" })).ok).toBe(false);
    expect((await registerUser({ ...valid, email: "b@example.test", password: "password123" })).ok).toBe(false);
    expect((await registerUser({ ...valid, email: "samuel@example.test", password: "samuel-is-great-1" })).ok).toBe(false);
    expect((await registerUser({ ...valid, email: "c@example.test", studentLevel: "MIDDLE" })).ok).toBe(false);
    expect(await prisma.user.count()).toBe(0);
  });

  it("rejects duplicate emails without creating a second account", async () => {
    await registerUser(valid);
    const again = await registerUser(valid);
    expect(again.ok).toBe(false);
    expect(await prisma.user.count()).toBe(1);
  });

  it("password hashing is salted and verifies correctly", async () => {
    const [h1, h2] = await Promise.all([hashPassword("same-password-123"), hashPassword("same-password-123")]);
    expect(h1).not.toBe(h2);
    expect(await verifyPassword("same-password-123", h1)).toBe(true);
    expect(await verifyPassword("other-password-123", h1)).toBe(false);
    expect(await verifyPassword("x", "garbage")).toBe(false);
  });

  describe("single-account mode ", () => {
    const prevSingleAccountMode = process.env.SINGLE_ACCOUNT_MODE;
    afterEach(() => {
      if (prevSingleAccountMode === undefined) delete process.env.SINGLE_ACCOUNT_MODE;
      else process.env.SINGLE_ACCOUNT_MODE = prevSingleAccountMode;
      resetEnvCache();
    });

    it("refuses every sign-up while single-account mode is on, and creates no row", async () => {
      process.env.SINGLE_ACCOUNT_MODE = "true";
      resetEnvCache();
      const r = await registerUser(valid);
      expect(r).toMatchObject({ ok: false });
      expect(!r.ok && r.message).toMatch(/single, pre-configured account/i);
      expect(await prisma.user.count()).toBe(0);
    });

    it("sign-up works again once single-account mode is turned back off", async () => {
      process.env.SINGLE_ACCOUNT_MODE = "true";
      resetEnvCache();
      expect((await registerUser(valid)).ok).toBe(false);

      process.env.SINGLE_ACCOUNT_MODE = "false";
      resetEnvCache();
      expect((await registerUser(valid)).ok).toBe(true);
      expect(await prisma.user.count()).toBe(1);
    });
  });
});

describe("rate limiting", () => {
  it("blocks after the limit and recovers after the window", () => {
    resetRateLimits();
    const t = 1_000_000;
    for (let i = 0; i < 5; i++) expect(rateLimit("k", 5, 60_000, t).ok).toBe(true);
    const blocked = rateLimit("k", 5, 60_000, t + 1000);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    expect(rateLimit("other", 5, 60_000, t).ok).toBe(true);
    expect(rateLimit("k", 5, 60_000, t + 61_000).ok).toBe(true);
  });
});

import { COURSE_RETENTION_DAYS, INACTIVE_CONNECTION_DAYS, runRetention } from "@/server/retention";
import { createSessionRecord } from "@/server/auth/session";

describe("retention", () => {
  const DAY = 86_400_000;

  it("removes expired sessions/states, long-ended courses and stale connections' data — and nothing else", async () => {
    const u = await makeUser();
    const { connectionId } = await connectSample(u.id, "high-school");
    const courses = await prisma.course.findMany({ where: { userId: u.id } });
    // One course ended long ago; the rest are current.
    await prisma.course.update({ where: { id: courses[0]!.id }, data: { endAt: new Date(Date.now() - (COURSE_RETENTION_DAYS + 5) * DAY) } });
    const { token } = await createSessionRecord(u.id);
    await prisma.session.updateMany({ where: { userId: u.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await prisma.oAuthState.create({ data: { userId: u.id, provider: "CANVAS", baseUrl: "https://x.instructure.com", stateHash: "h1", expiresAt: new Date(Date.now() - 1000) } });
    await prisma.oAuthState.create({ data: { userId: u.id, provider: "CANVAS", baseUrl: "https://x.instructure.com", stateHash: "h2", expiresAt: new Date(Date.now() + 60_000) } });

    const r1 = await runRetention();
    expect(r1).toMatchObject({ sessions: 1, oauthStates: 1, endedCourses: 1, inactiveConnectionCourses: 0 });
    expect(token).toBeTruthy();
    expect(await prisma.course.count({ where: { userId: u.id } })).toBe(courses.length - 1);
    expect(await prisma.oAuthState.count()).toBe(1);

    await prisma.providerConnection.update({ where: { id: connectionId }, data: { lastSyncAt: new Date(Date.now() - (INACTIVE_CONNECTION_DAYS + 1) * DAY) } });
    const r2 = await runRetention();
    expect(r2.inactiveConnectionCourses).toBe(courses.length - 1);
    expect(await prisma.course.count({ where: { userId: u.id } })).toBe(0);
    const conn = await prisma.providerConnection.findUniqueOrThrow({ where: { id: connectionId } });
    expect(conn.status).toBe("NEEDS_REAUTH");
    expect(await prisma.user.count({ where: { id: u.id } })).toBe(1); // the account is never touched
  });
});
