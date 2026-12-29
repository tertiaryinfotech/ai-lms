// Manage Courses (read only) against the local dev database. The dev copy has no catalogue metadata, so this test
// adds the catalog_product entity type, its attributes and two test products when they are missing, and removes
// exactly what it added. Products use the C990920 / C990921 codes.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { getCourse, levelOptions, listCourses, setCourseStatus, updateCourseOverview } from "../src/routeDb.js";
import { UserError } from "../src/users.js";
import { closeDb, query, runQuery } from "./support/dialect.js";

let addedType = false;
const addedAttrs: number[] = [];
const addedOptions: number[] = [];
const productIds: number[] = [];
let softwareAttr = 0;
let levelAttr = 0;

async function attr(typeId: number, code: string, backend: string): Promise<number> {
  const [res] = await runQuery(
    "INSERT INTO eav_attribute (entity_type_id, attribute_code, backend_type, frontend_input) VALUES (?, ?, ?, 'text')",
    [typeId, code, backend]);
  addedAttrs.push(Number(res.insertId));
  return Number(res.insertId);
}

async function option(attributeId: number, label: string): Promise<number> {
  const [o] = await runQuery("INSERT INTO eav_attribute_option (attribute_id, sort_order) VALUES (?, 0)", [attributeId]);
  const optionId = Number(o.insertId);
  addedOptions.push(optionId);
  await runQuery("INSERT INTO eav_attribute_option_value (option_id, store_id, value) VALUES (?, 0, ?)", [optionId, label]);
  return optionId;
}

async function product(sku: string, name: string, status: number, software: number, level: number, price: number, duration: number) {
  const typeRows = await query<{ entity_type_id: number }>("SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'catalog_product'");
  const typeId = typeRows[0].entity_type_id;
  const [p] = await runQuery(
    "INSERT INTO catalog_product_entity (entity_type_id, attribute_set_id, type_id, sku, has_options, required_options, created_at, updated_at) VALUES (?, 0, 'simple', ?, 0, 0, NOW(), NOW())",
    [typeId, sku]);
  const id = Number(p.insertId);
  productIds.push(id);
  const attrs = await query<{ attribute_id: number; attribute_code: string; backend_type: string }>(
    "SELECT attribute_id, attribute_code, backend_type FROM eav_attribute WHERE entity_type_id = ? AND attribute_code IN ('name','status','price','duration','software','level')", [typeId]);
  const byCode = Object.fromEntries(attrs.map((a) => [a.attribute_code, a.attribute_id]));
  await runQuery("INSERT INTO catalog_product_entity_varchar (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)", [typeId, byCode.name, id, name]);
  await runQuery("INSERT INTO catalog_product_entity_int (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)", [typeId, byCode.status, id, status]);
  await runQuery("INSERT INTO catalog_product_entity_int (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)", [typeId, byCode.software, id, software]);
  await runQuery("INSERT INTO catalog_product_entity_int (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)", [typeId, byCode.level, id, level]);
  await runQuery("INSERT INTO catalog_product_entity_decimal (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)", [typeId, byCode.price, id, price]);
  await runQuery("INSERT INTO catalog_product_entity_decimal (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)", [typeId, byCode.duration, id, duration]);
  return id;
}

before(async () => {
  const types = await query<{ entity_type_id: number }>("SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'catalog_product'");
  let typeId = types[0]?.entity_type_id;
  if (!typeId) {
    const [res] = await runQuery(
      "INSERT INTO eav_entity_type (entity_type_code, entity_model, attribute_model, entity_table, increment_model, entity_attribute_collection) VALUES ('catalog_product', 'catalog/product', 'catalog/resource_eav_attribute', 'catalog/product', '', 'catalog/product_attribute_collection')");
    typeId = Number(res.insertId);
    addedType = true;
  }
  const have = await query<{ attribute_code: string }>("SELECT attribute_code FROM eav_attribute WHERE entity_type_id = ?", [typeId]);
  const codes = new Set(have.map((r) => r.attribute_code));
  for (const [code, backend] of [["name", "varchar"], ["status", "int"], ["price", "decimal"], ["duration", "decimal"], ["software", "int"], ["level", "int"]] as const) {
    if (!codes.has(code)) await attr(typeId, code, backend);
  }
  softwareAttr = (await query<{ attribute_id: number }>("SELECT attribute_id FROM eav_attribute WHERE entity_type_id = ? AND attribute_code = 'software'", [typeId]))[0].attribute_id;
  levelAttr = (await query<{ attribute_id: number }>("SELECT attribute_id FROM eav_attribute WHERE entity_type_id = ? AND attribute_code = 'level'", [typeId]))[0].attribute_id;
  const funded = await option(softwareAttr, "Funded");
  const nonfunded = await option(softwareAttr, "Non-funded");
  const beginner = await option(levelAttr, "Beginner");
  await product("C990920", "Course List Test Enabled", 1, funded, beginner, 500, 14);
  await product("C990921", "Course List Test Disabled", 2, nonfunded, beginner, 0, 0);
});

after(async () => {
  for (const id of productIds) {
    await query("DELETE FROM catalog_product_entity_varchar WHERE entity_id = ?", [id]);
    await query("DELETE FROM catalog_product_entity_int WHERE entity_id = ?", [id]);
    await query("DELETE FROM catalog_product_entity_decimal WHERE entity_id = ?", [id]);
    await query("DELETE FROM catalog_product_entity WHERE entity_id = ?", [id]);
  }
  for (const id of addedOptions) {
    await query("DELETE FROM eav_attribute_option_value WHERE option_id = ?", [id]);
    await query("DELETE FROM eav_attribute_option WHERE option_id = ?", [id]);
  }
  for (const id of addedAttrs) await query("DELETE FROM eav_attribute WHERE attribute_id = ?", [id]);
  if (addedType) await query("DELETE FROM eav_entity_type WHERE entity_type_code = 'catalog_product'");
  await closeDb();
});

test("the list shows course code, title, type, level, duration, price and status", async () => {
  const list = await listCourses({ q: "C990920" });
  assert.equal(list.total, 1);
  assert.deepEqual(list.rows[0], {
    id: list.rows[0].id, sku: "C990920", name: "Course List Test Enabled", status: "Enabled",
    type: "Funded", level: "Beginner", duration: 14, price: 500,
  });
});

test("the status filter separates enabled and disabled courses", async () => {
  const disabled = await listCourses({ q: "C99092", status: "disabled" });
  assert.deepEqual(disabled.rows.map((r) => [r.sku, r.status]), [["C990921", "Disabled"]]);
  const enabled = await listCourses({ q: "C99092", status: "enabled" });
  assert.deepEqual(enabled.rows.map((r) => r.sku), ["C990920"]);
});

test("a search that matches nothing returns an empty page", async () => {
  const list = await listCourses({ q: "no-such-course-zzz" });
  assert.equal(list.total, 0);
  assert.equal(list.pages, 1);
  assert.deepEqual(list.rows, []);
});

test("the status change is refused unless the write switch is on", async () => {
  const saved = process.env.COURSE_WRITES;
  delete process.env.COURSE_WRITES;
  try {
    await assert.rejects(setCourseStatus(productIds[0], false), (err: unknown) => err instanceof UserError && err.status === 503);
  } finally {
    if (saved !== undefined) process.env.COURSE_WRITES = saved;
  }
});

test("a course can be disabled and enabled again, and only once in each state", async () => {
  const saved = process.env.COURSE_WRITES;
  process.env.COURSE_WRITES = "1";
  try {
    const id = productIds[0];
    assert.deepEqual(await setCourseStatus(id, false), { status: "Disabled" });
    const hidden = await listCourses({ q: "C990920" });
    assert.equal(hidden.rows[0].status, "Disabled");
    await assert.rejects(setCourseStatus(id, false), (err: unknown) => err instanceof UserError && err.status === 400);
    assert.deepEqual(await setCourseStatus(id, true), { status: "Enabled" });
    assert.equal((await listCourses({ q: "C990920" })).rows[0].status, "Enabled");
    await assert.rejects(setCourseStatus(999999999, true), (err: unknown) => err instanceof UserError && err.status === 404);
  } finally {
    if (saved === undefined) delete process.env.COURSE_WRITES;
    else process.env.COURSE_WRITES = saved;
  }
});

test("the editor reads a course and saves its overview fields, keeping the course code", async () => {
  const saved = process.env.COURSE_WRITES;
  process.env.COURSE_WRITES = "1";
  try {
    const id = productIds[0];
    const beginner = (await levelOptions()).find((o) => o.label === "Beginner");
    assert.ok(beginner, "the Beginner level option is seeded");
    const before = await getCourse(id);
    assert.equal(before?.sku, "C990920");
    assert.equal(before?.levelId, beginner.id);
    const after = await updateCourseOverview(id, { name: "  Course Editor Test  ", price: 650.5, duration: 20, levelId: null });
    assert.equal(after.name, "Course Editor Test");
    assert.equal(after.price, 650.5);
    assert.equal(after.duration, 20);
    assert.equal(after.sku, "C990920");
    assert.equal(after.levelId, beginner.id, "no level sent: the level is kept");
    assert.equal(after.status, "Enabled");
    assert.equal(await getCourse(999999999), null);
  } finally {
    if (saved === undefined) delete process.env.COURSE_WRITES;
    else process.env.COURSE_WRITES = saved;
  }
});

test("the overview save refuses bad values and an unknown level, and stays off without the switch", async () => {
  const id = productIds[0];
  const base = { name: "Valid", price: 10, duration: 1, levelId: null };
  const saved = process.env.COURSE_WRITES;
  process.env.COURSE_WRITES = "1";
  try {
    await assert.rejects(updateCourseOverview(id, { ...base, name: "   " }), (e: unknown) => e instanceof UserError && e.status === 400);
    await assert.rejects(updateCourseOverview(id, { ...base, price: -1 }), (e: unknown) => e instanceof UserError && e.status === 400);
    await assert.rejects(updateCourseOverview(id, { ...base, duration: 5000 }), (e: unknown) => e instanceof UserError && e.status === 400);
    await assert.rejects(updateCourseOverview(id, { ...base, levelId: 999999 }), (e: unknown) => e instanceof UserError && e.status === 400);
    await assert.rejects(updateCourseOverview(999999999, base), (e: unknown) => e instanceof UserError && e.status === 404);
  } finally {
    if (saved === undefined) delete process.env.COURSE_WRITES;
    else process.env.COURSE_WRITES = saved;
  }
  delete process.env.COURSE_WRITES;
  try {
    await assert.rejects(updateCourseOverview(id, base), (e: unknown) => e instanceof UserError && e.status === 503);
  } finally {
    if (saved !== undefined) process.env.COURSE_WRITES = saved;
  }
});
