// Read-only admin lists (reschedule, refund, CMS, all reviews) against the local dev database. Seeds one row in
// each table with test-only markers and removes exactly those rows.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { maskNric } from "../src/adminLists.js";
import { listAllReviews, listCmsPages, listRefunds, listReschedules } from "../src/routeDb.js";
import { closeDb, query, runQuery } from "./support/dialect.js";

const MARK = "tst-adminlist-990992";
let rescheduleId = 0;
let refundId = 0;
let cmsId = 0;
let reviewId = 0;
let entityId = 0;
let addedEntity = false;

before(async () => {
  const [a] = await runQuery(
    "INSERT INTO mmd_reschedule_lead (name, nric, email, telephone, course, course_code, course_start_date, next_course_start_date, is_wsq, status, lms_status, created_at, updated_at) VALUES ('TST Resched', 'S1234567D', ?, '61000000', 'TST Course', 'C990992', '2026-03-01', '2026-04-01', 0, 'new', 'ok', NOW(), NOW())",
    [`${MARK}-r@example.test`]);
  rescheduleId = Number(a.insertId);
  const [b] = await runQuery(
    "INSERT INTO mmd_refund_lead (name, nric, email, telephone, course, course_code, order_ref, net_amount_paid, skillsfuture_claimed, refund_amount, source, status, created_at, updated_at) VALUES ('TST Refund', 'S7654321A', ?, '61000000', 'TST Course', 'C990992', 'TST-REF-990992', 100, 20, 80, 'withdrawal', 'new', NOW(), NOW())",
    [`${MARK}-f@example.test`]);
  refundId = Number(b.insertId);
  const [d] = await runQuery(
    "INSERT INTO cms_page (title, identifier, content_heading, content, creation_time, update_time, is_active, sort_order) VALUES ('TST CMS 990992', ?, 'h', 'c', NOW(), NOW(), 1, 0)",
    [`${MARK}-page`]);
  cmsId = Number(d.insertId);
  const [e] = await query<{ entity_id: number }>("SELECT entity_id FROM review_entity WHERE entity_code = 'product'");
  if (e) entityId = Number(e.entity_id);
  else {
    const [r] = await runQuery("INSERT INTO review_entity (entity_code) VALUES ('product')");
    entityId = Number(r.insertId);
    addedEntity = true;
  }
  const [f] = await runQuery("INSERT INTO review (created_at, entity_id, entity_pk_value, status_id, is_featured) VALUES (NOW(), ?, 990992, 3, 0)", [entityId]);
  reviewId = Number(f.insertId);
  await runQuery("INSERT INTO review_detail (review_id, store_id, title, detail, nickname) VALUES (?, 1, 'TST title', 'TST review 990992', 'TST Reviewer 990992')", [reviewId]);
});

after(async () => {
  await query("DELETE FROM mmd_reschedule_lead WHERE email LIKE ?", [`${MARK}%`]);
  await query("DELETE FROM mmd_refund_lead WHERE email LIKE ?", [`${MARK}%`]);
  await query("DELETE FROM cms_page WHERE page_id = ?", [cmsId]);
  await query("DELETE FROM review_detail WHERE review_id = ?", [reviewId]);
  await query("DELETE FROM review WHERE review_id = ?", [reviewId]);
  if (addedEntity) await query("DELETE FROM review_entity WHERE entity_id = ?", [entityId]);
  await closeDb();
});

test("NRIC is masked in the lists, keeping only the last four characters", () => {
  assert.equal(maskNric("S1234567D"), "****567D");
  assert.equal(maskNric(""), "");
  assert.equal(maskNric("ABC"), "****");
});

test("reschedule requests show the course, the dates, the masked NRIC and whether the course is WSQ", async () => {
  const ours = (await listReschedules({ q: MARK })).rows.find((r) => r.id === rescheduleId);
  assert.ok(ours);
  assert.equal(ours!.nric, "****567D");
  assert.equal(ours!.courseCode, "C990992");
  assert.equal(ours!.courseStart, "2026-03-01");
  assert.equal(ours!.nextStart, "2026-04-01");
  assert.equal(ours!.isWsq, false);
});

test("refund requests show the amounts and the masked NRIC", async () => {
  const ours = (await listRefunds({ q: MARK })).rows.find((r) => r.id === refundId);
  assert.ok(ours);
  assert.equal(ours!.nric, "****321A");
  assert.equal(ours!.netPaid, 100);
  assert.equal(ours!.skillsfutureClaimed, 20);
  assert.equal(ours!.refundAmount, 80);
  assert.equal(ours!.status, "new");
});

test("CMS pages show the title, the identifier, whether active and when updated", async () => {
  const ours = (await listCmsPages({ q: MARK })).rows.find((r) => r.id === cmsId);
  assert.ok(ours);
  assert.equal(ours!.title, "TST CMS 990992");
  assert.equal(ours!.active, true);
  assert.notEqual(ours!.updatedAt, "");
});

test("all reviews include every status, the featured flag and the score", async () => {
  const all = await listAllReviews({});
  const ours = all.rows.find((r) => r.id === reviewId);
  assert.ok(ours, "the seeded review is on the first page (newest first)");
  assert.equal(ours!.status, "Not approved");
  assert.equal(ours!.featured, false);
  assert.equal(ours!.quote, "TST review 990992");
  assert.equal(ours!.score, 5);
});
