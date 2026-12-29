// Pro Forma lookup (read only) against the local dev database. Seeds one order and its items and removes them.
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { storeDate } from "../src/proforma.js";
import { proformaByOrderNo } from "../src/routeDb.js";
import { closeDb, insertRow, query } from "./support/dialect.js";

const ORDER_ID = 990991;
const NO = "TSTPF-990991";
let parentItemId = 0;

before(async () => {
  await query(
    "INSERT INTO sales_flat_order (entity_id, state, status, increment_id, created_at, customer_email, customer_firstname, customer_lastname, order_currency_code, grand_total) VALUES (?, 'new', 'pending', ?, '2026-12-27 20:00:00', 'pf@example.test', 'Pro', 'Forma', 'SGD', 214.00)",
    [ORDER_ID, NO]);
  parentItemId = await insertRow(
    "INSERT INTO sales_flat_order_item (order_id, product_id, parent_item_id, name, qty_ordered, created_at, updated_at) VALUES (?, 0, NULL, 'Python Basics', 1, NOW(), NOW())",
    [ORDER_ID], "item_id");
  await query(
    "INSERT INTO sales_flat_order_item (order_id, product_id, parent_item_id, name, qty_ordered, created_at, updated_at) VALUES (?, 0, ?, 'Child line', 1, NOW(), NOW())",
    [ORDER_ID, parentItemId]);
});

after(async () => {
  await query("DELETE FROM sales_flat_order_item WHERE order_id = ?", [ORDER_ID]);
  await query("DELETE FROM sales_flat_order WHERE entity_id = ?", [ORDER_ID]);
  await closeDb();
});

test("the store date is Singapore's, so 20:00 UTC is the next day", () => {
  assert.equal(storeDate("2026-12-27 20:00:00"), "28 Dec 2026");
  assert.equal(storeDate("2026-12-27 10:00:00"), "27 Dec 2026");
});

test("a lookup by order number gives customer, total, date and the visible course names", async () => {
  const [found] = await proformaByOrderNo(NO);
  assert.ok(found);
  assert.equal(found.increment, NO);
  assert.equal(found.customer, "Pro Forma");
  assert.equal(found.grand, "SGD 214.00");
  assert.equal(found.created, "28 Dec 2026");
  assert.deepEqual(found.courses, ["Python Basics"], "child lines are not listed");
});

test("a blank or unknown number gives no orders", async () => {
  assert.deepEqual(await proformaByOrderNo("   "), []);
  assert.deepEqual(await proformaByOrderNo("TSTPF-NOPE"), []);
});
