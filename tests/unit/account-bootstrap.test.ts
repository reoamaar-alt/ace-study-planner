import { describe, expect, it } from "vitest";
import { deriveDisplayName, redactSecrets, validateBootstrap, type BootstrapEnv } from "@/server/auth/account-bootstrap";

const FAKE_DIRECT_URL = "postgresql://neon_user:super-secret-db-password@ep-fake-12345.us-east-2.aws.neon.tech/neondb?sslmode=require";
const FAKE_PASSWORD = "correct horse battery staple 42";

type ValidationCase = [BootstrapEnv, string | undefined];

function baseEnv(overrides: Partial<BootstrapEnv> = {}): BootstrapEnv {
  return {
    NODE_ENV: "production",
    DIRECT_URL: FAKE_DIRECT_URL,
    SINGLE_ACCOUNT_EMAIL: "sample.student@example.edu",
    SINGLE_ACCOUNT_BOOTSTRAP_PASSWORD: FAKE_PASSWORD,
    ...overrides,
  };
}

describe("validateBootstrap", () => {
  it("accepts a valid, matching request and normalizes the email the same way sign-up does", () => {
    const r = validateBootstrap(baseEnv(), "  Sample.Student@EXAMPLE.EDU  ");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.email).toBe("sample.student@example.edu");
      expect(r.data.password).toBe(FAKE_PASSWORD);
      expect(r.data.studentLevel).toBe("COLLEGE");
      expect(r.data.displayName.length).toBeGreaterThan(0);
    }
  });

  it("refuses when NODE_ENV is not exactly \"production\"", () => {
    for (const nodeEnv of [undefined, "development", "test", "Production", "PRODUCTION "]) {
      const r = validateBootstrap(baseEnv({ NODE_ENV: nodeEnv }), "sample.student@example.edu");
      expect(r.ok).toBe(false);
      expect(!r.ok && r.error).toMatch(/NODE_ENV/i);
    }
  });

  it.each([
    ["DIRECT_URL", { DIRECT_URL: undefined }],
    ["SINGLE_ACCOUNT_EMAIL", { SINGLE_ACCOUNT_EMAIL: undefined }],
    ["SINGLE_ACCOUNT_BOOTSTRAP_PASSWORD", { SINGLE_ACCOUNT_BOOTSTRAP_PASSWORD: undefined }],
  ] as const)("refuses when %s is missing from the environment", (varName, overrides) => {
    const r = validateBootstrap(baseEnv(overrides), "sample.student@example.edu");
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain(varName);
  });

  it("refuses when no email argument is given", () => {
    const r = validateBootstrap(baseEnv(), undefined);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/usage/i);
  });

  it("refuses when the requested email does not exactly match SINGLE_ACCOUNT_EMAIL", () => {
    const r = validateBootstrap(baseEnv({ SINGLE_ACCOUNT_EMAIL: "sample.student@example.edu" }), "someone.else@example.edu");
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/does not exactly match/i);
  });

  it("still refuses a near-miss email (subdomain/typo), not just a wholly different address", () => {
    const r = validateBootstrap(baseEnv({ SINGLE_ACCOUNT_EMAIL: "sample.student@example.edu" }), "sample.student@example.edu.evil.example");
    expect(r.ok).toBe(false);
  });

  it("applies the same password rules as public sign-up (min length, common passwords, email-name reuse)", () => {
    const tooShort = validateBootstrap(baseEnv({ SINGLE_ACCOUNT_BOOTSTRAP_PASSWORD: "short1" }), "sample.student@example.edu");
    expect(tooShort.ok).toBe(false);

    const common = validateBootstrap(baseEnv({ SINGLE_ACCOUNT_BOOTSTRAP_PASSWORD: "password123" }), "sample.student@example.edu");
    expect(common.ok).toBe(false);

    // Email local-part is "sample.student" — a password containing "sample.student" should be refused,
    // exactly like registerUser()'s passwordContainsEmailLocalPart check.
    const reusesEmail = validateBootstrap(
      baseEnv({ SINGLE_ACCOUNT_EMAIL: "samplestudentname@example.edu", SINGLE_ACCOUNT_BOOTSTRAP_PASSWORD: "samplestudentname-is-my-password" }),
      "samplestudentname@example.edu",
    );
    expect(reusesEmail.ok).toBe(false);
    expect(!reusesEmail.ok && reusesEmail.error).toMatch(/account name/i);
  });

  it("never includes the actual password or DIRECT_URL value in any error message, across every failure path", () => {
    const attempts: ValidationCase[] = [
      [baseEnv({ NODE_ENV: undefined }), "sample.student@example.edu"],
      [baseEnv({ DIRECT_URL: undefined }), "sample.student@example.edu"],
      [baseEnv(), undefined],
      [baseEnv({ SINGLE_ACCOUNT_EMAIL: "sample.student@example.edu" }), "wrong@example.edu"],
      [baseEnv({ SINGLE_ACCOUNT_BOOTSTRAP_PASSWORD: "short1" }), "sample.student@example.edu"],
    ];
    for (const [env, email] of attempts) {
      const r = validateBootstrap(env, email);
      expect(r.ok).toBe(false);
      const text = !r.ok ? r.error : "";
      expect(text).not.toContain(FAKE_PASSWORD);
      expect(text).not.toContain(FAKE_DIRECT_URL);
      expect(text).not.toContain("super-secret-db-password");
    }
  });
});

describe("deriveDisplayName", () => {
  it("derives a readable name from the email's account-name part, never echoing the domain", () => {
    expect(deriveDisplayName("sample.student@example.edu")).toBe("Sample student");
    expect(deriveDisplayName("j.doe123@example.edu")).toMatch(/^J/);
  });

  it("falls back to a generic name for a degenerate local part", () => {
    expect(deriveDisplayName("123@example.edu")).toBe("Student");
  });
});

describe("redactSecrets", () => {
  it("replaces every occurrence of each secret, and ignores undefined/empty secrets safely", () => {
    const text = `Connection failed: ${FAKE_DIRECT_URL} using password ${FAKE_PASSWORD}`;
    const out = redactSecrets(text, [FAKE_DIRECT_URL, FAKE_PASSWORD, undefined, ""]);
    expect(out).not.toContain(FAKE_DIRECT_URL);
    expect(out).not.toContain(FAKE_PASSWORD);
    expect(out).not.toContain("super-secret-db-password");
    expect(out).toContain("[REDACTED]");
  });

  it("leaves ordinary text untouched when no secret is present", () => {
    expect(redactSecrets("nothing sensitive here", [FAKE_PASSWORD])).toBe("nothing sensitive here");
  });
});
