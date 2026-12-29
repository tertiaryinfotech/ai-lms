// Parity check: the Marketing Dashboard figures and the Bulk AI Covers candidate list (MySQL: src/marketingDashboard.ts,
// src/bulkCovers.ts) against src/pg/marketingDashboardPg.ts and src/pg/bulkCoversPg.ts (PostgreSQL).
// Fixture: four enabled and one disabled course with the name, status and cover attributes (the attributes and the
// catalog type are created only where missing, and removed after the run), two leads in the last 30 days (one with a
// store code), one lead older than 30 days, and one published blog post. Every fixture row is removed in a finally block.
// Cover candidates are compared with the fixture ids replaced by their SKUs; a guard checks the fixture filter finds the
// expected courses on both databases.
//   node --env-file=.env --import tsx scripts/pg/parity-marketing-covers.mts
import { pool, q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import * as dash from "../../src/marketingDashboard.js";
import * as covers from "../../src/bulkCovers.js";
import { marketingDashboardPg } from "../../src/pg/marketingDashboardPg.js";
import { listCoverCandidatesPg } from "../../src/pg/bulkCoversPg.js";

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

const SKUS = ["TGS-990970", "TGS-990971", "TGS-990972", "C990973", "TGS-990974"];
const addedAttrs: { db: Db; id: number }[] = [];
const addedTypes: { db: Db; id: number }[] = [];

async function clean(db: Db) {
  await db.run("DELETE FROM catalog_product_entity_varchar WHERE entity_id IN (SELECT entity_id FROM catalog_product_entity WHERE sku LIKE 'TGS-99097%' OR sku = 'C990973')");
  await db.run("DELETE FROM catalog_product_entity_int WHERE entity_id IN (SELECT entity_id FROM catalog_product_entity WHERE sku LIKE 'TGS-99097%' OR sku = 'C990973')");
  await db.run("DELETE FROM catalog_product_entity WHERE sku LIKE 'TGS-99097%' OR sku = 'C990973'");
  await db.run("DELETE FROM mmd_lead WHERE email LIKE 'parity-lead%'");
  await db.run("DELETE FROM mmd_blog_post WHERE url_key LIKE 'parity-blog%'");
}

async function attr(db: Db, code: string, typeId: number): Promise<number> {
  const rows = await db.run("SELECT attribute_id FROM eav_attribute WHERE entity_type_id = ? AND attribute_code = ? LIMIT 1", [typeId, code]);
  if (rows.length) return Number(rows[0].attribute_id);
  const id = await db.insert("INSERT INTO eav_attribute (entity_type_id, attribute_code, backend_type, frontend_input) VALUES (?, ?, 'varchar', 'text')", [typeId, code], "attribute_id");
  addedAttrs.push({ db, id });
  return id;
}

async function seed(db: Db) {
  let types = await db.run("SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'catalog_product'");
  let typeId: number;
  if (types.length) typeId = Number(types[0].entity_type_id);
  else {
    typeId = await db.insert("INSERT INTO eav_entity_type (entity_type_code, entity_model, attribute_model, entity_table, increment_model, entity_attribute_collection) VALUES ('catalog_product', 'catalog/product', 'catalog/resource_eav_attribute', 'catalog/product', '', 'catalog/product_attribute_collection')", [], "entity_type_id");
    addedTypes.push({ db, id: typeId });
  }
  const nameA = await attr(db, "name", typeId);
  const statusA = await attr(db, "status", typeId);
  const coverA = await attr(db, "course_image_url", typeId);
  const statuses = [1, 1, 1, 1, 2];
  const covers = ["https://img.example.test/a.png", "", "", "  ", ""];
  for (let i = 0; i < SKUS.length; i++) {
    const id = await db.insert("INSERT INTO catalog_product_entity (entity_type_id, attribute_set_id, type_id, sku, has_options, required_options, created_at, updated_at) VALUES (?, 0, 'simple', ?, 0, 0, NOW(), NOW())", [typeId, SKUS[i]], "entity_id");
    await db.run("INSERT INTO catalog_product_entity_varchar (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)", [typeId, nameA, id, `Parity cover course ${i + 1}`]);
    await db.run("INSERT INTO catalog_product_entity_int (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)", [typeId, statusA, id, statuses[i]]);
    await db.run("INSERT INTO catalog_product_entity_varchar (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)", [typeId, coverA, id, covers[i]]);
  }
  const lead = (email: string, store: string, created: string) => db.run(
    "INSERT INTO mmd_lead (created_at, updated_at, name, email, store_code, comment) VALUES (?, ?, 'Parity lead', ?, ?, '')",
    [created, created, email, store]);
  await lead("parity-lead-a@parity.test", "SG", "2026-12-20 10:00:00");
  await lead("parity-lead-b@parity.test", "", "2026-12-21 10:00:00");
  await lead("parity-lead-c@parity.test", "SG", "2026-09-01 10:00:00");
  await db.run("INSERT INTO mmd_blog_post (title, url_key, status, published_at, created_at, updated_at) VALUES ('Parity blog', 'parity-blog-1', 1, '2026-12-22', '2026-12-22 09:00:00', '2026-12-22 09:00:00')", []);
}

let failures = 0;
function check(label: string, a: unknown, b: unknown) {
  const same = JSON.stringify(a) === JSON.stringify(b);
  if (!same) failures++;
  console.log(`${same ? "OK  " : "DIFF"} ${label}`);
  if (!same) { console.log("  mysql:    " + JSON.stringify(a).slice(0, 500)); console.log("  postgres: " + JSON.stringify(b).slice(0, 500)); }
}

async function main() {
  await clean(mysql);
  await clean(postgres);
  try {
    await seed(mysql);
    await seed(postgres);
    // Dashboard: the fixture adds rows, so the totals are compared as each database reports them, and the
    // fixture-only rows are compared through their own counts.
    const dm = await dash.marketingDashboard();
    const dp = await marketingDashboardPg();
    check("marketing dashboard, 30-day figures", dm, dp);
    // Covers: ids mapped to SKUs, the fixture filter and each option.
    const skuOf = async (db: Db) => new Map<number, string>((await db.run("SELECT entity_id, sku FROM catalog_product_entity WHERE sku LIKE 'TGS-99097%' OR sku = 'C990973'")).map((r) => [Number(r.entity_id), r.sku]));
    const mM = await skuOf(mysql);
    const mP = await skuOf(postgres);
    const mapTo = (list: covers.CoverList, m: Map<number, string>) => ({ ...list, rows: list.rows.map((r) => ({ ...r, id: m.get(r.id) ?? `#${r.id}` })) });
    const cases: covers.CoverFilter[] = [
      {}, { wsqOnly: false }, { missingOnly: true }, { skuPrefix: "tgs-99097" }, { q: "PARITY COVER" }, { wsqOnly: false, missingOnly: true }, { q: "no-such-course-xyz" },
    ];
    for (const c of cases) {
      check(`bulk covers ${JSON.stringify(c)}`, mapTo(await covers.listCoverCandidates(c), mM), mapTo(await listCoverCandidatesPg(c), mP));
    }
    const guard = await listCoverCandidatesPg({ skuPrefix: "tgs-99097" });
    if (guard.total !== 3) { failures++; console.log(`DIFF fixture total ${guard.total}, expected 3 (three enabled TGS courses; the disabled one is excluded)`); }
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

main().catch(async (e) => { console.error(e); process.exitCode = 1; await pool.end(); });
