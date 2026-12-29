// Parity check: Manage Class Schedule reads (src/schedules.ts, MySQL) against src/pg/schedulesPg.ts (PostgreSQL).
// Fixture: three templates (WSQ-A01 with a future Course Date, WSQ-A02 and A03 without), one template with no code, four
// products (two active, one inactive, one with no template), links, and two orders: one recent (counts toward demand), one
// canceled (does not). The same fixture runs on each database, ids are mapped to their labels before comparing, and every
// row is removed in a finally block that also runs when seeding fails.
//   node --env-file=.env --import tsx scripts/pg/parity-schedules.mts
import { pool, q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import * as my from "../../src/schedules.js";
import { listSchedulesPg, distributionReportPg } from "../../src/pg/schedulesPg.js";

type Db = {
  name: string;
  run: <T = any>(sql: string, params?: unknown[]) => Promise<T[]>;
  insert: (sql: string, params: unknown[], pk: string) => Promise<number>;
};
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

const SKU = ["C990950", "C990951", "C990952", "C990953"];
const TITLES = ["(SG) WSQ-A01 Schedule parity", "(SG) WSQ-A02 Schedule parity", "(SG) A03 Schedule parity", "Schedule parity without a code"];

function courseDate(daysAhead: number): string {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date(Date.now() + daysAhead * 86400000)).split("-");
  return `${m}/${d}/${y.slice(2)}`;
}

async function clean(db: Db) {
  await db.run("DELETE FROM sales_flat_order_item WHERE sku LIKE 'C99095%'");
  await db.run("DELETE FROM sales_flat_order WHERE increment_id LIKE 'PARITY-SCHED-%'");
  await db.run("DELETE FROM custom_options_relation WHERE group_id IN (SELECT group_id FROM custom_options_group WHERE title LIKE '%Schedule parity%')");
  await db.run("DELETE FROM custom_options_group WHERE title LIKE '%Schedule parity%'");
  await db.run("DELETE FROM catalog_product_entity_int WHERE entity_id IN (SELECT entity_id FROM catalog_product_entity WHERE sku LIKE 'C99095%')");
  await db.run("DELETE FROM catalog_product_entity_varchar WHERE entity_id IN (SELECT entity_id FROM catalog_product_entity WHERE sku LIKE 'C99095%')");
  await db.run("DELETE FROM catalog_product_entity WHERE sku LIKE 'C99095%'");
}

// Attributes the dev database lacks are created for the run and removed after it (as test/schedules.test.ts does).
const addedAttrs: { db: Db; id: number }[] = [];
const addedTypes: { db: Db; id: number }[] = [];

async function attrId(db: Db, code: string, typeId: number): Promise<number> {
  const rows = await db.run<{ attribute_id: number }>(
    "SELECT a.attribute_id FROM eav_attribute a JOIN eav_entity_type t ON t.entity_type_id = a.entity_type_id WHERE t.entity_type_code = 'catalog_product' AND a.attribute_code = ? LIMIT 1", [code]);
  if (rows.length) return Number(rows[0].attribute_id);
  const id = await db.insert("INSERT INTO eav_attribute (entity_type_id, attribute_code, backend_type, frontend_input) VALUES (?, ?, 'int', 'text')", [typeId, code], "attribute_id");
  addedAttrs.push({ db, id });
  return id;
}

async function seed(db: Db) {
  const typeRow = await db.run<{ entity_type_id: number }>("SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'catalog_product'");
  let typeId: number;
  if (typeRow.length) typeId = Number(typeRow[0].entity_type_id);
  else {
    typeId = await db.insert("INSERT INTO eav_entity_type (entity_type_code, entity_model, attribute_model, entity_table, increment_model, entity_attribute_collection) VALUES ('catalog_product', 'catalog/product', 'catalog/resource_eav_attribute', 'catalog/product', '', 'catalog/product_attribute_collection')", [], "entity_type_id");
    addedTypes.push({ db, id: typeId });
  }
  const status = await attrId(db, "status", typeId);
  const name = await attrId(db, "name", typeId);
  const upcoming = `a:1:{i:0;a:2:{s:5:"title";s:11:"Course Date";s:6:"values";a:1:{i:0;a:2:{s:10:"reg_course";s:8:"${courseDate(10)}";s:9:"is_delete";i:0;}}}}`;
  const groups: Record<string, number> = {};
  const hashes = [upcoming, "a:0:{}", "a:0:{}", "a:0:{}"];
  for (let i = 0; i < TITLES.length; i++) {
    groups[TITLES[i]] = await db.insert("INSERT INTO custom_options_group (title, is_active, hash_options) VALUES (?, 1, ?)", [TITLES[i], hashes[i]], "group_id");
  }
  const products: number[] = [];
  const statuses = [1, 1, 2, 1];
  for (let i = 0; i < SKU.length; i++) {
    const id = await db.insert(
      "INSERT INTO catalog_product_entity (entity_type_id, attribute_set_id, type_id, sku, has_options, required_options, created_at, updated_at) VALUES (?, 0, 'simple', ?, 0, 0, NOW(), NOW())",
      [typeId, SKU[i]], "entity_id");
    products.push(id);
    await db.run("INSERT INTO catalog_product_entity_varchar (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)", [typeId, name, id, `Schedule parity ${i + 1}`]);
    await db.run("INSERT INTO catalog_product_entity_int (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)", [typeId, status, id, statuses[i]]);
  }
  const link = (g: string, p: number) => db.run("INSERT INTO custom_options_relation (group_id, product_id, option_id) VALUES (?, ?, 0)", [groups[g], p]);
  await link(TITLES[0], products[0]);
  await link(TITLES[0], products[1]);
  await link(TITLES[0], products[2]);
  await link(TITLES[1], products[3]);
  // Recent order (counts toward demand) for products[0] twice, an older canceled one for products[1] (not counted).
  const order = (inc: string, state: string) => db.insert(
    "INSERT INTO sales_flat_order (increment_id, state, status, store_id, customer_email, created_at, updated_at) VALUES (?, ?, ?, 1, 'parity@parity.test', NOW(), NOW())",
    [inc, state, state], "entity_id");
  const o1 = await order("PARITY-SCHED-1", "processing");
  const o2 = await order("PARITY-SCHED-2", "canceled");
  const item = (orderId: number, pid: number, sku: string, qty: number) => db.run(
    "INSERT INTO sales_flat_order_item (order_id, product_id, sku, name, product_type, qty_ordered, price, row_total, store_id, created_at, updated_at) VALUES (?, ?, ?, 'Schedule parity', 'simple', ?, 0, 0, 1, NOW(), NOW())",
    [orderId, pid, sku, qty]);
  await item(o1, products[0], SKU[0], 2);
  await item(o1, products[1], SKU[1], 1);
  await item(o2, products[1], SKU[1], 5);
  return { groups, products };
}

function labelsOf(ids: { groups: Record<string, number>; products: number[] }) {
  const map = new Map<number, string>();
  for (const [title, id] of Object.entries(ids.groups)) map.set(id, `template:${title}`);
  ids.products.forEach((id, i) => map.set(id, `product:${SKU[i]}`));
  return map;
}

/** Replaces fixture ids with their labels, only under id keys (id, templateIds, productIds), so counts are never touched. */
function normalise(value: unknown, labels: Map<number, string>, key = ""): unknown {
  const idKey = key === "id" || key === "templateIds" || key === "productIds";
  if (Array.isArray(value)) return value.map((v) => normalise(v, labels, key));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = normalise(v, labels, k);
    return out;
  }
  if (idKey && typeof value === "number" && labels.has(value)) return labels.get(value);
  return value;
}

let failures = 0;
function check(label: string, a: unknown, b: unknown) {
  const same = JSON.stringify(a) === JSON.stringify(b);
  if (!same) failures++;
  console.log(`${same ? "OK  " : "DIFF"} ${label}`);
  if (!same) {
    console.log("  mysql:    " + JSON.stringify(a).slice(0, 400));
    console.log("  postgres: " + JSON.stringify(b).slice(0, 400));
  }
}

async function main() {
  await clean(mysql);
  await clean(postgres);
  let mIds: any, pIds: any;
  try {
    mIds = await seed(mysql);
    pIds = await seed(postgres);
    const labelsM = labelsOf(mIds);
    const labelsP = labelsOf(pIds);
    for (const type of ["", "wsq", "nonwsq"]) {
      const m = normalise(await my.listSchedules(type), labelsM);
      const p = normalise(await listSchedulesPg(type), labelsP);
      check(`All Schedules, type "${type || "all"}"`, m, p);
    }
    const dm = normalise(await my.distributionReport(""), labelsM);
    const dp = normalise(await distributionReportPg(""), labelsP);
    check("distribution report, all", dm, dp);
    const dmw = normalise(await my.distributionReport("wsq"), labelsM);
    const dpw = normalise(await distributionReportPg("wsq"), labelsP);
    check("distribution report, wsq", dmw, dpw);
  } finally {
    await clean(mysql);
    await clean(postgres);
    for (const a of addedAttrs) await a.db.run("DELETE FROM eav_attribute WHERE attribute_id = ?", [a.id]);
    for (const t of addedTypes) await t.db.run("DELETE FROM eav_entity_type WHERE entity_type_id = ?", [t.id]);
  }
  await pool.end();
  console.log(failures ? `${failures} difference(s)` : "parity OK");
  process.exitCode = failures ? 1 : 0;
}

main().catch(async (e) => {
  console.error(e);
  process.exitCode = 1;
  await pool.end();
});
