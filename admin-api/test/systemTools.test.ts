// System → Manage Stores and Order Statuses (read only) against the local dev database. Seeds one website, store group,
// store view and one order status with a state, then removes exactly those rows.
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { listOrderStatuses, listStores } from "../src/routeDb.js";
import { closeDb, insertRow, query } from "./support/dialect.js";

const STATUS = "tst_sys_status";
let websiteId = 0;
let groupId = 0;
let storeId = 0;

before(async () => {
  websiteId = await insertRow("INSERT INTO core_website (code, name, sort_order, default_group_id, is_default) VALUES ('tst_sys_web', 'TST Website', 0, 0, 0)", [], "website_id");
  groupId = await insertRow("INSERT INTO core_store_group (website_id, name, root_category_id, default_store_id) VALUES (?, 'TST Store', 0, 0)", [websiteId], "group_id");
  storeId = await insertRow("INSERT INTO core_store (code, website_id, group_id, name, sort_order, is_active) VALUES ('tst_sys_store', ?, ?, 'TST Store View', 0, 0)", [websiteId, groupId], "store_id");
  await query("INSERT INTO sales_order_status (status, label) VALUES (?, 'TST System Status')", [STATUS]);
  await query("INSERT INTO sales_order_status_state (status, state, is_default) VALUES (?, 'new', 0)", [STATUS]);
});

after(async () => {
  await query("DELETE FROM sales_order_status_state WHERE status = ?", [STATUS]);
  await query("DELETE FROM sales_order_status WHERE status = ?", [STATUS]);
  await query("DELETE FROM core_store WHERE store_id = ?", [storeId]);
  await query("DELETE FROM core_store_group WHERE group_id = ?", [groupId]);
  await query("DELETE FROM core_website WHERE website_id = ?", [websiteId]);
  await closeDb();
});

test("stores list each store view with its website and group, and leave out the admin store", async () => {
  const rows = await listStores();
  assert.ok(rows.every((r) => r.storeId !== 0), "the admin store is never listed");
  const ours = rows.find((r) => r.storeId === storeId);
  assert.ok(ours, "the seeded store view is listed");
  assert.equal(ours!.website, "TST Website");
  assert.equal(ours!.group, "TST Store");
  assert.equal(ours!.store, "TST Store View");
  assert.equal(ours!.code, "tst_sys_store");
  assert.equal(ours!.active, false);
});

test("order statuses list each status with its state and default flag", async () => {
  const rows = await listOrderStatuses();
  const ours = rows.filter((r) => r.status === STATUS);
  assert.equal(ours.length, 1);
  assert.equal(ours[0].label, "TST System Status");
  assert.equal(ours[0].state, "new");
  assert.equal(ours[0].isDefault, false);
});
