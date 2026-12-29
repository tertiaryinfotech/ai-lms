// Marketing → Google Sitemap (read only) against the local dev database. Seeds one sitemap row and removes it.
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { listSitemaps } from "../src/routeDb.js";
import { closeDb, insertId, query } from "./support/dialect.js";

const FILE = "tst-sitemap-990987.xml";
let sitemapId = 0;

before(async () => {
  sitemapId = await insertId(
    "INSERT INTO sitemap (sitemap_type, sitemap_filename, sitemap_path, sitemap_time, store_id) VALUES ('xml', ?, '/', NOW(), 1)",
    "INSERT INTO sitemap (sitemap_type, sitemap_filename, sitemap_path, sitemap_time, store_id) VALUES ('xml', ?, '/', CURRENT_TIMESTAMP, 1) RETURNING sitemap_id",
    [FILE]);
});

after(async () => {
  await query("DELETE FROM sitemap WHERE sitemap_id = ?", [sitemapId]);
  await closeDb();
});

test("sitemaps list the filename, the path, the Google link and the time generated", async () => {
  const ours = (await listSitemaps()).find((r) => r.id === sitemapId);
  assert.ok(ours, "the seeded sitemap is listed");
  assert.equal(ours!.filename, FILE);
  assert.equal(ours!.path, "/");
  assert.equal(ours!.link, `/${FILE}`);
  assert.notEqual(ours!.generatedAt, "");
});
