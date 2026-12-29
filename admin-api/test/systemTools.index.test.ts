// System → Index Management (read only) against the local dev database. Seeds one indexer row and removes it.
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { listIndexers } from "../src/routeDb.js";
import { closeDb, insertRow, query } from "./support/dialect.js";

const CODE = "tst_sys_indexer";
let processId = 0;

before(async () => {
  processId = await insertRow(
    "INSERT INTO index_process (indexer_code, status, mode, started_at, ended_at) VALUES (?, 'require_reindex', 'manual', NOW(), NOW())",
    [CODE], "process_id");
});

after(async () => {
  await query("DELETE FROM index_process WHERE process_id = ?", [processId]);
  await closeDb();
});

test("indexers show their mode, state label and whether a reindex is required", async () => {
  const ours = (await listIndexers()).find((r) => r.id === processId);
  assert.ok(ours, "the seeded indexer is listed");
  assert.equal(ours!.code, CODE);
  assert.equal(ours!.mode, "Manual Update");
  assert.equal(ours!.status, "Reindex Required");
  assert.equal(ours!.updateRequired, true);
});
