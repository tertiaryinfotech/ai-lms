// Marketing → Affiliate Marketing (read only) against the local dev database. Seeds one affiliate with one attended and one
// registered referral, then removes them.
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { listAffiliates } from "../src/routeDb.js";
import { closeDb, insertRow, query } from "./support/dialect.js";

const CODE = "tst990989";
let affiliateId = 0;
const referralIds: number[] = [];

before(async () => {
  affiliateId = await insertRow(
    "INSERT INTO mmd_affiliate (code, name, email, phone, commission_amount, is_active, clicks, created_at, updated_at) VALUES (?, 'TST Affiliate', 'tst-aff-990989@example.test', '61000000', 50, 1, 12, NOW(), NOW())",
    [CODE], "affiliate_id");
  for (const [i, status, amount] of [[1, "attended", 50], [2, "registered", 50]] as const) {
    referralIds.push(await insertRow(
      "INSERT INTO mmd_affiliate_referral (affiliate_id, order_id, order_item_id, order_increment_id, learner_name, learner_email, product_id, course_sku, course_name, status, commission_amount, created_at, updated_at) VALUES (?, 0, ?, ?, 'TST Learner', 'tst-learner-990989@example.test', 0, 'C990989', 'TST Course', ?, ?, NOW(), NOW())",
      [affiliateId, 990989000 + i, `TST-AFF-${status}`, status, amount], "referral_id"));
  }
});

after(async () => {
  for (const id of referralIds) await query("DELETE FROM mmd_affiliate_referral WHERE referral_id = ?", [id]);
  await query("DELETE FROM mmd_affiliate WHERE affiliate_id = ?", [affiliateId]);
  await closeDb();
});

test("affiliates show their clicks, referrals, attended, payable and paid totals and tracking path", async () => {
  const ours = (await listAffiliates()).find((a) => a.id === affiliateId);
  assert.ok(ours, "the seeded affiliate is listed");
  assert.equal(ours!.clicks, 12);
  assert.equal(ours!.referrals, 2);
  assert.equal(ours!.attended, 1);
  assert.equal(ours!.payable, 50);
  assert.equal(ours!.paid, 0);
  assert.equal(ours!.trackingPath, `/affiliate-${CODE}`);
  assert.equal(ours!.active, true);
});
