// Marketing → Marketing Dashboard "Latest" cards (read only). Seeds two search terms (one with results, one without) and
// removes them afterwards. Sign-ups are checked for shape and type only, since the dev database has no orders to rank.
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { clampSearchFilter } from "../src/latestLists.js";
import { latestSearches, latestSignups } from "../src/routeDb.js";
import { closeDb, insertRow, query } from "./support/dialect.js";

const HIT = "TST MKT LATEST HIT 990988";
const ZERO = "TST MKT LATEST ZERO 990988";
const ids: number[] = [];

before(async () => {
  ids.push(await insertRow(
    "INSERT INTO catalogsearch_query (query_text, store_id, num_results, popularity, updated_at) VALUES (?, 1, 4, 1, NOW())",
    [HIT], "query_id"));
  ids.push(await insertRow(
    "INSERT INTO catalogsearch_query (query_text, store_id, num_results, popularity, updated_at) VALUES (?, 1, 0, 1, NOW())",
    [ZERO], "query_id"));
});

after(async () => {
  for (const id of ids) await query("DELETE FROM catalogsearch_query WHERE query_id = ?", [id]);
  await closeDb();
});

test("the search filter is clamped to all, hit or zero", () => {
  assert.equal(clampSearchFilter("hit"), "hit");
  assert.equal(clampSearchFilter("zero"), "zero");
  assert.equal(clampSearchFilter("other"), "all");
});

test("the latest terms with no results hold only zero-result terms, and include the seeded one", async () => {
  const rows = await latestSearches({ filter: "zero", n: 20 });
  assert.ok(rows.every((r) => r.results === 0 && r.type === "zero"));
  assert.ok(rows.some((r) => r.term === ZERO), "the seeded zero-result term is listed");
});

test("the latest terms with results hold only terms with results, and include the seeded one", async () => {
  const rows = await latestSearches({ filter: "hit", n: 20 });
  assert.ok(rows.every((r) => r.results > 0 && r.type === "hit"));
  assert.ok(rows.some((r) => r.term === HIT), "the seeded term with results is listed");
});

test("the latest terms are newest first and the count is respected", async () => {
  const rows = await latestSearches({ filter: "all", n: 3 });
  assert.ok(rows.length <= 3);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].updatedAt >= rows[i].updatedAt, "newest first");
});

test("the latest sign-ups by course type hold only that type, and the count is respected", async () => {
  const funded = await latestSignups({ type: "funded", n: 20 });
  assert.ok(funded.every((r) => r.type === "funded" && r.sku.startsWith("TGS-")));
  const nonwsq = await latestSignups({ type: "nonwsq", n: 20 });
  assert.ok(nonwsq.every((r) => r.type === "nonwsq" && !r.sku.startsWith("TGS-")));
  const all = await latestSignups({ type: "all", n: 5 });
  assert.ok(all.length <= 5);
});
