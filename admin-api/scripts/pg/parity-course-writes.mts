// Parity check for the course editor writes. The MySQL dev copy and the local PostgreSQL copy get the same catalogue
// fixture (a catalog_product type and its attributes, one course PARCW01, its store and website, the funding tags,
// and the store brand). The same sequence of writes runs through src/courses.ts and src/pg/coursesWritesPg.ts; after
// each step the results and the stored values (EAV values, tag relations, tag summaries) must match. Everything added
// is removed afterwards. Runs with COURSE_WRITES=1 (the writes are off otherwise, and one step checks that).
//   node --env-file=.env --import tsx scripts/pg/parity-course-writes.mts
process.env.COURSE_WRITES = "1";
import { q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import * as my from "../../src/courses.js";
import * as pgm from "../../src/pg/coursesWritesPg.js";

type Db = { run: (sql: string, params?: unknown[]) => Promise<unknown>; rows: <T = any>(sql: string, params?: unknown[]) => Promise<T[]> };
const mysql: Db = { run: (s, p) => q(s, p), rows: (s, p) => q(s, p) };
const postgres: Db = { run: (s, p) => pq(s, p), rows: (s, p) => pq(s, p) };

const SKU = "PARCW01";
const BADGE_TAGS = ["WSQ", "SkillsFuture Credit", "SFEC", "PSEA", "IBF", "CASL"];

type Added = { types: number[]; attrs: number[]; options: number[]; tags: number[]; stores: number[]; websites: number[]; config: boolean; product: number | null };

async function clean(db: Db, added: Added) {
  const sku = SKU;
  const pid = added.product;
  if (pid !== null) {
    await db.run(`DELETE FROM tag_relation WHERE product_id = ?`, [pid]);
    await db.run(`DELETE FROM catalog_product_website WHERE product_id = ?`, [pid]);
    for (const t of ["varchar", "int", "decimal", "text"]) await db.run(`DELETE FROM catalog_product_entity_${t} WHERE entity_id = ?`, [pid]);
    await db.run(`DELETE FROM catalog_product_entity WHERE entity_id = ?`, [pid]);
  }
  await db.run(`DELETE FROM catalog_product_entity WHERE sku = ?`, [sku]);
  for (const id of added.tags) {
    await db.run(`DELETE FROM tag_summary WHERE tag_id = ?`, [id]);
    await db.run(`DELETE FROM tag WHERE tag_id = ?`, [id]);
  }
  for (const id of added.options) {
    await db.run(`DELETE FROM eav_attribute_option_value WHERE option_id = ?`, [id]);
    await db.run(`DELETE FROM eav_attribute_option WHERE option_id = ?`, [id]);
  }
  for (const id of added.attrs) await db.run(`DELETE FROM eav_attribute WHERE attribute_id = ?`, [id]);
  for (const id of added.types) await db.run(`DELETE FROM eav_entity_type WHERE entity_type_id = ?`, [id]);
  for (const id of added.stores) await db.run(`DELETE FROM core_store WHERE store_id = ?`, [id]);
  for (const id of added.websites) await db.run(`DELETE FROM core_website WHERE website_id = ?`, [id]);
  if (added.config) await db.run(`DELETE FROM core_config_data WHERE path = 'general/store_information/name'`);
}

async function seed(db: Db): Promise<Added> {
  const added: Added = { types: [], attrs: [], options: [], tags: [], stores: [], websites: [], config: false, product: null };
  await db.run(`DELETE FROM catalog_product_entity WHERE sku = ?`, [SKU]);
  let [type] = await db.rows<{ entity_type_id: number }>(`SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'catalog_product'`);
  if (!type) {
    await db.run(
      `INSERT INTO eav_entity_type (entity_type_code, entity_model, attribute_model, entity_table, increment_model, entity_attribute_collection)
       VALUES ('catalog_product', 'catalog/product', 'catalog/resource_eav_attribute', 'catalog/product', '', 'catalog/product_attribute_collection')`);
    [type] = await db.rows<{ entity_type_id: number }>(`SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'catalog_product'`);
    added.types.push(Number(type.entity_type_id));
  }
  const typeId = Number(type.entity_type_id);
  const have = new Set((await db.rows<{ attribute_code: string }>(`SELECT attribute_code FROM eav_attribute WHERE entity_type_id = ?`, [typeId])).map((r) => r.attribute_code));
  const wanted: [string, string][] = [
    ["name", "varchar"], ["status", "int"], ["price", "decimal"], ["duration", "decimal"], ["software", "int"], ["level", "int"],
    ["description", "text"], ["meta_title", "varchar"], ["meta_description", "varchar"], ["meta_keyword", "text"],
  ];
  for (const [code, backend] of wanted) {
    if (have.has(code)) continue;
    await db.run(`INSERT INTO eav_attribute (entity_type_id, attribute_code, backend_type, frontend_input) VALUES (?, ?, ?, 'text')`, [typeId, code, backend]);
    added.attrs.push(Number((await db.rows<{ attribute_id: number }>(`SELECT attribute_id FROM eav_attribute WHERE entity_type_id = ? AND attribute_code = ?`, [typeId, code]))[0].attribute_id));
  }
  const attr = async (code: string) => Number((await db.rows<{ attribute_id: number }>(`SELECT attribute_id FROM eav_attribute WHERE entity_type_id = ? AND attribute_code = ?`, [typeId, code]))[0].attribute_id);
  const level = await attr("level");
  await db.run(`INSERT INTO eav_attribute_option (attribute_id, sort_order) VALUES (?, 0)`, [level]);
  const [opt] = await db.rows<{ option_id: number }>(`SELECT MAX(option_id) AS option_id FROM eav_attribute_option WHERE attribute_id = ?`, [level]);
  added.options.push(Number(opt.option_id));
  await db.run(`INSERT INTO eav_attribute_option_value (option_id, store_id, value) VALUES (?, 0, 'Beginner')`, [Number(opt.option_id)]);

  // Store, website and the store brand (none exist in the dev copy).
  if (!(await db.rows(`SELECT 1 FROM core_website WHERE website_id = 1`))[0]) {
    await db.run(`INSERT INTO core_website (website_id, code, name, sort_order, is_default) VALUES (1, 'parity_site', 'Parity Site', 0, 1)`);
    added.websites.push(1);
  }
  if (!(await db.rows(`SELECT 1 FROM core_store WHERE store_id = 1`))[0]) {
    await db.run(`INSERT INTO core_store (store_id, code, website_id, group_id, name, sort_order, is_active) VALUES (1, 'parity_store', 1, 0, 'Parity Store', 0, 1)`);
    added.stores.push(1);
  }
  if (!(await db.rows(`SELECT 1 FROM core_config_data WHERE path = 'general/store_information/name'`))[0]) {
    await db.run(`INSERT INTO core_config_data (scope, scope_id, path, value) VALUES ('default', 0, 'general/store_information/name', 'Tertiary Courses Singapore')`);
    added.config = true;
  }
  for (const name of BADGE_TAGS) {
    const [t] = await db.rows<{ tag_id: number }>(`SELECT tag_id FROM tag WHERE name = ?`, [name]);
    if (t) continue;
    await db.run(`INSERT INTO tag (name, status) VALUES (?, 1)`, [name]);
    added.tags.push(Number((await db.rows<{ tag_id: number }>(`SELECT tag_id FROM tag WHERE name = ? ORDER BY tag_id DESC LIMIT 1`, [name]))[0].tag_id));
  }

  await db.run(
    `INSERT INTO catalog_product_entity (entity_type_id, attribute_set_id, type_id, sku, has_options, required_options, created_at, updated_at)
     VALUES (?, 0, 'simple', ?, 0, 0, '2026-12-01 09:00:00', '2026-12-01 09:00:00')`, [typeId, SKU]);
  const pid = Number((await db.rows<{ entity_id: number }>(`SELECT entity_id FROM catalog_product_entity WHERE sku = ?`, [SKU]))[0].entity_id);
  added.product = pid;
  await db.run(`INSERT INTO catalog_product_website (product_id, website_id) VALUES (?, 1)`, [pid]);
  const put = (table: string, code: string, value: unknown) =>
    attr(code).then((a) => db.run(`INSERT INTO ${table} (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)`, [typeId, a, pid, value]));
  await put("catalog_product_entity_varchar", "name", "Parity Course Original");
  await put("catalog_product_entity_int", "status", 1);
  await put("catalog_product_entity_int", "level", Number(opt.option_id));
  await put("catalog_product_entity_decimal", "price", 100);
  await put("catalog_product_entity_decimal", "duration", 7);
  await put("catalog_product_entity_text", "description", "<p>Original body</p>");
  return added;
}

type Snapshot = unknown;
async function snapshot(db: Db, pid: number): Promise<Snapshot> {
  const eav: Record<string, unknown> = {};
  for (const [table, code] of [
    ["catalog_product_entity_varchar", "v"], ["catalog_product_entity_int", "i"], ["catalog_product_entity_decimal", "d"], ["catalog_product_entity_text", "t"],
  ] as const) {
    const rows = await db.rows<{ attribute_code: string; value: unknown }>(
      `SELECT a.attribute_code, v.value FROM ${table} v JOIN eav_attribute a ON a.attribute_id = v.attribute_id
        WHERE v.entity_id = ? AND v.store_id = 0`, [pid]);
    for (const r of rows) eav[`${code}:${r.attribute_code}`] = String(r.value);
  }
  const tags = await db.rows(
    `SELECT t.name, r.store_id FROM tag_relation r JOIN tag t ON t.tag_id = r.tag_id WHERE r.product_id = ? ORDER BY t.name, r.store_id`, [pid]);
  const summary = await db.rows(
    `SELECT t.name, s.store_id, s.products, s.uses, s.customers, s.popularity FROM tag_summary s JOIN tag t ON t.tag_id = s.tag_id
      WHERE t.name IN (${BADGE_TAGS.map(() => "?").join(", ")}) ORDER BY t.name, s.store_id`, BADGE_TAGS);
  return { eav, tags, summary: summary.map((s: any) => ({ ...s, name: s.name })) };
}

/** Replaces database-assigned IDs (product, level option) with a fixed token, recursively. */
function scrub(value: any, key = ""): any {
  if (Array.isArray(value)) return value.map((v) => scrub(v));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = scrub(v, k);
    return out;
  }
  if (key === "id" || key === "levelId") return "ID";
  if (key === "i:level") return "LEVEL";
  return value;
}

type Op = { label: string; run: (lib: "my" | "pg", pid: number) => Promise<unknown> };
const pick = (lib: "my" | "pg") => (lib === "my" ? my : pgm);

const ops: Op[] = [
  { label: "enable an enabled course (400)", run: (l, id) => pick(l).setCourseStatus(id, true) },
  { label: "disable", run: (l, id) => pick(l).setCourseStatus(id, false) },
  { label: "enable again", run: (l, id) => pick(l).setCourseStatus(id, true) },
  { label: "overview: rename and price", run: (l, id) => pick(l).updateCourseOverview(id, { name: "Parity Course Renamed", price: 120.5, duration: 14, levelId: null }) },
  { label: "overview: level not in the list (400)", run: (l, id) => pick(l).updateCourseOverview(id, { name: "X", price: 1, duration: 1, levelId: 999999 }) },
  { label: "description: body", run: (l, id) => pick(l).updateDescription(id, "<p>New body</p>") },
  { label: "description: lesson marker refused (400)", run: (l, id) => pick(l).updateDescription(id, "<!-- LSN_DATA: [] -->") },
  { label: "lesson: one topic, web link", run: (l, id) => pick(l).updateLesson(id, [{ title: "Topic 1", subsecs: [{ title: "Sub 1", links: [{ type: "web", title: "Guide", url: "https://example.test/guide" }] }] }]) },
  { label: "lesson: quiz not in this course (400)", run: (l, id) => pick(l).updateLesson(id, [{ title: "T", subsecs: [{ title: "S", links: [{ type: "qz", qid: 424242 }] }] }]) },
  { label: "lesson: a non-http link (400)", run: (l, id) => pick(l).updateLesson(id, [{ title: "T", subsecs: [{ title: "S", links: [{ type: "web", title: "x", url: "javascript:alert(1)" }] }] }]) },
  { label: "lesson read back", run: (l, id) => pick(l).getLesson(id) },
  { label: "seo: title, description, keywords", run: (l, id) => pick(l).updateSeo(id, { metaTitle: "Parity Course", metaDescription: "A short meta description for the parity course that is long enough to be in range for checks okay.", metaKeyword: "parity, course" }) },
  { label: "badges: WSQ set (non-TGS, no rule)", run: (l, id) => pick(l).setBadges(id, ["WSQ", "SkillsFuture Credit", "SFEC", "PSEA"]) },
  { label: "badges: unknown name (400)", run: (l, id) => pick(l).setBadges(id, ["Nope"]) },
  { label: "badges: only PSEA", run: (l, id) => pick(l).setBadges(id, ["PSEA"]) },
  { label: "badges read back", run: (l, id) => pick(l).getBadges(id) },
  { label: "get course", run: (l, id) => pick(l).getCourse(id) },
];

async function main() {
  await clean(mysql, { types: [], attrs: [], options: [], tags: [], stores: [], websites: [], config: false, product: null });
  await clean(postgres, { types: [], attrs: [], options: [], tags: [], stores: [], websites: [], config: false, product: null });
  const addedMy = await seed(mysql);
  const addedPg = await seed(postgres);
  const pidMy = addedMy.product!;
  const pidPg = addedPg.product!;
  let failures = 0;
  try {
    // The switch: with COURSE_WRITES unset both sides refuse.
    const saved = process.env.COURSE_WRITES;
    delete process.env.COURSE_WRITES;
    const refuseMy = await my.setCourseStatus(pidMy, false).catch((e) => `${e.status}`);
    const refusePg = await pgm.setCourseStatus(pidPg, false).catch((e) => `${e.status}`);
    process.env.COURSE_WRITES = saved;
    console.log(refuseMy === refusePg && refuseMy === "503" ? "same switch: writes refused with 503 when off" : `DIFF switch mysql=${refuseMy} postgres=${refusePg}`);
    if (refuseMy !== refusePg || refuseMy !== "503") failures++;

    for (const op of ops) {
      const run = async (lib: "my" | "pg", id: number) => {
        try {
          const r = await op.run(lib, id);
          return { ok: r === undefined ? null : r };
        } catch (err) {
          const e = err as { status?: number; message?: string };
          return { error: e.status ?? "crash", message: e.message ?? String(err) };
        }
      };
      const a = await run("my", pidMy);
      const b = await run("pg", pidPg);
      const sa = JSON.stringify({ r: a, s: await snapshot(mysql, pidMy) });
      const sb = JSON.stringify({ r: b, s: await snapshot(postgres, pidPg) });
      // Row and option IDs differ between the two databases by design; everything else must be identical.
      const norm = (text: string) => JSON.stringify(scrub(JSON.parse(text)));
      if (norm(sa) !== norm(sb)) {
        failures++;
        console.log(`DIFF ${op.label}\n  mysql:    ${sa.slice(0, 500)}\n  postgres: ${sb.slice(0, 500)}`);
      } else {
        console.log(`same ${op.label}: ${JSON.stringify(a).slice(0, 90)} tagRows=${JSON.parse(sb).s.tags.length} summaryRows=${JSON.parse(sb).s.summary.length}`);
      }
    }
  } finally {
    await clean(mysql, addedMy);
    await clean(postgres, addedPg);
  }
  console.log(failures ? `${failures} difference(s)` : "parity OK");
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
