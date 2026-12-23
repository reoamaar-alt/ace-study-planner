import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { verifyPassword } from "@/server/password";
import { createSingleUserRecord, validateBootstrap, type ValidatedBootstrapUser } from "@/server/auth/account-bootstrap";
import { makeUser, resetDb } from "./helpers";

beforeEach(resetDb);
afterAll(resetDb);

const VALID: ValidatedBootstrapUser = { email: "sample.student@example.edu", password: "correct-horse-battery-staple-1", displayName: "Sample student", studentLevel: "COLLEGE" };

describe("createSingleUserRecord", () => {
  it("creates exactly one User row, hashed the same way as normal registration, and nothing else", async () => {
    const before = await prisma.user.count();
    const r = await createSingleUserRecord(prisma, VALID);
    expect(r.ok).toBe(true);
    expect(r.userId).toBeTruthy();
    expect(await prisma.user.count()).toBe(before + 1);

    const row = await prisma.user.findUniqueOrThrow({ where: { id: r.userId! } });
    expect(row.email).toBe(VALID.email);
    expect(row.displayName).toBe(VALID.displayName);
    expect(row.studentLevel).toBe("COLLEGE");
    expect(row.attested13Plus).toBe(true);
    expect(row.passwordHash).toMatch(/^scrypt\$/); // same format hashPassword() always produces
    expect(row.passwordHash).not.toContain(VALID.password);
    expect(await verifyPassword(VALID.password, row.passwordHash)).toBe(true);
    expect(await verifyPassword("some-other-password-1", row.passwordHash)).toBe(false);

    // No sample/demo data of any kind was created alongside the account.
    expect(await prisma.course.count({ where: { userId: r.userId! } })).toBe(0);
    expect(await prisma.providerConnection.count({ where: { userId: r.userId! } })).toBe(0);
    expect(await prisma.session.count({ where: { userId: r.userId! } })).toBe(0);
  });

  it("refuses if a user with that email already exists, and does not overwrite the existing row", async () => {
    const existing = await makeUser("existing");
    await prisma.user.update({ where: { id: existing.id }, data: { email: VALID.email } });
    const before = await prisma.user.findUniqueOrThrow({ where: { id: existing.id } });

    const r = await createSingleUserRecord(prisma, VALID);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/already exists/i);

    const after = await prisma.user.findUniqueOrThrow({ where: { id: existing.id } });
    expect(after.passwordHash).toBe(before.passwordHash); // unchanged — never overwritten
    expect(after.displayName).toBe(before.displayName);
    expect(await prisma.user.count({ where: { email: VALID.email } })).toBe(1); // no duplicate created either
  });

  it("email comparison for the already-exists check is case-sensitive on the stored (already-normalized) value, matching how validateBootstrap normalizes before calling in", async () => {
    // validateBootstrap always normalizes to lowercase before this function ever sees the data,
    // so in practice this function only ever receives a lowercase email — verified end to end here.
    const validated = validateBootstrap(
      { NODE_ENV: "production", DIRECT_URL: "postgresql://fake", SINGLE_ACCOUNT_EMAIL: "Sample.Student@EXAMPLE.EDU", SINGLE_ACCOUNT_BOOTSTRAP_PASSWORD: VALID.password },
      "SAMPLE.STUDENT@EXAMPLE.EDU",
    );
    expect(validated.ok).toBe(true);
    if (!validated.ok) return;
    expect(validated.data.email).toBe("sample.student@example.edu");

    const r = await createSingleUserRecord(prisma, validated.data);
    expect(r.ok).toBe(true);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: r.userId! } });
    expect(row.email).toBe("sample.student@example.edu");
  });
});
