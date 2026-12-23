import "dotenv/config";
import { runRetention } from "../src/server/retention";
import { prisma } from "../src/server/db";

runRetention()
  .then((r) => console.log("Retention run complete:", r))
  .catch((e) => {
    console.error("Retention run failed:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
