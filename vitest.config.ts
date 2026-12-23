import "dotenv/config";
import { defineConfig } from "vitest/config";
import path from "node:path";

const alias = {
  "@": path.resolve(import.meta.dirname, "src"),
  // `server-only` throws outside a React server build; tests run in plain Node.
  "server-only": path.resolve(import.meta.dirname, "tests/stubs/server-only.ts"),
};

export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias },
        test: { name: "unit", include: ["tests/unit/**/*.test.ts"], environment: "node" },
      },
      {
        resolve: { alias },
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          environment: "node",
          // Point the app at the TEST database and a fixed, throwaway encryption key.
          env: {
            DATABASE_URL: process.env.TEST_DATABASE_URL ?? "",
            TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
            APP_URL: "http://localhost:3000",
            CANVAS_CLIENT_ID: "test-client-id",
            CANVAS_CLIENT_SECRET: "test-client-secret",
          },
          // These tests use a real PostgreSQL database (TEST_DATABASE_URL) and share it.
          fileParallelism: false,
          globalSetup: ["tests/integration/global-setup.ts"],
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
