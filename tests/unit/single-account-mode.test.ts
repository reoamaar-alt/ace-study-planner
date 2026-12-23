import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getEnv, isAllowedAccount, isSingleAccountMode, isRealAIConfigured, resetEnvCache } from "@/lib/env";

/**
 * Single-account mode is the single-account restriction for private deployments
 * (docs/PRIVACY_SECURITY.md). These tests exercise the env-level guarantees directly;
 * tests/integration covers the same behaviour end to end through the actual server actions.
 */

const BASE_ENV = {
  DATABASE_URL: "postgresql://x",
  TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64"),
};

let savedEnv: NodeJS.ProcessEnv;

beforeEach(() => {
  savedEnv = { ...process.env };
  for (const k of Object.keys(BASE_ENV)) process.env[k] = BASE_ENV[k as keyof typeof BASE_ENV];
  resetEnvCache();
});

afterEach(() => {
  process.env = savedEnv;
  resetEnvCache();
});

describe("single-account mode", () => {
  it("is off by default", () => {
    expect(isSingleAccountMode()).toBe(false);
  });

  it("turns on only with the exact string \"true\"", () => {
    for (const v of ["1", "yes", "TRUE", "on", ""]) {
      process.env.SINGLE_ACCOUNT_MODE = v;
      resetEnvCache();
      expect(isSingleAccountMode()).toBe(false);
    }
    process.env.SINGLE_ACCOUNT_MODE = "true";
    resetEnvCache();
    expect(isSingleAccountMode()).toBe(true);
  });

  describe("isAllowedAccount", () => {
    it("allows every account when single-account mode is off, regardless of SINGLE_ACCOUNT_EMAIL", () => {
      process.env.SINGLE_ACCOUNT_MODE = "false";
      process.env.SINGLE_ACCOUNT_EMAIL = "owner@example.test";
      resetEnvCache();
      expect(isAllowedAccount("someone-else@example.test")).toBe(true);
    });

    it("fails CLOSED (denies everyone) when single-account mode is on but no account is configured", () => {
      process.env.SINGLE_ACCOUNT_MODE = "true";
      delete process.env.SINGLE_ACCOUNT_EMAIL;
      resetEnvCache();
      expect(isAllowedAccount("anyone@example.test")).toBe(false);
    });

    it("allows only the configured account, case-insensitively, once single-account mode is on", () => {
      process.env.SINGLE_ACCOUNT_MODE = "true";
      process.env.SINGLE_ACCOUNT_EMAIL = "Sample.Student@Example.Test";
      resetEnvCache();
      expect(isAllowedAccount("sample.student@example.test")).toBe(true);
      expect(isAllowedAccount("SAMPLE.STUDENT@EXAMPLE.TEST")).toBe(true);
      expect(isAllowedAccount("someone-else@example.test")).toBe(false);
      expect(isAllowedAccount("sample.student@example.test.evil")).toBe(false); // no suffix match
    });
  });

  describe("AI is force-disabled in single-account mode", () => {
    it("isRealAIConfigured() is false in single-account mode even with a full real-provider configuration", () => {
      process.env.SINGLE_ACCOUNT_MODE = "true";
      process.env.AI_PROVIDER = "anthropic";
      process.env.ANTHROPIC_API_KEY = "sk-ant-real-key-would-go-here";
      resetEnvCache();
      expect(isRealAIConfigured()).toBe(false);
    });

    it("outside single-account mode, the same configuration DOES report a real provider", () => {
      process.env.SINGLE_ACCOUNT_MODE = "false";
      process.env.AI_PROVIDER = "anthropic";
      process.env.ANTHROPIC_API_KEY = "sk-ant-real-key-would-go-here";
      resetEnvCache();
      expect(isRealAIConfigured()).toBe(true);
    });
  });

  describe("COURSE_RETENTION_DAYS", () => {
    it("defaults to 365 and can be overridden for a shorter 90-day value", () => {
      resetEnvCache();
      expect(getEnv().COURSE_RETENTION_DAYS).toBe(365);
      process.env.COURSE_RETENTION_DAYS = "90";
      resetEnvCache();
      expect(getEnv().COURSE_RETENTION_DAYS).toBe(90);
    });
  });
});
