import { execSync } from "node:child_process";
import "dotenv/config";

/** Applies migrations to the dedicated TEST database before integration tests run. */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL is not set (see .env.example). Start PostgreSQL with `npm run db:dev`.");
  if (!/test/i.test(new URL(url).pathname)) throw new Error("Refusing to run integration tests: TEST_DATABASE_URL must point at a database with 'test' in its name.");
  execSync("npx prisma migrate deploy", { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } });
}
