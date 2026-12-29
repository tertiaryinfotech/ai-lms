// Parity check: the developer catalogue reads (src/catalogLists.ts, MySQL) against the PostgreSQL port
// (src/pg/catalogListsPg.ts). The same fixture goes into the MySQL dev database and the local PostgreSQL database:
// two funding tags with relations, two visible product attributes and one hidden one, and a small category tree
// (IDs 9001-9004). The catalogue entity types and their attributes are added when a database lacks them and removed
// after, as learners.test.ts does. Fixture rows use IDs 9001-9004 and parity_* codes and are removed before and after.
//   node --env-file=.env --import tsx scripts/pg/parity-catalog-lists.mts
import { pool, q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import * as my from "../../src/catalogLists.js";
import * as pgm from "../../src/pg/catalogListsPg.js";

type Db = { name: string; run: <T = any>(sql: string, params?: unknown[]) => Promise<T[]> };
const mysql: Db = { name: "mysql", run: (sql, params) => q(sql, params) };
const postgres: Db = { name: "postgres", run: (sql, params) => pq(sql, params) };
const added = new Map<string, { types: number[]; attrs: number[] }>();

async function insertId(db: Db, sql: string, params: unknown[], idCol: string): Promise<number> {
  if (db.name === "postgres") return Number((await pq<{ id: number }>(`${sql} RETURNING ${idCol} AS id`, params))[0].id);
  const [res] = await pool.query<any>(sql, params);
  return Number(res.insertId);
}

async function ensureType(db: Db, code: string, note: { types: number[]; attrs: number[] }): Promise<number> {
  const found = await db.run<{ entity_type_id: number }>("SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = ?", [code]);
  if (found[0]) return Number(found[0].entity_type_id);
  const id = await insertId(db,
    `INSERT INTO eav_entity_type (entity_type_code, entity_model, attribute_model, entity_table, increment_model, entity_attribute_collection)
     VALUES ('${code}', 'x/x', 'x/attribute', 'x/entity', 'eav/entity_increment_numeric', 'x/attribute_collection')`, [], "entity_type_id");
  note.types.push(id);
  return id;
}

async function clean(db: Db) {
  await db.run("DELETE FROM catalog_category_product WHERE category_id BETWEEN 9001 AND 9004");
  await db.run("DELETE FROM catalog_category_entity_varchar WHERE entity_id BETWEEN 9001 AND 9004");
  await db.run("DELETE FROM catalog_category_entity_int WHERE entity_id BETWEEN 9001 AND 9004");
  await db.run("DELETE FROM catalog_category_entity WHERE entity_id BETWEEN 9001 AND 9004");
  await db.run("DELETE FROM tag_relation WHERE tag_relation_id IN (9001, 9002)");
  await db.run("DELETE FROM tag WHERE tag_id IN (9001, 9002)");
  await db.run("DELETE FROM catalog_eav_attribute WHERE attribute_id IN (SELECT attribute_id FROM eav_attribute WHERE attribute_code LIKE 'parity_%')");
  await db.run("DELETE FROM eav_attribute WHERE attribute_code LIKE 'parity_%'");
  const note = added.get(db.name);
  if (note) {
    for (const id of note.attrs) await db.run("DELETE FROM eav_attribute WHERE attribute_id = ?", [id]);
    for (const id of note.types) await db.run("DELETE FROM eav_entity_type WHERE entity_type_id = ?", [id]);
  }
}

async function seed(db: Db) {
  const note = { types: [] as number[], attrs: [] as number[] };
  added.set(db.name, note);
  const productType = await ensureType(db, "catalog_product", note);
  const categoryType = await ensureType(db, "catalog_category", note);
  // An attribute the database already has (the catalogue test keeps name and is_active) is reused and not removed later.
  const attr = async (typeId: number, code: string, label: string, input: string, backend: string) => {
    const [existing] = await db.run<{ attribute_id: number }>("SELECT attribute_id FROM eav_attribute WHERE entity_type_id = ? AND attribute_code = ?", [typeId, code]);
    if (existing) return Number(existing.attribute_id);
    const id = await insertId(db, "INSERT INTO eav_attribute (entity_type_id, attribute_code, frontend_label, frontend_input, backend_type) VALUES (?, ?, ?, ?, ?)",
      [typeId, code, label, input, backend], "attribute_id");
    note.attrs.push(id);
    return id;
  };
  const a1 = await attr(productType, "parity_attr_a", "Parity Attr A", "text", "varchar");
  const a2 = await attr(productType, "parity_attr_b", "Parity Attr B", "select", "int");
  const a3 = await attr(productType, "parity_hidden", "Parity Hidden", "text", "varchar");

  await db.run("INSERT INTO catalog_eav_attribute (attribute_id, is_global, is_visible, is_visible_on_front, is_searchable, is_filterable, is_comparable) VALUES (?, 1, 1, 1, 0, 1, 0)", [a1]);
  await db.run("INSERT INTO catalog_eav_attribute (attribute_id, is_global, is_visible, is_visible_on_front, is_searchable, is_filterable, is_comparable) VALUES (?, 2, 1, 0, 1, 0, 1)", [a2]);
  await db.run("INSERT INTO catalog_eav_attribute (attribute_id, is_global, is_visible, is_visible_on_front, is_searchable, is_filterable, is_comparable) VALUES (?, 0, 0, 0, 0, 0, 0)", [a3]);
  const nameAttr = await attr(categoryType, "name", "Name", "text", "varchar");
  const activeAttr = await attr(categoryType, "is_active", "Active", "select", "int");

  const cats: [number, number, number, number, string, number, number][] = [
    // id, parent, level, position, name, active, children
    [9001, 0, 0, 0, "Root", 1, 2],
    [9002, 9001, 1, 1, "Parity Cat A", 1, 1],
    [9003, 9002, 2, 1, "Parity Sub", 1, 0],
    [9004, 9001, 1, 2, "Parity Cat B", 0, 0],
  ];
  for (const [id, parent, level, position, name, active, children] of cats) {
    await db.run(
      "INSERT INTO catalog_category_entity (entity_id, entity_type_id, attribute_set_id, parent_id, path, position, level, children_count, created_at, updated_at) VALUES (?, ?, 0, ?, ?, ?, ?, ?, NOW(), NOW())",
      [id, categoryType, parent, `1/9001/${id}`, position, level, children]);
    await db.run("INSERT INTO catalog_category_entity_varchar (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)", [categoryType, nameAttr, id, name]);
    await db.run("INSERT INTO catalog_category_entity_int (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)", [categoryType, activeAttr, id, active]);
  }
  await db.run("INSERT INTO catalog_category_product (category_id, product_id, position) VALUES (9002, 880960, 1), (9002, 880961, 2)");
  await db.run("INSERT INTO tag (tag_id, name, status) VALUES (9001, 'Parity Funding', 1), (9002, 'Parity Pending', 0)");
  await db.run("INSERT INTO tag_relation (tag_relation_id, tag_id, product_id, store_id, active) VALUES (9001, 9001, 880960, 1, 1)");
  await db.run("INSERT INTO tag_relation (tag_relation_id, tag_id, product_id, store_id, active) VALUES (9002, 9001, 880961, 1, 1)");
}

// Attribute IDs are assigned by each database, so they are replaced before comparing.
const noIds = <T extends { rows: { id: number }[] }>(list: T): T => ({ ...list, rows: list.rows.map((r) => ({ ...r, id: 0 })) });

async function run(lib: "my" | "pg") {
  const l = lib === "my"
    ? { listFundingTags: my.listFundingTags, listAttributes: my.listAttributes, listCategoryTree: my.listCategoryTree }
    : { listFundingTags: pgm.listFundingTagsPg, listAttributes: pgm.listAttributesPg, listCategoryTree: pgm.listCategoryTreePg };
  return {
    "tags, search": await l.listFundingTags({ q: "parity" }),
    "tags, all": await l.listFundingTags({}),
    "attributes, search": noIds(await l.listAttributes({ q: "parity" })),
    "attributes, all": noIds(await l.listAttributes({})),
    "categories": await l.listCategoryTree(),
  };
}

function firstDiff(a: any, b: any, path = ""): string | null {
  if (JSON.stringify(a) === JSON.stringify(b)) return null;
  if (a && b && typeof a === "object" && typeof b === "object") {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const d = firstDiff(a[k], b[k], `${path}.${k}`);
      if (d) return d;
    }
  }
  return `${path}: mysql=${JSON.stringify(a)} postgres=${JSON.stringify(b)}`;
}

async function main() {
  let failures = 0;
  await clean(mysql);
  await clean(postgres);
  await seed(mysql);
  await seed(postgres);
  try {
    const mine = await run("my");
    const theirs = await run("pg");
    for (const key of Object.keys(mine)) {
      const d = firstDiff((mine as any)[key], (theirs as any)[key]);
      if (d) { failures++; console.log(`DIFF ${key}: ${d.slice(0, 400)}`); }
    }
    console.log(`compared ${Object.keys(mine).length} lists, ${failures} difference(s)`);
    console.log("postgres categories:", JSON.stringify(theirs.categories));
  } finally {
    await clean(mysql);
    await clean(postgres);
  }
  process.exit(failures ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(2); });
