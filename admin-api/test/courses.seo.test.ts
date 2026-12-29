// Course SEO (Edit Course > SEO). The formatter tests are pure. The save test runs against the local dev database:
// it seeds catalogue metadata, one product (C990931) and a store brand in core_config_data, then removes them.
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { formatMetaTitle } from "../src/courses.js";
import { getSeo, updateSeo } from "../src/routeDb.js";
import { UserError } from "../src/users.js";
import { closeDb, insertRow, query } from "./support/dialect.js";

const SG = "Tertiary Courses Singapore";
test("the stored title gets the SG funding prefix for WSQ, IBF and CASL, and a non-WSQ title stays bare", () => {
  assert.equal(formatMetaTitle("TGS-1", "Python Basics", SG, ["WSQ"]), "Funded up to 70% WSQ Python Basics | Tertiary Courses Singapore");
  assert.equal(formatMetaTitle("TGS-1", "Python", SG, ["IBF", "WSQ"]), "Funded up to 70% IBF Python | Tertiary Courses Singapore");
  assert.equal(formatMetaTitle("TGS-2", "Python", SG, ["CASL"]), "Funded up to 70% CASL Python | Tertiary Courses Singapore");
  assert.equal(formatMetaTitle("C990931", "SQL Basics", SG, []), "SQL Basics");
});

test("a baked scheme word or brand is stripped, and formatting twice changes nothing", () => {
  const once = formatMetaTitle("TGS-1", "WSQ - Python | Tertiary Courses Singapore", SG, ["WSQ"]);
  assert.equal(once, "Funded up to 70% WSQ Python | Tertiary Courses Singapore");
  assert.equal(formatMetaTitle("TGS-1", once, SG, ["WSQ"]), once);
});

test("Malaysia and Ghana titles use their own prefix and brand", () => {
  assert.equal(formatMetaTitle("C9", "SQL", "Tertiary Courses Malaysia", []), "HRD Corp Funded SQL | Tertiary Courses Malaysia");
  assert.equal(formatMetaTitle("C9", "SQL", "Tertiary Courses Ghana", []), "SQL | Tertiary Courses Ghana");
});

let addedType = false;
const addedAttrs: number[] = [];
let productId = 0;
let typeId = 0;

before(async () => {
  const types = await query<{ entity_type_id: number }>("SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'catalog_product'");
  typeId = types[0]?.entity_type_id ?? 0;
  if (!typeId) {
    typeId = await insertRow(
      "INSERT INTO eav_entity_type (entity_type_code, entity_model, attribute_model, entity_table, increment_model, entity_attribute_collection) VALUES ('catalog_product','catalog/product','catalog/resource_eav_attribute','catalog/product','','catalog/product_attribute_collection')",
      [], "entity_type_id");
    addedType = true;
  }
  const have = (await query<{ attribute_code: string }>("SELECT attribute_code FROM eav_attribute WHERE entity_type_id = ?", [typeId])).map((r) => r.attribute_code);
  for (const [code, be] of [["meta_title", "varchar"], ["meta_description", "varchar"], ["meta_keyword", "text"]] as const) {
    if (!have.includes(code)) {
      addedAttrs.push(await insertRow(
        "INSERT INTO eav_attribute (entity_type_id, attribute_code, backend_type, frontend_input) VALUES (?, ?, ?, 'text')",
        [typeId, code, be], "attribute_id"));
    }
  }
  productId = await insertRow(
    "INSERT INTO catalog_product_entity (entity_type_id, attribute_set_id, type_id, sku, has_options, required_options, created_at, updated_at) VALUES (?, 0, 'simple', 'C990931', 0, 0, NOW(), NOW())",
    [typeId], "entity_id");
  await query("INSERT INTO core_config_data (scope, scope_id, path, value) VALUES ('default', 0, 'general/store_information/name', 'Tertiary Courses Ghana')");
});

after(async () => {
  await query("DELETE FROM catalog_product_entity_varchar WHERE entity_id = ?", [productId]);
  await query("DELETE FROM catalog_product_entity_text WHERE entity_id = ?", [productId]);
  await query("DELETE FROM catalog_product_entity WHERE entity_id = ?", [productId]);
  await query("DELETE FROM core_config_data WHERE path = 'general/store_information/name'");
  for (const id of addedAttrs) await query("DELETE FROM eav_attribute WHERE attribute_id = ?", [id]);
  if (addedType) await query("DELETE FROM eav_entity_type WHERE entity_type_code = 'catalog_product'");
  await closeDb();
});

test("the SEO save stores the formatted title with the store brand, and warns about the description length", async () => {
  const saved = process.env.COURSE_WRITES;
  process.env.COURSE_WRITES = "1";
  try {
    const result = await updateSeo(productId, { metaTitle: "SQL Basics", metaDescription: "Short text.", metaKeyword: "sql course" });
    assert.equal(result.metaTitle, "SQL Basics | Tertiary Courses Ghana");
    assert.ok(result.warnings.some((w) => /130 to 160/.test(w)));
    assert.deepEqual(await getSeo(productId), { metaTitle: "SQL Basics | Tertiary Courses Ghana", metaDescription: "Short text.", metaKeyword: "sql course" });
  } finally {
    if (saved === undefined) delete process.env.COURSE_WRITES;
    else process.env.COURSE_WRITES = saved;
  }
});

test("the SEO save is refused without the write switch, and for an unknown course", async () => {
  const saved = process.env.COURSE_WRITES;
  try {
    delete process.env.COURSE_WRITES;
    await assert.rejects(updateSeo(productId, { metaTitle: "x", metaDescription: "", metaKeyword: "" }), (e: unknown) => e instanceof UserError && e.status === 503);
    process.env.COURSE_WRITES = "1";
    await assert.rejects(updateSeo(999999999, { metaTitle: "x", metaDescription: "", metaKeyword: "" }), (e: unknown) => e instanceof UserError && e.status === 404);
  } finally {
    if (saved === undefined) delete process.env.COURSE_WRITES;
    else process.env.COURSE_WRITES = saved;
  }
});
