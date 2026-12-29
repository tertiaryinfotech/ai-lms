// Manage Class Schedule (read only) against the local dev database. Seeds the catalogue metadata it needs when missing,
// three schedule templates, one with no A–E code, and four products, then removes exactly what it added.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { countUpcomingRuns, isKnownCode } from "../src/schedules.js";
import { distributionReport, listSchedules } from "../src/routeDb.js";
import { closeDb, query, runQuery } from "./support/dialect.js";

let typeId = 0;
let addedType = false;
const addedAttrs: number[] = [];
const productIds: number[] = [];
const groupIds: number[] = [];
let statusAttr = 0;
let nameAttr = 0;

// Date in the site timezone, formatted as the Course Date values are (m/d/y), ten days ahead.
function courseDate(daysAhead: number): string {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date(Date.now() + daysAhead * 86400000)).split("-");
  return `${m}/${d}/${y.slice(2)}`;
}

async function attr(code: string): Promise<number> {
  const found = await query<{ attribute_id: number }>("SELECT attribute_id FROM eav_attribute WHERE entity_type_id = ? AND attribute_code = ?", [typeId, code]);
  if (found.length) return found[0].attribute_id;
  const [a] = await runQuery("INSERT INTO eav_attribute (entity_type_id, attribute_code, backend_type, frontend_input) VALUES (?, ?, 'int', 'text')", [typeId, code]);
  addedAttrs.push(Number(a.insertId));
  return Number(a.insertId);
}

async function product(sku: string, name: string, status: number): Promise<number> {
  const [p] = await runQuery(
    "INSERT INTO catalog_product_entity (entity_type_id, attribute_set_id, type_id, sku, has_options, required_options, created_at, updated_at) VALUES (?, 0, 'simple', ?, 0, 0, NOW(), NOW())",
    [typeId, sku]);
  const id = Number(p.insertId);
  productIds.push(id);
  await runQuery("INSERT INTO catalog_product_entity_varchar (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)", [typeId, nameAttr, id, name]);
  await runQuery("INSERT INTO catalog_product_entity_int (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)", [typeId, statusAttr, id, status]);
  return id;
}

async function template(title: string, hash: string | null): Promise<number> {
  const [g] = await runQuery("INSERT INTO custom_options_group (title, is_active, hash_options) VALUES (?, 1, ?)", [title, hash]);
  const id = Number(g.insertId);
  groupIds.push(id);
  return id;
}

async function link(group: number, product: number): Promise<void> {
  await runQuery("INSERT INTO custom_options_relation (group_id, product_id, option_id) VALUES (?, ?, 0)", [group, product]);
}

let wsqA01 = 0, wsqA02 = 0, nonwsqA03 = 0, p1 = 0, p2 = 0, p3 = 0;

before(async () => {
  const types = await query<{ entity_type_id: number }>("SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'catalog_product'");
  typeId = types[0]?.entity_type_id ?? 0;
  if (!typeId) {
    const [t] = await runQuery("INSERT INTO eav_entity_type (entity_type_code, entity_model, attribute_model, entity_table, increment_model, entity_attribute_collection) VALUES ('catalog_product','catalog/product','catalog/resource_eav_attribute','catalog/product','','catalog/product_attribute_collection')");
    typeId = Number(t.insertId);
    addedType = true;
  }
  statusAttr = await attr("status");
  nameAttr = await attr("name");
  const upcoming = `a:1:{i:0;a:2:{s:5:"title";s:11:"Course Date";s:6:"values";a:1:{i:0;a:2:{s:10:"reg_course";s:8:"${courseDate(10)}";s:9:"is_delete";i:0;}}}}`;
  wsqA01 = await template("(SG) WSQ-A01 Schedule test", upcoming);
  wsqA02 = await template("(SG) WSQ-A02 Schedule test", "a:0:{}");
  nonwsqA03 = await template("(SG) A03 Schedule test", "a:0:{}");
  await template("Schedule test without a code", "a:0:{}");
  p1 = await product("C990950", "Schedule test one", 1);
  p2 = await product("C990951", "Schedule test two", 1);
  p3 = await product("C990952", "Schedule test three", 2);
  await link(wsqA01, p1);
  await link(wsqA01, p2);
  await link(wsqA02, p3);
});

after(async () => {
  for (const id of productIds) {
    await query("DELETE FROM catalog_product_entity_int WHERE entity_id = ?", [id]);
    await query("DELETE FROM catalog_product_entity_varchar WHERE entity_id = ?", [id]);
    await query("DELETE FROM catalog_product_entity WHERE entity_id = ?", [id]);
  }
  for (const id of groupIds) {
    await query("DELETE FROM custom_options_relation WHERE group_id = ?", [id]);
    await query("DELETE FROM custom_options_group WHERE group_id = ?", [id]);
  }
  for (const id of addedAttrs) await query("DELETE FROM eav_attribute WHERE attribute_id = ?", [id]);
  if (addedType) await query("DELETE FROM eav_entity_type WHERE entity_type_code = 'catalog_product'");
  await closeDb();
});

test("the code of a template is read from its title and known only for the generator's slots", () => {
  assert.equal(isKnownCode("A01"), true);
  assert.equal(isKnownCode("a20"), true);
  assert.equal(isKnownCode("A21"), false, "A21 is a special slot, not a week slot");
  assert.equal(isKnownCode("B03"), true);
  assert.equal(isKnownCode("B04"), false);
});

test("upcoming Course Dates are counted from the serialized options inside the run window", () => {
  const within = `a:1:{i:0;a:2:{s:5:"title";s:11:"Course Date";s:6:"values";a:2:{i:0;a:2:{s:10:"reg_course";s:8:"${courseDate(10)}";s:9:"is_delete";i:0;}i:1;a:2:{s:10:"reg_course";s:8:"${courseDate(200)}";s:9:"is_delete";i:0;}}}}`;
  assert.equal(countUpcomingRuns(within), 1, "the date 200 days out is past the 90-day window");
  assert.equal(countUpcomingRuns("not serialized"), 0);
  assert.equal(countUpcomingRuns(null), 0);
});

test("All Schedules lists every template with its type, series and product counts; a type filter narrows it", async () => {
  const all = (await listSchedules()).filter((r) => groupIds.includes(r.id));
  assert.equal(all.length, 3, "the template without a code is not listed");
  const a01 = all.find((r) => r.id === wsqA01)!;
  assert.equal(a01.scheduleType, "wsq");
  assert.equal(a01.durationCode, "A");
  assert.equal(a01.activeProducts, 2);
  assert.equal(a01.disabledProducts, 0);
  const a02 = all.find((r) => r.id === wsqA02)!;
  assert.equal(a02.activeProducts, 0);
  assert.equal(a02.disabledProducts, 1);
  const onlyWsq = (await listSchedules("wsq")).filter((r) => groupIds.includes(r.id));
  assert.deepEqual(onlyWsq.map((r) => r.id).sort(), [wsqA01, wsqA02].sort());
  assert.equal(all.find((r) => r.id === nonwsqA03)!.scheduleTypeLabel, "Non-WSQ", "no WSQ in the title, so non-WSQ");
});

test("distribution: series roll-up, the course list per template and the suggested move", async () => {
  const report = await distributionReport();
  const seriesA = report.series.find((s) => s.letter === "A")!;
  assert.equal(seriesA.schedules, 3, "WSQ-A01, WSQ-A02 and the Non-WSQ template are active");
  assert.equal(seriesA.courses, 2);
  const t01 = report.templates.find((t) => t.id === wsqA01)!;
  assert.equal(t01.runs, 1);
  assert.deepEqual(t01.courses.map((c) => c.sku).sort(), ["C990950", "C990951"]);
  // Two courses on WSQ-A01 and none on WSQ-A02: one course moves across.
  const move = report.moves.find((m) => m.letter === "A");
  assert.ok(move, "a move is suggested");
  assert.equal(move!.from, "WSQ-A01");
  assert.equal(move!.to, "WSQ-A02");
  // The recommendations read the templates before any move: WSQ-A02 is still empty and free.
  assert.ok(report.recommendations.some((r) => r.kind === "Capacity" && r.text.startsWith("(SG) WSQ-A02")));
  assert.ok(report.recommendations.some((r) => r.kind === "Demand" && r.text.startsWith("2 active course(s)")));
});
