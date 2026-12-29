// Parity check: Google Sitemap files, Form Builder templates and Cache Types (MySQL: src/sitemaps.ts, src/formTemplates.ts,
// src/cacheTypes.ts) against src/pg/smallListsPg.ts (PostgreSQL). The three tables are empty in both dev copies, so the
// fixture is the whole table: two sitemap files, two form templates (one with a question count to check), and one saved
// cache setting for the first declared cache type. Ids are compared as their position in each list, not as database ids.
// Every fixture row is removed in a finally block, and each table is checked to be empty again.
//   node --env-file=.env --import tsx scripts/pg/parity-small-lists.mts
import { pool, q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import * as sm from "../../src/sitemaps.js";
import * as ft from "../../src/formTemplates.js";
import * as ct from "../../src/cacheTypes.js";
import { listSitemapsPg, listFormTemplatesPg, listCacheTypesPg } from "../../src/pg/smallListsPg.js";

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

const SECTIONS = JSON.stringify([
  { title: "Parity A", questions: [{ text: "One" }, { text: "Two" }] },
  { title: "Parity B", questions: [{ text: "Three" }] },
]);

// The cache table was empty before the run, so the fixture's saved setting (a declared cache code) is removed by its code.
async function clean(db: Db, cacheCode: string) {
  await db.run("DELETE FROM sitemap WHERE sitemap_filename LIKE 'parity-%'");
  await db.run("DELETE FROM mmd_feedback_form_template WHERE title LIKE 'Parity %'");
  await db.run("DELETE FROM core_cache_option WHERE code = ?", [cacheCode]);
}

async function seed(db: Db, cacheCode: string) {
  await db.run("INSERT INTO sitemap (sitemap_type, sitemap_filename, sitemap_path, sitemap_time, store_id) VALUES ('category', 'parity-sitemap-1.xml', '/', '2026-12-20 06:00:00', 1)", []);
  await db.run("INSERT INTO sitemap (sitemap_type, sitemap_filename, sitemap_path, sitemap_time, store_id) VALUES ('product', 'parity-sitemap-2.xml', '/media/', NULL, 1)", []);
  await db.run("INSERT INTO mmd_feedback_form_template (title, sections, is_active, created_at, updated_at) VALUES ('Parity Course Feedback', ?, 1, '2026-12-01 09:00:00', '2026-12-21 09:30:00')", [SECTIONS]);
  await db.run("INSERT INTO mmd_feedback_form_template (title, sections, is_active, created_at, updated_at) VALUES ('Parity Draft', '[]', 0, '2026-12-02 09:00:00', '2026-12-02 09:00:00')", []);
  await db.run("INSERT INTO core_cache_option (code, value) VALUES (?, 1)", [cacheCode]);
}

let failures = 0;
function check(label: string, a: unknown, b: unknown) {
  const same = JSON.stringify(a) === JSON.stringify(b);
  if (!same) failures++;
  console.log(`${same ? "OK  " : "DIFF"} ${label}`);
  if (!same) { console.log("  mysql:    " + JSON.stringify(a).slice(0, 400)); console.log("  postgres: " + JSON.stringify(b).slice(0, 400)); }
}

async function main() {
  // The first declared cache type, as the list sees it: the fixture saves a setting for it, and the rest are Not set.
  const declared = [...ct.declaredCacheTypes().keys()];
  const cacheCode = declared[0];
  if (!cacheCode) throw new Error("no declared cache type found");
  await clean(mysql, cacheCode);
  await clean(postgres, cacheCode);
  try {
    await seed(mysql, cacheCode);
    await seed(postgres, cacheCode);
    check("sitemap files", (await sm.listSitemaps()).map(({ id, ...r }) => r), (await listSitemapsPg()).map(({ id, ...r }) => r));
    check("form templates", (await ft.listFormTemplates()).map(({ id, ...r }) => r), (await listFormTemplatesPg()).map(({ id, ...r }) => r));
    const cm = await ct.listCacheTypes();
    const cp = await listCacheTypesPg();
    check("cache types, all", cm, cp);
    const saved = cm.find((r) => r.code === cacheCode);
    if (!saved || saved.setting !== "Enabled") { failures++; console.log(`DIFF fixture setting not read for ${cacheCode}`); }
    if (cm.length === 0) { failures++; console.log("DIFF cache list empty"); }
  } finally {
    await clean(mysql, cacheCode);
    await clean(postgres, cacheCode);
  }
  for (const db of [mysql, postgres]) {
    const left = (await db.run("SELECT (SELECT COUNT(*) FROM sitemap) + (SELECT COUNT(*) FROM mmd_feedback_form_template) + (SELECT COUNT(*) FROM core_cache_option) AS n"))[0].n;
    if (Number(left) !== 0) { failures++; console.log(`DIFF ${db.name} has ${left} rows left`); }
  }
  await pool.end();
  console.log(failures ? `${failures} difference(s)` : "parity OK");
  process.exitCode = failures ? 1 : 0;
}

main().catch(async (e) => { console.error(e); process.exitCode = 1; await pool.end(); });
