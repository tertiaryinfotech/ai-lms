// Marketing → Marketing Dashboard ranked cards (read only) against the local dev database. Seeds one search term with
// a hit today and a cumulative popularity, then removes exactly those rows. Every list is also run once with each
// period to check its query works on this schema (views and sign-ups are only checked for shape, since the dev
// database has no courses or orders to rank).
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { clampN, clampPeriod, clampType } from "../src/topLists.js";
import { topList } from "../src/routeDb.js";
import { closeDb, insertRow, query } from "./support/dialect.js";

const TERM = "TST MKT TOP 990987";
let queryId = 0;

before(async () => {
  queryId = await insertRow(
    "INSERT INTO catalogsearch_query (query_text, store_id, num_results, popularity, updated_at) VALUES (?, 1, 3, 77, NOW())",
    [TERM], "query_id");
  // UTC date, as the MySQL test's UTC_DATE() gave; passed in so the same statement runs on both databases.
  const utcToday = new Date().toISOString().slice(0, 10);
  await query("INSERT INTO mmd_search_term_daily (query_id, day, hits) VALUES (?, ?, 5)", [queryId, utcToday]);
});

after(async () => {
  await query("DELETE FROM mmd_search_term_daily WHERE query_id = ?", [queryId]);
  await query("DELETE FROM catalogsearch_query WHERE query_id = ?", [queryId]);
  await closeDb();
});

test("period and top N are clamped to the supported ranges", () => {
  assert.equal(clampPeriod("all"), "all");
  assert.equal(clampPeriod("1"), 1);
  assert.equal(clampPeriod("99"), 24);
  assert.equal(clampPeriod("0"), 1);
  assert.equal(clampPeriod("abc"), 12, "anything unreadable is the default 12 months");
  assert.equal(clampN("50"), 20);
  assert.equal(clampN("0"), 1);
  assert.equal(clampN(undefined), 10);
});

test("searches for the last 12 months count today's hits, with the term's results", async () => {
  const r = await topList({ key: "searches", period: "12", n: 20 });
  assert.equal(r.key, "searches");
  assert.equal(r.period, "12");
  assert.ok(r.since, "a window start date is returned");
  const row = r.rows.find((x) => x.id === queryId);
  assert.ok(row, "the seeded term is ranked");
  assert.equal(row!.name, TERM);
  assert.equal(row!.value, 5);
  assert.equal(row!.results, 3);
});

test("all-time searches use the cumulative popularity counter", async () => {
  const r = await topList({ key: "searches", period: "all", n: 20 });
  assert.equal(r.since, null);
  const row = r.rows.find((x) => x.id === queryId);
  assert.ok(row, "the seeded term is in the all-time top list");
  assert.equal(row!.value, 77);
});

test("the course type is clamped, and funded or non-WSQ lists hold only courses of that type", async () => {
  assert.equal(clampType("funded"), "funded");
  assert.equal(clampType("bogus"), "all");
  assert.equal(clampType(undefined), "all");
  for (const key of ["views", "signups"] as const) {
    const funded = await topList({ key, period: "all", n: 20, type: "funded" });
    assert.equal(funded.type, "funded");
    for (const row of funded.rows) assert.ok(row.sku.startsWith("TGS-"), `funded list holds only TGS- courses: ${row.sku}`);
    const nonwsq = await topList({ key, period: "all", n: 20, type: "nonwsq" });
    assert.equal(nonwsq.type, "nonwsq");
    for (const row of nonwsq.rows) assert.ok(!row.sku.startsWith("TGS-"), `non-WSQ list holds no TGS- courses: ${row.sku}`);
  }
  const search = await topList({ key: "searches", period: "all", n: 5, type: "funded" });
  assert.equal(search.type, "all", "search terms have no course type");
});

test("views and sign-ups run on this schema and return the requested shape", async () => {
  for (const key of ["views", "signups"] as const) {
    for (const period of ["1", "24", "all"]) {
      const r = await topList({ key, period, n: 5 });
      assert.equal(r.key, key);
      assert.ok(Array.isArray(r.rows));
      assert.ok(r.rows.length <= 5, "top N is respected");
      for (const row of r.rows) assert.equal(row.results, null, "only search terms carry a results count");
    }
  }
});
