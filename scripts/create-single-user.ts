/**
 * One-time CLI: creates the one account for a SINGLE_ACCOUNT_MODE=true deployment, since public
 * sign-up is (correctly) disabled. Run manually, locally, against the production database —
 * never through the website, never part of a build or deploy step. Set the variables below
 * in your shell for one invocation, then clear them.
 *
 * Deliberately does NOT `import "dotenv/config"` (unlike scripts/retention.ts and prisma/seed.ts) —
 * this script must run only against environment variables the operator sets explicitly for this one
 * invocation (pointed at production), never against whatever happens to be in a local .env file.
 *
 * Usage:
 *   $env:NODE_ENV = "production"
 *   $env:DIRECT_URL = "<direct (unpooled) connection string>"
 *   $env:SINGLE_ACCOUNT_EMAIL = "<the one allowed email>"
 *   $env:SINGLE_ACCOUNT_BOOTSTRAP_PASSWORD = "<the password, entered without echoing>"
 *   npm run account:create -- $env:SINGLE_ACCOUNT_EMAIL
 *
 * Never prints the password, the password hash, DIRECT_URL, or any other database credential —
 * see redactSecrets() below, applied to every error path including unexpected exceptions.
 */
import { fileURLToPath } from "node:url";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { createSingleUserRecord, redactSecrets, validateBootstrap } from "../src/server/auth/account-bootstrap";

async function main(): Promise<void> {
  const requestedEmail = process.argv[2];
  const env = {
    NODE_ENV: process.env.NODE_ENV,
    DIRECT_URL: process.env.DIRECT_URL,
    SINGLE_ACCOUNT_EMAIL: process.env.SINGLE_ACCOUNT_EMAIL,
    SINGLE_ACCOUNT_BOOTSTRAP_PASSWORD: process.env.SINGLE_ACCOUNT_BOOTSTRAP_PASSWORD,
  };

  const validated = validateBootstrap(env, requestedEmail);
  if (!validated.ok) {
    console.error(`create-single-user: ${validated.error}`);
    process.exitCode = 1;
    return;
  }

  const directUrl = env.DIRECT_URL as string; // present — validateBootstrap already checked
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: directUrl }) });
  try {
    const result = await createSingleUserRecord(prisma, validated.data);
    if (!result.ok) {
      console.error(`create-single-user: ${result.error}`);
      process.exitCode = 1;
      return;
    }
    console.log(`create-single-user: created the account for ${validated.data.email} (user id ${result.userId}).`);
    console.log("Sign in at the deployed URL with that email and the password you entered. No other data was created.");
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error(`create-single-user: unexpected error — ${redactSecrets(message, [directUrl, env.SINGLE_ACCOUNT_BOOTSTRAP_PASSWORD])}`);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

// Only run when this file is the process entry point — importing it (e.g. from a test) must not
// trigger a live run.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  void main();
}
