import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { passwordContainsEmailLocalPart, signUpSchema } from "./sign-up-rules";
import { hashPassword } from "../password";

/**
 * Core logic for the one-time account bootstrap CLI (scripts/create-single-user.ts). Split out
 * from the script itself so it's directly unit/integration-testable without spawning a process or
 * calling process.exit — see tests/unit/account-bootstrap.test.ts and
 * tests/integration/account-bootstrap.test.ts.
 *
 * This is an intentional, narrow administrative exception to SINGLE_ACCOUNT_MODE's public sign-up block —
 * it does not weaken that block (registerUser() and its single-account-mode check are untouched), it is the
 * sanctioned way to create the ONE account single-account mode allows when self-service registration is
 * disabled. It reuses the exact same password/email validation as normal registration
 * (signUpSchema, passwordContainsEmailLocalPart, from ./sign-up-rules) so there is no separate,
 * potentially weaker, rule set for this path.
 *
 * Deliberately imports from ./sign-up-rules, NOT ./accounts — accounts.ts imports the shared
 * `prisma` client from ../db, which throws if DATABASE_URL is unset merely by being imported
 * (module-level PrismaClient construction). This module (and the CLI script that uses it) only
 * ever needs DIRECT_URL; it must never transitively require DATABASE_URL too.
 */

export interface BootstrapEnv {
  NODE_ENV?: string;
  DIRECT_URL?: string;
  SINGLE_ACCOUNT_EMAIL?: string;
  SINGLE_ACCOUNT_BOOTSTRAP_PASSWORD?: string;
}

export type StudentLevel = "HIGH_SCHOOL" | "COLLEGE";

export interface ValidatedBootstrapUser {
  email: string;
  password: string;
  displayName: string;
  studentLevel: StudentLevel;
}

export type ValidationResult = { ok: true; data: ValidatedBootstrapUser } | { ok: false; error: string };

// Single-account deployments default to the college level; the owner can change it in Settings.
const STUDENT_LEVEL_DEFAULT: StudentLevel = "COLLEGE";

/** Derives a minimal display name from the email's account-name part; never asks the operator for one. */
export function deriveDisplayName(email: string): string {
  const local = email.split("@")[0] ?? "";
  const cleaned = local.replace(/[^a-zA-Z]+/g, " ").trim();
  const name = cleaned.length > 0 ? cleaned : "Student";
  return (name.slice(0, 1).toUpperCase() + name.slice(1)).slice(0, 60);
}

/**
 * Pure validation: no database access, no logging, no process.exit — safe to call directly in
 * tests. Every failure path returns a plain `error` string; none of them ever interpolate
 * `SINGLE_ACCOUNT_BOOTSTRAP_PASSWORD` or `DIRECT_URL`'s actual value (see tests/unit/account-bootstrap.test.ts
 * "never logs a secret").
 */
export function validateBootstrap(env: BootstrapEnv, requestedEmail: string | undefined): ValidationResult {
  if (env.NODE_ENV !== "production") {
    return { ok: false, error: 'Refusing to run: NODE_ENV must be exactly "production". This script only targets the deployed database.' };
  }
  if (!env.DIRECT_URL) return { ok: false, error: "DIRECT_URL is not set. Set it to the database's DIRECT (unpooled) connection string before running this script." };
  if (!env.SINGLE_ACCOUNT_EMAIL) return { ok: false, error: "SINGLE_ACCOUNT_EMAIL is not set." };
  if (!env.SINGLE_ACCOUNT_BOOTSTRAP_PASSWORD) return { ok: false, error: "SINGLE_ACCOUNT_BOOTSTRAP_PASSWORD is not set." };
  if (!requestedEmail) return { ok: false, error: "Usage: npm run account:create -- <email>. <email> must exactly match SINGLE_ACCOUNT_EMAIL." };

  const parsed = signUpSchema.safeParse({
    displayName: deriveDisplayName(requestedEmail),
    email: requestedEmail,
    password: env.SINGLE_ACCOUNT_BOOTSTRAP_PASSWORD,
    studentLevel: STUDENT_LEVEL_DEFAULT,
    attested13Plus: true,
  });
  if (!parsed.success) {
    const messages = parsed.error.issues.map((i) => i.message).join(" ");
    return { ok: false, error: `Invalid email or password: ${messages}` };
  }
  if (passwordContainsEmailLocalPart(parsed.data.email, parsed.data.password)) {
    return { ok: false, error: "Invalid password: don't use the email's account name in the password." };
  }

  const configuredEmail = env.SINGLE_ACCOUNT_EMAIL.trim().toLowerCase();
  if (parsed.data.email !== configuredEmail) {
    return { ok: false, error: "Refusing: the requested email does not exactly match SINGLE_ACCOUNT_EMAIL." };
  }

  return { ok: true, data: parsed.data };
}

export interface CreateResult {
  ok: boolean;
  error?: string;
  userId?: string;
}

/**
 * The only database write this module performs: create exactly one User row. Takes an
 * already-connected PrismaClient so it's testable against the integration test database — the CLI
 * script itself constructs a client pointed at DIRECT_URL and passes it in. Never creates sample
 * data, never updates an existing row.
 */
export async function createSingleUserRecord(prisma: PrismaClient, data: ValidatedBootstrapUser): Promise<CreateResult> {
  const existing = await prisma.user.findUnique({ where: { email: data.email }, select: { id: true } });
  if (existing) return { ok: false, error: "A user with this email already exists. Refusing to overwrite it." };

  const passwordHash = await hashPassword(data.password);
  const user = await prisma.user.create({
    data: { email: data.email, displayName: data.displayName, studentLevel: data.studentLevel, attested13Plus: true, passwordHash },
    select: { id: true },
  });
  return { ok: true, userId: user.id };
}

/** Replaces every occurrence of each given secret with a fixed marker. Defence in depth for error logging. */
export function redactSecrets(text: string, secrets: (string | undefined)[]): string {
  let out = text;
  for (const s of secrets) {
    if (s) out = out.split(s).join("[REDACTED]");
  }
  return out;
}
