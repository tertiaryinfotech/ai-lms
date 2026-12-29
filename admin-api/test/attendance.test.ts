// E-Attendance (read only) against the local dev database. Seeds three classes (a date span with enrolments and marks,
// an order-dated class with no enrolments, a handover-linked class) and removes exactly what it added.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { attendanceView } from "../src/routeDb.js";
import { closeDb, query, runQuery } from "./support/dialect.js";

const productIds: number[] = [];
const runIds: number[] = [];
const orderIds: number[] = [];
const itemIds: number[] = [];
let typeId = 0;
let addedType = false;

const SPAN_RUN = 990961, ORDER_RUN = 990962, HANDOVER_RUN = 990963;

async function product(sku: string): Promise<number> {
  const [p] = await runQuery(
    "INSERT INTO catalog_product_entity (entity_type_id, attribute_set_id, type_id, sku, has_options, required_options, created_at, updated_at) VALUES (?, 0, 'simple', ?, 0, 0, NOW(), NOW())",
    [typeId, sku]);
  productIds.push(Number(p.insertId));
  return Number(p.insertId);
}

async function run(runId: number, productId: number, classId: string, start: string, end: string): Promise<void> {
  await runQuery(
    "INSERT INTO course_runs (run_id, class_id, product_id, course_sku, course_start_date, course_end_date, course_start_time, course_end_time) VALUES (?, ?, ?, ?, ?, ?, '09:30:00', '18:00:00')",
    [runId, classId, productId, "C990961", start, end]);
  runIds.push(runId);
}

before(async () => {
  const types = await query<{ entity_type_id: number }>("SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'catalog_product'");
  typeId = types[0]?.entity_type_id ?? 0;
  if (!typeId) {
    const [t] = await runQuery("INSERT INTO eav_entity_type (entity_type_code, entity_model, attribute_model, entity_table, increment_model, entity_attribute_collection) VALUES ('catalog_product','catalog/product','catalog/resource_eav_attribute','catalog/product','','catalog/product_attribute_collection')");
    typeId = Number(t.insertId);
    addedType = true;
  }
});

after(async () => {
  for (const id of runIds) {
    await query("DELETE FROM mmd_course_run_attendance WHERE run_id = ?", [id]);
    await query("DELETE FROM course_run_enrolments WHERE run_id = ?", [id]);
    await query("DELETE FROM mmd_tms_run_link WHERE run_id = ?", [id]);
    await query("DELETE FROM course_runs WHERE run_id = ?", [id]);
  }
  for (const id of itemIds) await query("DELETE FROM sales_flat_order_item WHERE item_id = ?", [id]);
  for (const id of orderIds) await query("DELETE FROM sales_flat_order WHERE entity_id = ?", [id]);
  for (const id of productIds) await query("DELETE FROM catalog_product_entity WHERE entity_id = ?", [id]);
  if (addedType) await query("DELETE FROM eav_entity_type WHERE entity_type_code = 'catalog_product'");
  await closeDb();
});

test("a date span gives AM and PM sessions per day; roster merges enrolments, marks and walk-ins", async () => {
  const pid = await product("C990961");
  await run(SPAN_RUN, pid, "C990961", "2026-08-03", "2026-08-05");
  await runQuery("INSERT INTO course_run_enrolments (product_id, run_id, learner_email, learner_name, learner_phone) VALUES (?, ?, 'ann@example.test', 'Ann Tan', '91234567')", [pid, SPAN_RUN]);
  await runQuery("INSERT INTO course_run_enrolments (product_id, run_id, learner_email, learner_name) VALUES (?, ?, 'ben@example.test', 'Ben Lim')", [pid, SPAN_RUN]);
  await runQuery("INSERT INTO mmd_course_run_attendance (run_id, class_id, learner_email, session_key, learner_name, is_present, minutes_attended, reason_of_absence, is_walkin) VALUES (?, 'C990961', 'ann@example.test', 'd1am', 'Ann Tan', 1, 30, '', 0)", [SPAN_RUN]);
  await runQuery("INSERT INTO mmd_course_run_attendance (run_id, class_id, learner_email, session_key, learner_name, is_present, minutes_attended, reason_of_absence, is_walkin) VALUES (?, 'C990961', 'walk@example.test', 'd2pm', 'Walk In', 1, NULL, '', 1)", [SPAN_RUN]);

  const view = await attendanceView(SPAN_RUN);
  assert.ok(view);
  assert.equal(view!.sessionSource, "date span");
  assert.equal(view!.sessions.length, 6, "three days, AM and PM");
  assert.equal(view!.sessions[0].key, "d1am");
  assert.equal(view!.sessions[0].label, "Day 1 · Mon 3 Aug · AM");
  const ann = view!.roster.find((l) => l.email === "ann@example.test")!;
  assert.equal(ann.sessionsPresent, 1);
  assert.equal(ann.marks.d1am.minutes, 30);
  assert.equal(view!.roster.find((l) => l.email === "ben@example.test")!.sessionsPresent, 0);
  const walk = view!.roster.find((l) => l.email === "walk@example.test")!;
  assert.equal(walk.isWalkin, true);
});

test("with no enrolments, the roster comes from the orders and the day list from the Course Date text", async () => {
  const pid = await product("C990962");
  await run(ORDER_RUN, pid, "C990962", "2026-08-18", "2026-08-19");
  const [o] = await runQuery("INSERT INTO sales_flat_order (state, created_at, customer_email, customer_firstname, customer_lastname) VALUES ('processing', NOW(), 'cat@example.test', 'Cat', 'Ong')");
  orderIds.push(Number(o.insertId));
  const options = 'a:1:{s:7:"options";a:1:{i:0;a:2:{s:5:"label";s:11:"Course Date";s:5:"value";s:14:"18/19 Aug 2026";}}}';
  const [i] = await runQuery("INSERT INTO sales_flat_order_item (order_id, product_id, parent_item_id, product_options, qty_ordered, created_at, updated_at) VALUES (?, ?, NULL, ?, 1, NOW(), NOW())", [Number(o.insertId), pid, options]);
  itemIds.push(Number(i.insertId));

  const view = await attendanceView(ORDER_RUN);
  assert.ok(view);
  assert.equal(view!.sessionSource, "order dates");
  assert.deepEqual([...new Set(view!.sessions.map((s) => s.date))], ["2026-08-18", "2026-08-19"]);
  assert.deepEqual(view!.roster.map((l) => l.email), ["cat@example.test"]);
});

test("a handover-linked class takes its sessions from the link", async () => {
  const pid = await product("C990963");
  await run(HANDOVER_RUN, pid, "C990963", "2026-09-01", "2026-09-01");
  const sessions = JSON.stringify([
    { key: "s1", date: "2026-09-01", start_time: "09:00", end_time: "12:00" },
    { key: "s2", date: "2026-09-01", start_time: "13:00", end_time: "18:00" },
  ]);
  await runQuery(
    "INSERT INTO mmd_tms_run_link (provider_id, source_run_key, run_id, course_code, revision, snapshot_hash, active, sessions_json, synced_at) VALUES (1, ?, ?, 'C990963', 1, 'h', 1, ?, NOW())",
    [`handover-${HANDOVER_RUN}`, HANDOVER_RUN, sessions]);
  const view = await attendanceView(HANDOVER_RUN);
  assert.ok(view);
  assert.equal(view!.sessionSource, "handover");
  assert.deepEqual(view!.sessions.map((s) => [s.key, s.ampm]), [["s1", "AM"], ["s2", "PM"]]);
  assert.equal(view!.sessions[0].label, "Tue 1 Sep 09:00-12:00");
});

test("an unknown run gives null", async () => {
  assert.equal(await attendanceView(999999999), null);
});
