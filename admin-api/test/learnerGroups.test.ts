// Learner Group list (read only) against the local dev database. Seeds one test-only group and removes it afterwards.
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { listLearnerGroups } from "../src/routeDb.js";
import { closeDb, insertRow, query } from "./support/dialect.js";

const CODE = "TST Learner Group 990994";
let groupId = 0;

before(async () => {
  groupId = await insertRow("INSERT INTO customer_group (customer_group_code, tax_class_id) VALUES (?, 3)", [CODE], "customer_group_id");
});

after(async () => {
  await query("DELETE FROM customer_group WHERE customer_group_id = ?", [groupId]);
  await closeDb();
});

test("learner groups list each group with its code and learner count", async () => {
  const all = await listLearnerGroups({});
  const ours = all.rows.find((r) => r.id === groupId);
  assert.ok(ours, "the seeded group is listed");
  assert.equal(ours!.code, CODE);
  assert.equal(ours!.members, 0);
  assert.equal(all.total, all.rows.length);
});

test("the search narrows the list to matching group names", async () => {
  const hit = await listLearnerGroups({ q: "990994" });
  assert.ok(hit.rows.some((r) => r.id === groupId));
  const miss = await listLearnerGroups({ q: "no-such-group-xyz" });
  assert.equal(miss.rows.length, 0);
});
