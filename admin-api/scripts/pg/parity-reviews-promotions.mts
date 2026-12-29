// Parity check: Featured Reviews, Catalog Price Rules and Cart Price Rules (src/reviews.ts, src/promotions.ts, MySQL)
// against src/pg/reviewsPg.ts and src/pg/promotionsPg.ts (PostgreSQL).
// Fixture: one product with a name, three featured reviews (one approved with two votes, one pending with no votes, one
// approved with no detail row title), one catalog rule and two cart rules with names differing only in case. Every fixture
// row carries a "parity" marker and is removed in a finally block. The lists are compared with fixture ids mapped to labels.
//   node --env-file=.env --import tsx scripts/pg/parity-reviews-promotions.mts
import { pool, q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import * as rev from "../../src/reviews.js";
import * as promo from "../../src/promotions.js";
import { listFeaturedReviewsPg } from "../../src/pg/reviewsPg.js";
import { listCatalogRulesPg, listCartRulesPg } from "../../src/pg/promotionsPg.js";

type Db = { name: string; run: (sql: string, params?: unknown[]) => Promise<any[]>; insert: (sql: string, params: unknown[], pk: string) => Promise<number> };
const mysql: Db = {
  name: "mysql",
  run: (sql, params) => q(sql, params),
  insert: async (sql, params) => Number((await pool.query<any>(sql, params))[0].insertId),
};
const postgres: Db = {
  name: "postgres",
  run: (sql, params) => pq(sql, params),
  insert: async (sql, params, pk) => Number((await pq<any>(`${sql} RETURNING ${pk}`, params))[0][pk]),
};

const SKU = "C990960";
const CATALOG_RULE = "parity-rule-catalog";
const CART = ["parity-cart-Summer", "parity-cart-autumn"];

async function clean(db: Db) {
  // Only this fixture's reviews: found by their nickname, then removed by id.
  const ids = (await db.run("SELECT review_id FROM review_detail WHERE nickname LIKE 'parity-%'")).map((r) => Number(r.review_id));
  for (const id of ids) {
    await db.run("DELETE FROM rating_option_vote WHERE review_id = ?", [id]);
    await db.run("DELETE FROM review_detail WHERE review_id = ?", [id]);
    await db.run("DELETE FROM review WHERE review_id = ?", [id]);
  }
  await db.run("DELETE FROM catalogrule WHERE name LIKE 'parity-%'");
  await db.run("DELETE FROM salesrule WHERE name LIKE 'parity-%'");
  await db.run("DELETE FROM catalog_product_entity_varchar WHERE entity_id IN (SELECT entity_id FROM catalog_product_entity WHERE sku = ?)", [SKU]);
  await db.run("DELETE FROM catalog_product_entity WHERE sku = ?", [SKU]);
}

async function attrId(db: Db, code: string, typeId: number): Promise<number> {
  const rows = await db.run("SELECT attribute_id FROM eav_attribute WHERE entity_type_id = ? AND attribute_code = ? LIMIT 1", [typeId, code]);
  if (rows.length) return Number(rows[0].attribute_id);
  return db.insert("INSERT INTO eav_attribute (entity_type_id, attribute_code, backend_type, frontend_input) VALUES (?, ?, 'varchar', 'text')", [typeId, code], "attribute_id");
}

async function seed(db: Db): Promise<Map<number, string>> {
  const types = await db.run("SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'catalog_product'");
  let typeId: number;
  if (types.length) typeId = Number(types[0].entity_type_id);
  else {
    // Created for the run and removed after it, as the schedules parity does.
    typeId = await db.insert("INSERT INTO eav_entity_type (entity_type_code, entity_model, attribute_model, entity_table, increment_model, entity_attribute_collection) VALUES ('catalog_product', 'catalog/product', 'catalog/resource_eav_attribute', 'catalog/product', '', 'catalog/product_attribute_collection')", [], "entity_type_id");
    addedTypes.push({ db, id: typeId });
  }
  const nameAttr = await attrId(db, "name", typeId);
  const product = await db.insert("INSERT INTO catalog_product_entity (entity_type_id, attribute_set_id, type_id, sku, has_options, required_options, created_at, updated_at) VALUES (?, 0, 'simple', ?, 0, 0, NOW(), NOW())", [typeId, SKU], "entity_id");
  await db.run("INSERT INTO catalog_product_entity_varchar (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)", [typeId, nameAttr, product, "Parity Review Course"]);
  const names = new Map<number, string>([[product, "product"]]);
  const reviews: [string, number, number, string, string][] = [
    ["parity-approved-a", 1, 0, "2026-12-01 10:00:00", "Great course"],
    ["parity-pending-b", 2, 0, "2026-12-03 10:00:00", "Needs work"],
    ["parity-approved-c", 1, 0, "2026-12-02 10:00:00", ""],
  ];
  for (const [nick, status, _unused, created, detail] of reviews) {
    const id = await db.insert("INSERT INTO review (created_at, entity_id, entity_pk_value, status_id, is_featured) VALUES (?, 1, ?, ?, 1)", [created, product, status], "review_id");
    await db.run("INSERT INTO review_detail (review_id, store_id, title, detail, nickname) VALUES (?, 1, ?, ?, ?)", [id, detail ? "Title " + nick : "Only title", detail, nick]);
    names.set(id, nick);
    if (nick === "parity-approved-a") {
      for (const v of [4, 5]) await db.run("INSERT INTO rating_option_vote (option_id, review_id, entity_pk_value, value, percent, customer_id) VALUES (1, ?, ?, ?, ?, 0)", [id, product, v, v * 20]);
    }
  }
  await db.run("INSERT INTO catalogrule (name, is_active, simple_action, discount_amount, sort_order, from_date, to_date) VALUES (?, 1, 'by_percent', 15.5000, 3, '2026-12-01', '2026-12-31')", [CATALOG_RULE]);
  await db.run("INSERT INTO salesrule (name, is_active, sort_order, times_used, from_date, to_date, discount_amount, discount_qty, discount_step, simple_action, stop_rules_processing, apply_to_shipping, is_rss, coupon_type, uses_per_customer) VALUES (?, 1, 2, 7, NULL, '2026-12-31', 0, 0, 0, 'by_percent', 0, 0, 0, 1, 0)", [CART[0]]);
  await db.run("INSERT INTO salesrule (name, is_active, sort_order, times_used, from_date, to_date, discount_amount, discount_qty, discount_step, simple_action, stop_rules_processing, apply_to_shipping, is_rss, coupon_type, uses_per_customer) VALUES (?, 0, 1, 0, '2026-11-01', NULL, 0, 0, 0, 'by_percent', 0, 0, 0, 1, 0)", [CART[1]]);
  return names;
}

const addedTypes: { db: Db; id: number }[] = [];
let failures = 0;
function check(label: string, a: unknown, b: unknown) {
  const same = JSON.stringify(a) === JSON.stringify(b);
  if (!same) failures++;
  console.log(`${same ? "OK  " : "DIFF"} ${label}`);
  if (!same) { console.log("  mysql:    " + JSON.stringify(a).slice(0, 500)); console.log("  postgres: " + JSON.stringify(b).slice(0, 500)); }
}

/** Replaces the fixture review ids with their nicknames; the rows of other reviews are left as they are. */
function mapReviews(list: rev.FeaturedReviewList, names: Map<number, string>) {
  return { ...list, rows: list.rows.map((r) => ({ ...r, id: names.get(r.id) ?? `#${r.id}` })) };
}

async function main() {
  await clean(mysql);
  await clean(postgres);
  try {
    const nm = await seed(mysql);
    const np = await seed(postgres);
    // Ids differ between the databases: the fixture review ids are mapped to nicknames on each side.
    const mapM = new Map<number, string>(); const mapP = new Map<number, string>();
    for (const r of await mysql.run("SELECT review_id, nickname FROM review_detail WHERE nickname LIKE 'parity-%'")) mapM.set(Number(r.review_id), r.nickname);
    for (const r of await postgres.run("SELECT review_id, nickname FROM review_detail WHERE nickname LIKE 'parity-%'")) mapP.set(Number(r.review_id), r.nickname);
    void nm; void np;
    check("Featured Reviews, page 1", mapReviews(await rev.listFeaturedReviews({ page: 1 }), mapM), mapReviews(await listFeaturedReviewsPg({ page: 1 }), mapP));
    check("Featured Reviews, page 9 (clamped)", mapReviews(await rev.listFeaturedReviews({ page: 9 }), mapM), mapReviews(await listFeaturedReviewsPg({ page: 9 }), mapP));
    // Rule ids are assigned by each database, so they are left out of these rows.
    const noId = <T extends { id: number }>(rows: T[]) => rows.map(({ id, ...rest }) => rest);
    check("Catalog Price Rules, fixture rule", noId((await promo.listCatalogRules()).filter((r) => r.name === CATALOG_RULE)),
      noId((await listCatalogRulesPg()).filter((r) => r.name === CATALOG_RULE)));
    const cartM = (await promo.listCartRules()).filter((r) => r.name.startsWith("parity-cart-"));
    const cartP = (await listCartRulesPg()).filter((r) => r.name.startsWith("parity-cart-"));
    check("Cart Price Rules, fixture rules", noId(cartM), noId(cartP));
    check("Catalog Price Rules, all, name order", (await promo.listCatalogRules()).map((r) => r.name), (await listCatalogRulesPg()).map((r) => r.name));
  } finally {
    await clean(mysql);
    await clean(postgres);
    for (const t of addedTypes) await t.db.run("DELETE FROM eav_entity_type WHERE entity_type_id = ?", [t.id]);
  }
  await pool.end();
  console.log(failures ? `${failures} difference(s)` : "parity OK");
  process.exitCode = failures ? 1 : 0;
}

main().catch(async (e) => { console.error(e); process.exitCode = 1; await pool.end(); });
