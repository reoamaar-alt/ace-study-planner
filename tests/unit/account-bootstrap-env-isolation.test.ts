import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Regression test for a real bug: src/server/auth/account-bootstrap.ts used to import signUpSchema
 * and passwordContainsEmailLocalPart from ./accounts, which also imports the shared `prisma`
 * client from ../db — and ../db creates its PrismaClient at MODULE-EVALUATION time, throwing
 * "DATABASE_URL is not set" merely by being imported, regardless of whether the importer ever
 * uses it. That meant the account-bootstrap CLI (which intentionally uses DIRECT_URL only, per its
 * own documented contract) unexpectedly also required DATABASE_URL to be set, just to load.
 *
 * Fixed by moving signUpSchema/passwordContainsEmailLocalPart into ./sign-up-rules, a module with
 * no "../db" import at all. This test proves the fix by deleting DATABASE_URL from the environment
 * and freshly importing account-bootstrap.ts in isolation (vi.resetModules() forces real
 * re-evaluation, not a cached import from an earlier test) — if the bug ever comes back, this
 * import rejects instead of resolving.
 */
describe("account-bootstrap module import never requires DATABASE_URL", () => {
  const savedDatabaseUrl = process.env.DATABASE_URL;

  beforeEach(() => {
    delete process.env.DATABASE_URL;
    vi.resetModules();
  });

  afterEach(() => {
    if (savedDatabaseUrl !== undefined) process.env.DATABASE_URL = savedDatabaseUrl;
    vi.resetModules();
  });

  it("imports and runs successfully with DATABASE_URL completely unset — only DIRECT_URL is ever required", async () => {
    const mod = await import("@/server/auth/account-bootstrap");
    const result = mod.validateBootstrap({ NODE_ENV: "production", DIRECT_URL: "postgresql://probe-only-not-a-real-connection" }, undefined);
    // Refused for an ordinary, expected reason (missing SINGLE_ACCOUNT_EMAIL) — the point of this
    // test is that we got a normal validation result at all, instead of an import-time exception.
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(/SINGLE_ACCOUNT_EMAIL/);
  });

  it("createSingleUserRecord itself is importable too, without DATABASE_URL", async () => {
    const mod = await import("@/server/auth/account-bootstrap");
    expect(typeof mod.createSingleUserRecord).toBe("function");
  });
});
