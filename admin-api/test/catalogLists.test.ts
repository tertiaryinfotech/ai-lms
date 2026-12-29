// Developer → Funding Tags, Attributes, Manage Categories (read only) against the local dev database. Seeds its own tags,
// one visible and one hidden product attribute, and a small category tree (plus the product and category entity types if
// the database has none), then removes exactly those rows. Every seeded name starts with "TST Cat 990985".
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { listAttributes, listCategoryTree, listFundingTags } from "../src/routeDb.js";
import { closeDb, query, runQuery } from "./support/dialect.js";

const P = "TST Cat 990985";
const tagIds: number[] = [];
const attrIds: number[] = [];
const catIds: number[] = [];
let productTypeId = 0;
let categoryTypeId = 0;
let addedProductType = false;
let addedCategoryType = false;
let nameAttrId = 0;
let activeAttrId = 0;
let addedNameAttr = false;
let addedActiveAttr = false;

async function entityType(code: string): Promise<[number, boolean]> {
  const [row] = await query<{ entity_type_id: number }>("SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = ?", [code]);
  if (row) return [Number(row.entity_type_id), false];
  const [r] = await runQuery(
    `INSERT INTO eav_entity_type (entity_type_code, entity_model, entity_table, is_data_sharing, default_attribute_set_id,
       increment_per_store, increment_pad_length, increment_pad_char) VALUES (?, '', '', 1, 0, 0, 0, '')`, [code]);
  return [Number(r.insertId), true];
}

async function attribute(typeId: number, code: string, label: string, input: string): Promise<[number, boolean]> {
  const [row] = await query<{ attribute_id: number }>(
    "SELECT attribute_id FROM eav_attribute WHERE entity_type_id = ? AND attribute_code = ?", [typeId, code]);
  if (row) return [Number(row.attribute_id), false];
  const [r] = await runQuery(
    `INSERT INTO eav_attribute (entity_type_id, attribute_code, frontend_label, frontend_input, backend_type, is_required, is_user_defined, is_unique)
     VALUES (?, ?, ?, ?, 'varchar', 0, 0, 0)`, [typeId, code, label, input]);
  return [Number(r.insertId), true];
}

before(async () => {
  [productTypeId, addedProductType] = await entityType("catalog_product");
  [categoryTypeId, addedCategoryType] = await entityType("catalog_category");
  [nameAttrId, addedNameAttr] = await attribute(categoryTypeId, "name", "Name", "text");
  [activeAttrId, addedActiveAttr] = await attribute(categoryTypeId, "is_active", "Enabled", "boolean");

  // Funding tags: an approved tag used by two products (one store each), and a pending tag with no uses.
  const [t1] = await runQuery("INSERT INTO tag (name, status) VALUES (?, 1)", [`${P} WSQ`]);
  const [t2] = await runQuery("INSERT INTO tag (name, status) VALUES (?, 0)", [`${P} Pending`]);
  tagIds.push(Number(t1.insertId), Number(t2.insertId));
  for (const pid of [990985001, 990985002]) {
    await runQuery("INSERT INTO tag_relation (tag_id, product_id, store_id, active) VALUES (?, ?, 1, 1)", [tagIds[0], pid]);
  }

  // Attributes: one visible (listed), one hidden (must not be listed).
  const [visible] = await runQuery(
    `INSERT INTO eav_attribute (entity_type_id, attribute_code, frontend_label, frontend_input, backend_type, is_required, is_user_defined, is_unique)
     VALUES (?, 'tst_cat_990985_vis', ?, 'select', 'int', 0, 1, 0)`, [productTypeId, `${P} Visible Attr`]);
  const [hidden] = await runQuery(
    `INSERT INTO eav_attribute (entity_type_id, attribute_code, frontend_label, frontend_input, backend_type, is_required, is_user_defined, is_unique)
     VALUES (?, 'tst_cat_990985_hid', ?, 'text', 'varchar', 0, 1, 0)`, [productTypeId, `${P} Hidden Attr`]);
  attrIds.push(Number(visible.insertId), Number(hidden.insertId));
  await runQuery(
    "INSERT INTO catalog_eav_attribute (attribute_id, is_global, is_visible, is_visible_on_front, is_searchable, is_filterable, is_comparable) VALUES (?, 1, 1, 1, 0, 1, 0)",
    [attrIds[0]]);
  await runQuery(
    "INSERT INTO catalog_eav_attribute (attribute_id, is_global, is_visible, is_visible_on_front, is_searchable, is_filterable, is_comparable) VALUES (?, 0, 0, 0, 0, 0, 0)",
    [attrIds[1]]);

  // Categories: root (level 0), Top A (level 1, two products, enabled, one child), A's child (level 2), Top B (level 1, disabled).
  const insertCat = async (parent: number, level: number, position: number, children: number, path: string) => {
    const [r] = await runQuery(
      `INSERT INTO catalog_category_entity (entity_type_id, attribute_set_id, parent_id, path, position, level, children_count)
       VALUES (?, 0, ?, ?, ?, ?, ?)`, [categoryTypeId, parent, path, position, level, children]);
    const id = Number(r.insertId);
    catIds.push(id);
    return id;
  };
  const root = await insertCat(0, 0, 0, 2, "1");
  const topA = await insertCat(root, 1, 1, 1, `1/${root}`);
  const childA = await insertCat(topA, 2, 1, 0, `1/${root}/${topA}`);
  const topB = await insertCat(root, 1, 2, 0, `1/${root}`);
  const setVar = (entity: number, attr: number, value: string) => runQuery(
    "INSERT INTO catalog_category_entity_varchar (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)",
    [categoryTypeId, attr, entity, value]);
  const setInt = (entity: number, attr: number, value: number) => runQuery(
    "INSERT INTO catalog_category_entity_int (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)",
    [categoryTypeId, attr, entity, value]);
  await setVar(topA, nameAttrId, `${P} Top A`);
  await setVar(childA, nameAttrId, `${P} Child A`);
  await setVar(topB, nameAttrId, `${P} Top B`);
  await setInt(topA, activeAttrId, 1);
  await setInt(childA, activeAttrId, 1);
  await setInt(topB, activeAttrId, 0);
  await runQuery("INSERT INTO catalog_category_product (category_id, product_id, position) VALUES (?, 990985001, 1), (?, 990985002, 2)", [topA, topA]);
});

after(async () => {
  for (const id of catIds) {
    await query("DELETE FROM catalog_category_product WHERE category_id = ?", [id]);
    await query("DELETE FROM catalog_category_entity_varchar WHERE entity_id = ? AND entity_type_id = ?", [id, categoryTypeId]);
    await query("DELETE FROM catalog_category_entity_int WHERE entity_id = ? AND entity_type_id = ?", [id, categoryTypeId]);
    await query("DELETE FROM catalog_category_entity WHERE entity_id = ?", [id]);
  }
  for (const id of attrIds) {
    await query("DELETE FROM catalog_eav_attribute WHERE attribute_id = ?", [id]);
    await query("DELETE FROM eav_attribute WHERE attribute_id = ?", [id]);
  }
  for (const id of tagIds) {
    await query("DELETE FROM tag_relation WHERE tag_id = ?", [id]);
    await query("DELETE FROM tag WHERE tag_id = ?", [id]);
  }
  if (addedNameAttr) await query("DELETE FROM eav_attribute WHERE attribute_id = ?", [nameAttrId]);
  if (addedActiveAttr) await query("DELETE FROM eav_attribute WHERE attribute_id = ?", [activeAttrId]);
  if (addedCategoryType) await query("DELETE FROM eav_entity_type WHERE entity_type_id = ?", [categoryTypeId]);
  if (addedProductType) await query("DELETE FROM eav_entity_type WHERE entity_type_id = ?", [productTypeId]);
  await closeDb();
});

test("funding tags show the status and the uses of each tag, and a search narrows them", async () => {
  const r = await listFundingTags({ q: P });
  const wsq = r.rows.find((x) => x.name === `${P} WSQ`);
  const pending = r.rows.find((x) => x.name === `${P} Pending`);
  assert.ok(wsq && pending, "both seeded tags are found by the search");
  assert.equal(wsq!.status, "Approved");
  assert.equal(wsq!.uses, 2, "two tag relations");
  assert.equal(wsq!.products, 2, "two distinct products");
  assert.equal(pending!.status, "Pending");
  assert.equal(pending!.uses, 0);
  assert.equal(r.rows.every((x) => x.name.includes(P)), true, "search keeps only the matching tags");
});

test("attributes list only the visible product attributes, with their scope and flags", async () => {
  const r = await listAttributes({ q: P });
  const visible = r.rows.find((x) => x.label === `${P} Visible Attr`);
  assert.ok(visible, "the visible attribute is listed");
  assert.equal(visible!.scope, "Global");
  assert.equal(visible!.input, "select");
  assert.equal(visible!.backendType, "int");
  assert.equal(visible!.visibleOnFront, true);
  assert.equal(visible!.filterable, true);
  assert.equal(visible!.searchable, false);
  assert.equal(r.rows.some((x) => x.label === `${P} Hidden Attr`), false, "the hidden attribute is not listed");
});

test("the category tree lists parents before children, indents them, and gives their enabled flag and product count", async () => {
  const tree = (await listCategoryTree()).filter((c) => c.name.startsWith(P));
  assert.deepEqual(tree.map((c) => [c.name, c.depth]), [[`${P} Top A`, 0], [`${P} Child A`, 1], [`${P} Top B`, 0]]);
  const topA = tree[0];
  assert.equal(topA.active, true);
  assert.equal(topA.products, 2);
  assert.equal(topA.children, 1);
  assert.equal(tree[2].active, false, "the disabled category is marked so");
});
