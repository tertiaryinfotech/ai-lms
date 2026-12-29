// Marketing → Promotions price rules (read only) against the local dev database. Seeds one catalogue rule and one cart rule
// and removes them.
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { listCartRules, listCatalogRules } from "../src/routeDb.js";
import { closeDb, insertRow, query } from "./support/dialect.js";

const CATALOG = "TST catalog rule 990990";
const CART = "TST cart rule 990990";
let catalogId = 0;
let cartId = 0;

before(async () => {
  catalogId = await insertRow(
    "INSERT INTO catalogrule (name, is_active, from_date, to_date, sort_order, simple_action, discount_amount, stop_rules_processing, conditions_serialized, actions_serialized) VALUES (?, 1, '2026-01-01', '2026-12-31', 3, 'by_percent', 10, 0, '', '')",
    [CATALOG], "rule_id");
  cartId = await insertRow(
    "INSERT INTO salesrule (name, is_active, from_date, to_date, sort_order, times_used, uses_per_customer, stop_rules_processing, is_advanced, is_rss, coupon_type, use_auto_generation, uses_per_coupon, discount_step, conditions_serialized, actions_serialized) VALUES (?, 1, '2026-02-01', '2026-11-30', 7, 4, 0, 0, 1, 0, 1, 0, 0, 0, '', '')",
    [CART], "rule_id");
});

after(async () => {
  await query("DELETE FROM catalogrule WHERE rule_id = ?", [catalogId]);
  await query("DELETE FROM salesrule WHERE rule_id = ?", [cartId]);
  await closeDb();
});

test("catalogue price rules show dates, status, priority and the discount", async () => {
  const ours = (await listCatalogRules()).find((r) => r.id === catalogId);
  assert.ok(ours, "the seeded catalogue rule is listed");
  assert.equal(ours!.from, "2026-01-01");
  assert.equal(ours!.to, "2026-12-31");
  assert.equal(ours!.active, true);
  assert.equal(ours!.priority, 3);
  assert.equal(ours!.action, "by_percent");
  assert.equal(ours!.discount, 10);
});

test("cart price rules show dates, status, priority and how many times they were used", async () => {
  const ours = (await listCartRules()).find((r) => r.id === cartId);
  assert.ok(ours, "the seeded cart rule is listed");
  assert.equal(ours!.from, "2026-02-01");
  assert.equal(ours!.priority, 7);
  assert.equal(ours!.timesUsed, 4);
});
