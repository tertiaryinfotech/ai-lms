// Course description (Edit Course > Description) against the local dev database. Seeds its own catalogue metadata
// and two products (C990922, C990923) when missing, and removes exactly what it added.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { splitDescription } from "../src/courses.js";
import { getDescription, updateDescription } from "../src/routeDb.js";
import { UserError } from "../src/users.js";
import { closeDb, query, runQuery } from "./support/dialect.js";

const MARKER = '<!-- LSN_DATA: [{"title":"Topic one"}] -->';
let addedType = false;
const addedAttrs: number[] = [];
const productIds: number[] = [];
let typeId = 0;

async function product(sku: string, stored: string | null): Promise<number> {
  const [p] = await runQuery(
    "INSERT INTO catalog_product_entity (entity_type_id, attribute_set_id, type_id, sku, has_options, required_options, created_at, updated_at) VALUES (?, 0, 'simple', ?, 0, 0, NOW(), NOW())",
    [typeId, sku]);
  const id = Number(p.insertId);
  productIds.push(id);
  if (stored !== null) {
    const attr = (await query<{ attribute_id: number }>("SELECT attribute_id FROM eav_attribute WHERE entity_type_id = ? AND attribute_code = 'description'", [typeId]))[0];
    await runQuery("INSERT INTO catalog_product_entity_text (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)", [typeId, attr.attribute_id, id, stored]);
  }
  return id;
}

before(async () => {
  const types = await query<{ entity_type_id: number }>("SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'catalog_product'");
  typeId = types[0]?.entity_type_id ?? 0;
  if (!typeId) {
    const [res] = await runQuery(
      "INSERT INTO eav_entity_type (entity_type_code, entity_model, attribute_model, entity_table, increment_model, entity_attribute_collection) VALUES ('catalog_product', 'catalog/product', 'catalog/resource_eav_attribute', 'catalog/product', '', 'catalog/product_attribute_collection')");
    typeId = Number(res.insertId);
    addedType = true;
  }
  const have = await query<{ attribute_code: string }>("SELECT attribute_code FROM eav_attribute WHERE entity_type_id = ?", [typeId]);
  if (!have.some((r) => r.attribute_code === "description")) {
    const [a] = await runQuery("INSERT INTO eav_attribute (entity_type_id, attribute_code, backend_type, frontend_input) VALUES (?, 'description', 'text', 'textarea')", [typeId]);
    addedAttrs.push(Number(a.insertId));
  }
  await product("C990922", `${MARKER}\n<p>Old text</p>`);
  await product("C990923", null);
});

after(async () => {
  for (const id of productIds) {
    await query("DELETE FROM catalog_product_entity_text WHERE entity_id = ?", [id]);
    await query("DELETE FROM catalog_product_entity WHERE entity_id = ?", [id]);
  }
  for (const id of addedAttrs) await query("DELETE FROM eav_attribute WHERE attribute_id = ?", [id]);
  if (addedType) await query("DELETE FROM eav_entity_type WHERE entity_type_code = 'catalog_product'");
  await closeDb();
});

test("the lesson marker is split from the body and kept out of the editable text", () => {
  assert.deepEqual(splitDescription(`${MARKER}\n<p>Hi</p>`), { marker: MARKER, body: "<p>Hi</p>" });
  assert.deepEqual(splitDescription("<p>No lesson</p>"), { marker: null, body: "<p>No lesson</p>" });
});

test("the editor shows the body and saves it, keeping the lesson marker exactly as stored", async () => {
  const saved = process.env.COURSE_WRITES;
  process.env.COURSE_WRITES = "1";
  try {
    const id = (await query<{ entity_id: number }>("SELECT entity_id FROM catalog_product_entity WHERE sku = 'C990922'"))[0].entity_id;
    assert.deepEqual(await getDescription(id), { body: "<p>Old text</p>", hasLesson: true });
    const result = await updateDescription(id, "  <p>New text</p>  ");
    assert.deepEqual(result, { body: "<p>New text</p>", hasLesson: true });
    const [row] = await query<{ value: string }>("SELECT value FROM catalog_product_entity_text WHERE entity_id = ?", [id]);
    assert.equal(row.value, `${MARKER}\n<p>New text</p>`);
    assert.equal(await updateDescription(id, "<p>New text</p>").then((r) => r.hasLesson), true);
  } finally {
    if (saved === undefined) delete process.env.COURSE_WRITES;
    else process.env.COURSE_WRITES = saved;
  }
});

test("a course without a lesson gets a plain description, and the save refuses lesson text and unknown courses", async () => {
  const saved = process.env.COURSE_WRITES;
  process.env.COURSE_WRITES = "1";
  try {
    const id = (await query<{ entity_id: number }>("SELECT entity_id FROM catalog_product_entity WHERE sku = 'C990923'"))[0].entity_id;
    assert.deepEqual(await getDescription(id), { body: "", hasLesson: false });
    assert.deepEqual(await updateDescription(id, "<p>Plain</p>"), { body: "<p>Plain</p>", hasLesson: false });
    await assert.rejects(updateDescription(id, '<!-- LSN_DATA: [] -->'), (e: unknown) => e instanceof UserError && e.status === 400);
    await assert.rejects(updateDescription(999999999, "<p>x</p>"), (e: unknown) => e instanceof UserError && e.status === 404);
  } finally {
    if (saved === undefined) delete process.env.COURSE_WRITES;
    else process.env.COURSE_WRITES = saved;
  }
});

test("the description save stays off without the write switch", async () => {
  const saved = process.env.COURSE_WRITES;
  delete process.env.COURSE_WRITES;
  try {
    const id = (await query<{ entity_id: number }>("SELECT entity_id FROM catalog_product_entity WHERE sku = 'C990923'"))[0].entity_id;
    await assert.rejects(updateDescription(id, "<p>x</p>"), (e: unknown) => e instanceof UserError && e.status === 503);
  } finally {
    if (saved !== undefined) process.env.COURSE_WRITES = saved;
  }
});
