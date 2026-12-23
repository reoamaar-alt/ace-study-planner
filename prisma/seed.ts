/**
 * Development seed: two FICTIONAL demo accounts pre-connected to the sample school.
 *   maya.sample@example.test   (high school)   jordan.sample@example.test   (college)
 * Both use the password below. Never run this against a production database.
 * Run with: npm run db:seed   (requires PostgreSQL and .env)
 */
import "dotenv/config";
import { connectSample } from "../src/server/connections";
import { prisma } from "../src/server/db";
import { hashPassword } from "../src/server/password";

const PASSWORD = "sample-password-123";

const DEMOS = [
  { email: "maya.sample@example.test", displayName: "Maya", studentLevel: "HIGH_SCHOOL" as const, persona: "high-school" as const },
  { email: "jordan.sample@example.test", displayName: "Jordan", studentLevel: "COLLEGE" as const, persona: "college" as const },
];

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Refusing to seed demo accounts in production.");
  for (const d of DEMOS) {
    const user = await prisma.user.upsert({
      where: { email: d.email },
      create: { email: d.email, displayName: d.displayName, studentLevel: d.studentLevel, attested13Plus: true, passwordHash: await hashPassword(PASSWORD) },
      update: {},
    });
    const { sync } = await connectSample(user.id, d.persona);
    console.log(`${d.email}: ${sync.ok ? `${sync.courses} courses, ${sync.assignments} assignments` : sync.message}`);
  }
  console.log(`Done. Sign in with password "${PASSWORD}".`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
