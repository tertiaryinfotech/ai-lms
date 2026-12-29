// Creates the sign-in state tables (sql/pg/admin-state.sql). Adds tables only; existing data is untouched.
//   node --env-file=.env --import tsx scripts/pg/apply-admin-state.mts            -> local Postgres (PG_HOST)
//   node --env-file=.env --import tsx scripts/pg/apply-admin-state.mts --neon     -> Neon, from NEON_PG_URL
// Neon is used only when --neon is given, and the host is printed before anything runs.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const toNeon = process.argv.includes("--neon");
if (toNeon) {
  if (!process.env.NEON_PG_URL) throw new Error("NEON_PG_URL is not set in .env");
  process.env.PG_URL = process.env.NEON_PG_URL;
}

// Imported after the target is chosen: pgdb.ts reads PG_URL when it loads.
const { pq, pgPool } = await import("../../src/pgdb.js");

const sqlPath = fileURLToPath(new URL("../../sql/pg/admin-state.sql", import.meta.url));
const statements = readFileSync(sqlPath, "utf8")
  .split("\n")
  .filter((line) => !line.trimStart().startsWith("--"))
  .join("\n")
  .split(";")
  .map((s) => s.trim())
  .filter(Boolean);

const host = toNeon ? new URL(process.env.PG_URL!).host : `${process.env.PG_HOST ?? "127.0.0.1"}:${process.env.PG_PORT ?? 5439}`;
console.log(`target: ${toNeon ? "Neon" : "local Postgres"} (${host})`);

try {
  for (const statement of statements) await pq(statement);
  const tables = await pq<{ table_name: string }>(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'admin_%' ORDER BY table_name",
  );
  console.log(`ok: ${tables.map((t) => t.table_name).join(", ")}`);
} finally {
  await pgPool.end();
}
