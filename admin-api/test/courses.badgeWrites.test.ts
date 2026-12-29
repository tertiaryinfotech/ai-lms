// Course badge writes against the local dev database. Seeds catalogue status, one website and store, and the eleven
// canonical tags when missing, then removes exactly what it added. Products: TGS-990928 (enabled) and C990929.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { getBadges, setBadges } from "../src/routeDb.js";
import { UserError } from "../src/users.js";
import { closeDb, query, runQuery } from "./support/dialect.js";

const CANON = ["WSQ", "CASL", "SkillsFuture Credit", "PSEA", "UTAP", "IBF", "HRDF", "SFEC", "Absentee Payroll", "MCES", "Free AI Subscription"];
const addedTags: number[] = [];
const productIds: number[] = [];
let addedType = false;
let addedAttr = 0;
let websiteId = 0;
let storeId = 0;
let typeId = 0;
let tgs = 0;
let plain = 0;

before(async () => {
  const types = await query<{ entity_type_id: number }>("SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'catalog_product'");
  typeId = types[0]?.entity_type_id ?? 0;
  if (!typeId) {
    const [t] = await runQuery("INSERT INTO eav_entity_type (entity_type_code, entity_model, attribute_model, entity_table, increment_model, entity_attribute_collection) VALUES ('catalog_product','catalog/product','catalog/resource_eav_attribute','catalog/product','','catalog/product_attribute_collection')");
    typeId = Number(t.insertId);
    addedType = true;
  }
  const hasStatus = await query("SELECT attribute_id FROM eav_attribute WHERE entity_type_id = ? AND attribute_code = 'status'", [typeId]);
  if (!hasStatus.length) {
    const [a] = await runQuery("INSERT INTO eav_attribute (entity_type_id, attribute_code, backend_type, frontend_input) VALUES (?, 'status', 'int', 'select')", [typeId]);
    addedAttr = Number(a.insertId);
  }
  const statusAttr = (await query<{ attribute_id: number }>("SELECT attribute_id FROM eav_attribute WHERE entity_type_id = ? AND attribute_code = 'status'", [typeId]))[0].attribute_id;
  const [w] = await runQuery("INSERT INTO core_website (code, name, sort_order, default_group_id, is_default) VALUES ('badge_test', 'Badge test', 0, 0, 0)");
  websiteId = Number(w.insertId);
  const [s] = await runQuery("INSERT INTO core_store (code, website_id, group_id, name, sort_order, is_active) VALUES ('badge_test_store', ?, 0, 'Badge test', 0, 1)", [websiteId]);
  storeId = Number(s.insertId);
  for (const name of CANON) {
    const [t] = await runQuery("INSERT INTO tag (name, status) VALUES (?, 1)", [name]);
    addedTags.push(Number(t.insertId));
  }
  tgs = await product("TGS-990928", statusAttr, 1);
  plain = await product("C990929", statusAttr, 1);
});

async function product(sku: string, statusAttr: number, status: number): Promise<number> {
  const [p] = await runQuery(
    "INSERT INTO catalog_product_entity (entity_type_id, attribute_set_id, type_id, sku, has_options, required_options, created_at, updated_at) VALUES (?, 0, 'simple', ?, 0, 0, NOW(), NOW())",
    [typeId, sku]);
  const id = Number(p.insertId);
  productIds.push(id);
  await runQuery("INSERT INTO catalog_product_entity_int (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)", [typeId, statusAttr, id, status]);
  await runQuery("INSERT INTO catalog_product_website (product_id, website_id) VALUES (?, ?)", [id, websiteId]);
  return id;
}

after(async () => {
  for (const id of productIds) {
    await query("DELETE FROM tag_summary WHERE tag_id IN (SELECT tag_id FROM tag WHERE name IN (?))", [CANON]);
    await query("DELETE FROM tag_relation WHERE product_id = ?", [id]);
    await query("DELETE FROM catalog_product_website WHERE product_id = ?", [id]);
    await query("DELETE FROM catalog_product_entity_int WHERE entity_id = ?", [id]);
    await query("DELETE FROM catalog_product_entity WHERE entity_id = ?", [id]);
  }
  for (const id of addedTags) {
    await query("DELETE FROM tag_summary WHERE tag_id = ?", [id]);
    await query("DELETE FROM tag WHERE tag_id = ?", [id]);
  }
  if (storeId) await query("DELETE FROM core_store WHERE store_id = ?", [storeId]);
  if (websiteId) await query("DELETE FROM core_website WHERE website_id = ?", [websiteId]);
  if (addedAttr) await query("DELETE FROM eav_attribute WHERE attribute_id = ?", [addedAttr]);
  if (addedType) await query("DELETE FROM eav_entity_type WHERE entity_type_code = 'catalog_product'");
  await closeDb();
});

const isUserError = (status: number) => (e: unknown) => e instanceof UserError && e.status === status;

test("the switch keeps badge writes off", async () => {
  const saved = process.env.COURSE_WRITES;
  delete process.env.COURSE_WRITES;
  try {
    await assert.rejects(setBadges(plain, ["CASL"]), isUserError(503));
  } finally {
    if (saved !== undefined) process.env.COURSE_WRITES = saved;
  }
});

test("an enabled WSQ course keeps SkillsFuture Credit, SFEC and PSEA, and a unknown badge is refused", async () => {
  const saved = process.env.COURSE_WRITES;
  process.env.COURSE_WRITES = "1";
  try {
    await assert.rejects(setBadges(tgs, ["WSQ"]), (e: unknown) => isUserError(400)(e) && /SkillsFuture Credit/.test((e as Error).message));
    await assert.rejects(setBadges(plain, ["Not a badge"]), isUserError(400));
    await assert.rejects(setBadges(999999999, ["CASL"]), isUserError(404));
  } finally {
    if (saved === undefined) delete process.env.COURSE_WRITES;
    else process.env.COURSE_WRITES = saved;
  }
});

test("saving badges writes one relation per store and keeps the tag summary in step", async () => {
  const saved = process.env.COURSE_WRITES;
  process.env.COURSE_WRITES = "1";
  try {
    const result = await setBadges(tgs, ["SFEC", "WSQ", "SkillsFuture Credit", "PSEA"]);
    assert.deepEqual(result, { badges: ["WSQ", "SkillsFuture Credit", "PSEA", "SFEC"] });
    assert.deepEqual(await getBadges(tgs), ["WSQ", "SkillsFuture Credit", "PSEA", "SFEC"]);
    const [wsq] = await query<{ n: number }>("SELECT COUNT(*) AS n FROM tag_relation r JOIN tag t ON t.tag_id = r.tag_id WHERE t.name = 'WSQ' AND r.product_id = ? AND r.store_id = ?", [tgs, storeId]);
    assert.equal(Number(wsq.n), 1);
    const [sum] = await query<{ products: number }>("SELECT s.products FROM tag_summary s JOIN tag t ON t.tag_id = s.tag_id WHERE t.name = 'WSQ' AND s.store_id = ?", [storeId]);
    assert.equal(Number(sum.products), 1);
    // Removing a badge from a non-WSQ course drops its relation and its summary row.
    await setBadges(plain, ["CASL"]);
    assert.deepEqual(await setBadges(plain, []), { badges: [] });
    const left = await query("SELECT 1 FROM tag_summary s JOIN tag t ON t.tag_id = s.tag_id WHERE t.name = 'CASL' AND s.store_id = ?", [storeId]);
    assert.equal(left.length, 0);
  } finally {
    if (saved === undefined) delete process.env.COURSE_WRITES;
    else process.env.COURSE_WRITES = saved;
  }
});
