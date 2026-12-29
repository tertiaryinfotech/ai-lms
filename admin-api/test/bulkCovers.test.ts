// Bulk AI Covers → candidate list (read only) against the local dev database. Seeds three WSQ products (enabled with a
// cover, enabled without one, disabled) and one enabled non-WSQ product, creating the catalogue product entity type and
// the name / status / course_image_url attributes only if the database lacks them, then removes exactly what it created.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { listCoverCandidates } from "../src/routeDb.js";
import { closeDb, query, runQuery } from "./support/dialect.js";

const TAG = "TST990989";
const productIds: number[] = [];
const attrIdsAdded: number[] = [];
let productTypeId = 0;
let addedProductType = false;
const attr: Record<string, number> = {};

async function ensureAttr(code: string, label: string, backend: string): Promise<void> {
  const [row] = await query<{ attribute_id: number }>(
    "SELECT attribute_id FROM eav_attribute WHERE entity_type_id = ? AND attribute_code = ?", [productTypeId, code]);
  if (row) { attr[code] = Number(row.attribute_id); return; }
  const [r] = await runQuery(
    `INSERT INTO eav_attribute (entity_type_id, attribute_code, frontend_label, backend_type, is_required, is_user_defined, is_unique)
     VALUES (?, ?, ?, ?, 0, 0, 0)`, [productTypeId, code, label, backend]);
  attr[code] = Number(r.insertId);
  attrIdsAdded.push(attr[code]);
}

before(async () => {
  const [t] = await query<{ entity_type_id: number }>("SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'catalog_product'");
  if (t) productTypeId = Number(t.entity_type_id);
  else {
    const [r] = await runQuery(
      `INSERT INTO eav_entity_type (entity_type_code, entity_model, entity_table, is_data_sharing, default_attribute_set_id,
         increment_per_store, increment_pad_length, increment_pad_char) VALUES ('catalog_product', '', '', 1, 0, 0, 0, '')`);
    productTypeId = Number(r.insertId);
    addedProductType = true;
  }
  await ensureAttr("name", "Name", "varchar");
  await ensureAttr("status", "Status", "int");
  await ensureAttr("course_image_url", "Course image URL", "varchar");

  const product = async (sku: string, name: string, status: number, cover: string | null) => {
    const [r] = await runQuery(
      `INSERT INTO catalog_product_entity (entity_type_id, attribute_set_id, type_id, sku, has_options, required_options, created_at, updated_at)
       VALUES (?, 0, 'simple', ?, 0, 0, NOW(), NOW())`, [productTypeId, sku]);
    const id = Number(r.insertId);
    productIds.push(id);
    await runQuery("INSERT INTO catalog_product_entity_varchar (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)",
      [productTypeId, attr.name, id, name]);
    await runQuery("INSERT INTO catalog_product_entity_int (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)",
      [productTypeId, attr.status, id, status]);
    if (cover !== null) {
      await runQuery("INSERT INTO catalog_product_entity_varchar (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)",
        [productTypeId, attr.course_image_url, id, cover]);
    }
  };
  await product(`TGS-${TAG}A`, "TST Cover Course With Cover", 1, "https://example.test/cover-a.png");
  await product(`TGS-${TAG}B`, "TST Cover Course Without Cover", 1, null);
  await product(`TGS-${TAG}C`, "TST Cover Course Disabled", 2, null);
  await product(`C${TAG}`, "TST Cover Non-WSQ", 1, null);
});

after(async () => {
  for (const id of productIds) {
    await query("DELETE FROM catalog_product_entity_varchar WHERE entity_id = ?", [id]);
    await query("DELETE FROM catalog_product_entity_int WHERE entity_id = ?", [id]);
    await query("DELETE FROM catalog_product_entity WHERE entity_id = ?", [id]);
  }
  for (const id of attrIdsAdded) await query("DELETE FROM eav_attribute WHERE attribute_id = ?", [id]);
  if (addedProductType) await query("DELETE FROM eav_entity_type WHERE entity_type_id = ?", [productTypeId]);
  await closeDb();
});

test("the default list is the enabled WSQ courses, with a cover flag for each", async () => {
  const r = await listCoverCandidates({ q: TAG });
  const skus = r.rows.map((x) => x.sku).sort();
  assert.deepEqual(skus, [`TGS-${TAG}A`, `TGS-${TAG}B`], "disabled and non-WSQ products are not offered");
  const withCover = r.rows.find((x) => x.sku === `TGS-${TAG}A`)!;
  const without = r.rows.find((x) => x.sku === `TGS-${TAG}B`)!;
  assert.equal(withCover.hasCover, true);
  assert.equal(withCover.coverUrl, "https://example.test/cover-a.png");
  assert.equal(without.hasCover, false);
  assert.equal(without.name, "TST Cover Course Without Cover");
});

test("missing-only keeps the courses with no cover, and a search matches SKU or name", async () => {
  const missing = await listCoverCandidates({ q: TAG, missingOnly: true });
  assert.deepEqual(missing.rows.map((x) => x.sku), [`TGS-${TAG}B`]);
  const byName = await listCoverCandidates({ q: "Without Cover" });
  assert.ok(byName.rows.some((x) => x.sku === `TGS-${TAG}B`));
});

test("turning off the WSQ-only shortcut includes the non-WSQ product as well", async () => {
  const r = await listCoverCandidates({ q: TAG, wsqOnly: false });
  assert.ok(r.rows.some((x) => x.sku === `C${TAG}`), "the enabled non-WSQ product appears");
  assert.equal(r.rows.some((x) => x.sku === `TGS-${TAG}C`), false, "the disabled product still does not");
});
