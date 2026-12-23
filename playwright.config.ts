import "dotenv/config";
import { defineConfig, devices } from "@playwright/test";

/**
 * E2E runs against the PRODUCTION build (`npm run build` first). It needs PostgreSQL running
 * (`npm run db:dev`) and the same .env as the app; tests create their own uniquely-named users.
 */
const PORT = Number(process.env.E2E_PORT ?? 3000);

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "desktop", testIgnore: /.*\.mobile\.spec\.ts/, use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", testMatch: /.*\.mobile\.spec\.ts/, use: { ...devices["Pixel 5"] } },
  ],
  webServer: {
    command: "npm run start",
    url: `http://localhost:${PORT}`,
    // E2E creates dozens of accounts from one address, so relax ONLY the per-address limits for the test server.
    env: { SIGNUP_LIMIT_PER_HOUR: "10000", SIGNIN_IP_LIMIT_PER_15MIN: "10000" },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
