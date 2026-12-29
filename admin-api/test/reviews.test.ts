// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
// Marketing → Featured Reviews (read only) against the local dev database. Seeds one approved and one unapproved featured
// review (plus a review entity type if the database has none), then removes exactly those rows.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { listFeaturedReviews } from "../src/routeDb.js";
import { closeDb, insertRow, query } from "./support/dialect.js";

const NICK = "TST Reviewer 990984";
const ids: number[] = [];
let entityTypeId = 0;
let addedEntityType = false;

before(async () => {
  const [existing] = await query<{ entity_id: number }>("SELECT entity_id FROM review_entity WHERE entity_code = 'product'");
  if (existing) entityTypeId = Number(existing.entity_id);
  else {
    entityTypeId = await insertRow("INSERT INTO review_entity (entity_code) VALUES ('product')", [], "entity_id");
    addedEntityType = true;
  }
  for (const [status, detail] of [[1, "Great course, TST approved"], [2, "TST not approved"]] as const) {
    const id = await insertRow(
      "INSERT INTO review (created_at, entity_id, entity_pk_value, status_id, is_featured) VALUES (NOW(), ?, 990984, ?, 1)",
      [entityTypeId, status], "review_id");
    ids.push(id);
    await query("INSERT INTO review_detail (review_id, store_id, title, detail, nickname) VALUES (?, 1, 'TST title', ?, ?)", [id, detail, NICK]);
  }
});

after(async () => {
  for (const id of ids) {
    await query("DELETE FROM review_detail WHERE review_id = ?", [id]);
    await query("DELETE FROM review WHERE review_id = ?", [id]);
  }
  if (addedEntityType) await query("DELETE FROM review_entity WHERE entity_id = ?", [entityTypeId]);
  await closeDb();
});

test("featured reviews show the quote, the nickname and whether the review is approved", async () => {
  const r = await listFeaturedReviews({});
  const approved = r.rows.find((x) => x.id === ids[0]);
  const hidden = r.rows.find((x) => x.id === ids[1]);
  assert.ok(approved && hidden, "both seeded reviews are on the first page (newest first)");
  assert.equal(approved!.nickname, NICK);
  assert.equal(approved!.quote, "Great course, TST approved");
  assert.equal(approved!.score, 5, "no votes means the PHP default of 5");
  assert.equal(approved!.approved, true);
  assert.equal(hidden!.approved, false);
});

test("the counts give the featured total, the live ones, and the hidden ones that never reach the storefront", async () => {
  const r = await listFeaturedReviews({});
  assert.equal(r.hidden, r.total - r.live);
  assert.ok(r.live >= 1 && r.hidden >= 1);
});
