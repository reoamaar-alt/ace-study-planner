// Starts a real PostgreSQL server for local development and tests (no Docker needed).
// Data lives in ./.pgdata (git-ignored) unless PGDATA_DIR is set. Stop with Ctrl+C.
// Tip: if this project lives in a cloud-synced folder (e.g. OneDrive), set PGDATA_DIR to a local, non-synced path.
// If you already have PostgreSQL (or use docker-compose.yml), you do not need this script.
import { existsSync } from "node:fs";
import path from "node:path";

// Windows on ARM64 runs the x64 Postgres binaries through emulation; the package only knows x64.
// (Install them with: npm i --no-save --force @embedded-postgres/windows-x64@18.4.0-beta.17)
if (process.platform === "win32" && process.arch === "arm64") {
  Object.defineProperty(process, "arch", { value: "x64" });
}
const { default: EmbeddedPostgres } = await import("embedded-postgres");

const PORT = Number(process.env.PGPORT ?? 54329);
const dataDir = path.resolve(process.env.PGDATA_DIR ?? ".pgdata");
const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: "gradepath",
  password: "gradepath",
  port: PORT,
  persistent: true,
  // New clusters must store international names and multilingual assignment text.
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
});

const fresh = !existsSync(path.join(dataDir, "PG_VERSION"));
if (fresh) await pg.initialise();
await pg.start();
for (const name of ["gradepath", "gradepath_test"]) {
  try {
    await pg.createDatabase(name);
  } catch {
    /* already exists */
  }
}
console.log(`PostgreSQL ready on postgresql://gradepath:gradepath@localhost:${PORT}/gradepath`);

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
setInterval(() => {}, 1 << 30);
