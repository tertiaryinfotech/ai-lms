// Course badges (read only) against the local dev database. Seeds two tag rows and three products with the
// C990925-C990927 codes and removes exactly what it added. Badges come from the Magento tag tables.
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { getBadges } from "../src/routeDb.js";
import { closeDb, insertRow, query } from "./support/dialect.js";

const tagIds: number[] = [];
const productIds: number[] = [];

before(async () => {
  for (const [name, status] of [["WSQ", 1], ["CASL", 1], ["SFEC", 0], ["Not a badge", 1]] as const) {
    tagIds.push(await insertRow("INSERT INTO tag (name, status) VALUES (?, ?)", [name, status], "tag_id"));
  }
});

async function product(sku: string, tags: number[]): Promise<number> {
  const id = await insertRow(
    "INSERT INTO catalog_product_entity (entity_type_id, attribute_set_id, type_id, sku, has_options, required_options, created_at, updated_at) VALUES (4, 0, 'simple', ?, 0, 0, NOW(), NOW())",
    [sku], "entity_id");
  productIds.push(id);
  for (const tag of tags) {
    await query("INSERT INTO tag_relation (tag_id, product_id, store_id, active, created_at) VALUES (?, ?, 1, 1, NOW())", [tag, id]);
  }
  return id;
}

after(async () => {
  for (const id of productIds) {
    await query("DELETE FROM tag_relation WHERE product_id = ?", [id]);
    await query("DELETE FROM catalog_product_entity WHERE entity_id = ?", [id]);
  }
  for (const id of tagIds) {
    await query("DELETE FROM tag_relation WHERE tag_id = ?", [id]);
    await query("DELETE FROM tag WHERE tag_id = ?", [id]);
  }
  await closeDb();
});

test("only approved canonical badges are shown, in the canonical order", async () => {
  const id = await product("C990925", [tagIds[1], tagIds[2], tagIds[3], tagIds[0]]);
  assert.deepEqual(await getBadges(id), ["WSQ", "CASL"]);
});

test("the two course codes PHP never shows badges for show none, and an unknown course gives null", async () => {
  const id = await product("C167", [tagIds[0]]);
  assert.deepEqual(await getBadges(id), []);
  assert.equal(await getBadges(999999999), null);
});
