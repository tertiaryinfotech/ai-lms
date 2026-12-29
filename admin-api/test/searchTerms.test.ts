// Marketing → Search Terms (read only) against the local dev database. Seeds one search term with a redirect, then removes it.
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { listSearchTerms } from "../src/routeDb.js";
import { closeDb, insertRow, query } from "./support/dialect.js";

const TERM = "tst search term 990985";
let queryId = 0;

before(async () => {
  queryId = await insertRow(
    "INSERT INTO catalogsearch_query (query_text, num_results, popularity, redirect, store_id, display_in_terms, is_active, is_processed, updated_at) VALUES (?, 3, 7, 'https://example.test/course', 1, 1, 1, 1, NOW())",
    [TERM], "query_id");
});

after(async () => {
  await query("DELETE FROM catalogsearch_query WHERE query_id = ?", [queryId]);
  await closeDb();
});

test("search terms list the term, its results, uses and redirect, and search by text", async () => {
  const r = await listSearchTerms({ q: TERM });
  assert.equal(r.total, 1);
  const row = r.rows[0];
  assert.equal(row.id, queryId);
  assert.equal(row.term, TERM);
  assert.equal(row.results, 3);
  assert.equal(row.uses, 7);
  assert.equal(row.redirect, "https://example.test/course");
  assert.equal(row.displayInTerms, true);
});
