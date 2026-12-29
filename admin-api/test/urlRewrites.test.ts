// Marketing → URL Rewrite (read only) against the local dev database. Seeds one custom rewrite and removes it.
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { listUrlRewrites } from "../src/routeDb.js";
import { closeDb, insertRow, query } from "./support/dialect.js";

const REQUEST = "tst-rewrite-990986.html";
let rewriteId = 0;

before(async () => {
  rewriteId = await insertRow(
    "INSERT INTO core_url_rewrite (store_id, id_path, request_path, target_path, is_system, options) VALUES (1, 'tst/990986', ?, 'catalog/product/view/id/1', 0, 'RP')",
    [REQUEST], "url_rewrite_id");
});

after(async () => {
  await query("DELETE FROM core_url_rewrite WHERE url_rewrite_id = ?", [rewriteId]);
  await closeDb();
});

test("URL rewrites list the request and target paths, the type and the options, and search by path", async () => {
  const r = await listUrlRewrites({ q: REQUEST });
  assert.equal(r.total, 1);
  const row = r.rows[0];
  assert.equal(row.id, rewriteId);
  assert.equal(row.type, "Custom");
  assert.equal(row.idPath, "tst/990986");
  assert.equal(row.requestPath, REQUEST);
  assert.equal(row.targetPath, "catalog/product/view/id/1");
  assert.equal(row.options, "RP");
});
