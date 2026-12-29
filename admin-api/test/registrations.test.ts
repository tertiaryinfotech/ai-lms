// Registrations (orders) against the local dev database: the list, one order, and the Pending / Processing change.
// Creates orders with the TST-REG- prefix and removes them afterwards. Needs only the dev DB.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { UserError } from "../src/users.js";
import { itemOptions, itemLearners, unserializeOptions } from "../src/registrations.js";
import { changeRegistrationStatus, listRegistrations, registrationDetail } from "../src/routeDb.js";
import { closeDb, query, runQuery } from "./support/dialect.js";

// PHP serialize helpers for the test (strings are measured in bytes, as PHP does).
const ser = (v: string) => `s:${Buffer.byteLength(v, "utf8")}:"${v}";`;
const arr = (entries: [string, string][]) => `a:${entries.length}:{${entries.map(([k, v]) => `${k}${v}`).join("")}}`;
const optionRow = (label: string, value: string) => arr([["s:5:\"label\";", ser(label)], ["s:5:\"value\";", ser(value)]]);

const PRODUCT_OPTIONS = arr([
  ["s:7:\"options\";", arr([["i:0;", optionRow("Course Date", "01 Feb 2027")], ["i:1;", optionRow("Course Time", "09:00 - 17:00")]])],
  ["s:12:\"mmd_learners\";", arr([["i:0;", arr([["s:4:\"name\";", ser("Ann Tan")], ["s:5:\"email\";", ser("ANN@regs.test")]])]])],
]);

let orderId = 0;
let orderId2 = 0;

async function makeOrder(increment: string, status: string, email: string): Promise<number> {
  const [res] = await runQuery(
    `INSERT INTO sales_flat_order (increment_id, state, status, store_id, customer_email, customer_firstname, customer_lastname,
       grand_total, subtotal, total_qty_ordered, created_at, updated_at)
     VALUES (?, 'new', ?, 1, ?, 'Ann', 'Tan', 120, 120, 1, NOW(), NOW())`,
    [increment, status, email]);
  const id = Number(res.insertId);
  const [addr] = await runQuery(
    "INSERT INTO sales_flat_order_address (parent_id, address_type, firstname, lastname, email, telephone) VALUES (?, 'billing', 'Ann', 'Tan', ?, '91234567')",
    [id, email]);
  await runQuery("UPDATE sales_flat_order SET billing_address_id = ? WHERE entity_id = ?", [addr.insertId, id]);
  await runQuery("INSERT INTO sales_flat_order_payment (parent_id, method) VALUES (?, 'banktransfer')", [id]);
  await runQuery(
    `INSERT INTO sales_flat_order_item (order_id, store_id, created_at, updated_at, product_id, product_type, sku, name, qty_ordered, price, row_total, product_options)
     VALUES (?, 1, NOW(), NOW(), 1, 'simple', 'C990910', 'Registration Test Course', 1, 120, 120, ?)`,
    [id, PRODUCT_OPTIONS]);
  return id;
}

before(async () => {
  orderId = await makeOrder("TST-REG-1", "pending", "ann@regs.test");
  orderId2 = await makeOrder("TST-REG-2", "processing", "ben@regs.test");
});

after(async () => {
  const ids = (await query<{ entity_id: number }>("SELECT entity_id FROM sales_flat_order WHERE increment_id LIKE 'TST-REG-%'")).map((r) => r.entity_id);
  if (ids.length) {
    await query(`DELETE FROM sales_flat_order_status_history WHERE parent_id IN (${ids.map(() => "?").join(",")})`, ids);
    await query(`DELETE FROM sales_flat_order_payment WHERE parent_id IN (${ids.map(() => "?").join(",")})`, ids);
    await query(`DELETE FROM sales_flat_order_item WHERE order_id IN (${ids.map(() => "?").join(",")})`, ids);
    await query(`DELETE FROM sales_flat_order_address WHERE parent_id IN (${ids.map(() => "?").join(",")})`, ids);
    await query(`DELETE FROM sales_flat_order WHERE entity_id IN (${ids.map(() => "?").join(",")})`, ids);
  }
  await closeDb();
});

test("the stored PHP options read back as label / value pairs and learner rows", () => {
  const data = unserializeOptions(PRODUCT_OPTIONS);
  assert.ok(data.options);
  assert.deepEqual(itemOptions(PRODUCT_OPTIONS), [
    { label: "Course Date", value: "01 Feb 2027" },
    { label: "Course Time", value: "09:00 - 17:00" },
  ]);
  assert.deepEqual(itemLearners(PRODUCT_OPTIONS), [{ name: "Ann Tan", email: "ann@regs.test" }]);
  assert.deepEqual(unserializeOptions("not serialized"), {});
});

test("the list finds an order by its Reg # and shows the course date from its options", async () => {
  const list = await listRegistrations({ q: "TST-REG-1" });
  assert.equal(list.total, 1);
  const row = list.rows[0];
  assert.equal(row.regNo, "TST-REG-1");
  assert.equal(row.learner, "Ann Tan");
  assert.equal(row.course, "Registration Test Course");
  assert.equal(row.courseDate, "01 Feb 2027");
  assert.equal(row.paymentMethod, "banktransfer");
  assert.equal(row.statusLabel, "Pending");
});

test("the status filter narrows the list", async () => {
  const list = await listRegistrations({ q: "TST-REG-", status: "processing" });
  assert.deepEqual(list.rows.map((r) => r.regNo), ["TST-REG-2"]);
});

test("one order shows its items, learners and billing name", async () => {
  const d = await registrationDetail(orderId);
  assert.ok(d);
  assert.equal(d.items.length, 1);
  assert.equal(d.items[0].sku, "C990910");
  assert.equal(d.items[0].learners[0].email, "ann@regs.test");
  assert.equal(d.billing.telephone, "91234567");
  assert.equal(await registrationDetail(999999999), null);
});

test("Pending moves to Processing and back, with a history line each time", async () => {
  await changeRegistrationStatus(orderId, "processing", "Admin Test");
  let d = await registrationDetail(orderId);
  assert.equal(d!.status, "processing");
  assert.equal(d!.history[0].status, "processing");
  assert.match(d!.history[0].comment, /Status changed to Processing by Admin Test/);
  const [state] = await query<{ state: string }>("SELECT state FROM sales_flat_order WHERE entity_id = ?", [orderId]);
  assert.equal(state.state, "processing");

  await changeRegistrationStatus(orderId, "pending", "Admin Test");
  d = await registrationDetail(orderId);
  assert.equal(d!.status, "pending");
});

test("other statuses, the same status, and a finished order are refused", async () => {
  await assert.rejects(changeRegistrationStatus(orderId, "complete", "x"), (e: unknown) => e instanceof UserError && e.status === 422);
  await assert.rejects(changeRegistrationStatus(orderId, "pending", "x"), (e: unknown) => e instanceof UserError && e.status === 400);
  await query("UPDATE sales_flat_order SET status = 'complete' WHERE entity_id = ?", [orderId2]);
  await assert.rejects(changeRegistrationStatus(orderId2, "pending", "x"), (e: unknown) => e instanceof UserError && e.status === 422);
  await query("UPDATE sales_flat_order SET status = 'processing' WHERE entity_id = ?", [orderId2]);
  await assert.rejects(changeRegistrationStatus(999999999, "processing", "x"), (e: unknown) => e instanceof UserError && e.status === 404);
});
