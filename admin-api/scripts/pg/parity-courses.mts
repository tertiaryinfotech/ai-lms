// Parity check for the Manage Courses list: the same catalogue fixture is written to the MySQL dev database and
// to the local PostgreSQL database, then src/courses.ts (listCourses) and src/pg/coursesPg.ts are run on each.
// The dev copy has no catalogue metadata, so the catalog_product entity type and its attributes are added when
// missing and removed again afterwards, as courses.test.ts does. Fixture SKUs start with PARC.
//   node --env-file=.env --import tsx scripts/pg/parity-courses.mts
import { q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import { listCourses as myList } from "../../src/courses.js";
import { listCourses as pgList } from "../../src/pg/coursesPg.js";

type Db = {
  name: string;
  run: (sql: string, params?: unknown[]) => Promise<unknown>;
  rows: <T = any>(sql: string, params?: unknown[]) => Promise<T[]>;
};
const mysql: Db = { name: "mysql", run: (s, p) => q(s, p), rows: (s, p) => q(s, p) };
const postgres: Db = { name: "postgres", run: (s, p) => pq(s, p), rows: (s, p) => pq(s, p) };

type Added = { types: number[]; attrs: number[]; options: number[] };

async function seed(db: Db): Promise<Added> {
  const added: Added = { types: [], attrs: [], options: [] };
  // Products first (they reference the type), so the cleanup below can remove exactly what this run added.
  await db.run(`DELETE FROM catalog_product_entity_varchar WHERE entity_id IN (SELECT entity_id FROM catalog_product_entity WHERE sku LIKE 'PARC%')`);
  await db.run(`DELETE FROM catalog_product_entity_int WHERE entity_id IN (SELECT entity_id FROM catalog_product_entity WHERE sku LIKE 'PARC%')`);
  await db.run(`DELETE FROM catalog_product_entity_decimal WHERE entity_id IN (SELECT entity_id FROM catalog_product_entity WHERE sku LIKE 'PARC%')`);
  await db.run(`DELETE FROM catalog_product_entity WHERE sku LIKE 'PARC%'`);

  let [type] = await db.rows<{ entity_type_id: number }>(`SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'catalog_product'`);
  if (!type) {
    await db.run(
      `INSERT INTO eav_entity_type (entity_type_code, entity_model, attribute_model, entity_table, increment_model, entity_attribute_collection)
       VALUES ('catalog_product', 'catalog/product', 'catalog/resource_eav_attribute', 'catalog/product', '', 'catalog/product_attribute_collection')`,
    );
    [type] = await db.rows<{ entity_type_id: number }>(`SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'catalog_product'`);
    added.types.push(Number(type.entity_type_id));
  }
  const typeId = Number(type.entity_type_id);

  const have = new Set((await db.rows<{ attribute_code: string }>(`SELECT attribute_code FROM eav_attribute WHERE entity_type_id = ?`, [typeId])).map((r) => r.attribute_code));
  for (const [code, backend] of [["name", "varchar"], ["status", "int"], ["price", "decimal"], ["duration", "decimal"], ["software", "int"], ["level", "int"]] as const) {
    if (have.has(code)) continue;
    await db.run(`INSERT INTO eav_attribute (entity_type_id, attribute_code, backend_type, frontend_input) VALUES (?, ?, ?, 'text')`, [typeId, code, backend]);
    added.attrs.push(Number((await db.rows<{ attribute_id: number }>(`SELECT attribute_id FROM eav_attribute WHERE entity_type_id = ? AND attribute_code = ?`, [typeId, code]))[0].attribute_id));
  }
  const attrId = async (code: string) =>
    Number((await db.rows<{ attribute_id: number }>(`SELECT attribute_id FROM eav_attribute WHERE entity_type_id = ? AND attribute_code = ?`, [typeId, code]))[0].attribute_id);
  const [software, level] = [await attrId("software"), await attrId("level")];

  const option = async (attributeId: number, label: string) => {
    await db.run(`INSERT INTO eav_attribute_option (attribute_id, sort_order) VALUES (?, 0)`, [attributeId]);
    const [o] = await db.rows<{ option_id: number }>(`SELECT MAX(option_id) AS option_id FROM eav_attribute_option WHERE attribute_id = ?`, [attributeId]);
    const id = Number(o.option_id);
    added.options.push(id);
    await db.run(`INSERT INTO eav_attribute_option_value (option_id, store_id, value) VALUES (?, 0, ?)`, [id, label]);
    return id;
  };
  const funded = await option(software, "Funded");
  const nonfunded = await option(software, "Non-funded");
  const beginner = await option(level, "Beginner");

  const product = async (sku: string, name: string, status: number, sw: number, lv: number, price: number, duration: number) => {
    await db.run(
      `INSERT INTO catalog_product_entity (entity_type_id, attribute_set_id, type_id, sku, has_options, required_options, created_at, updated_at)
       VALUES (?, 0, 'simple', ?, 0, 0, '2026-12-01 09:00:00', '2026-12-01 09:00:00')`,
      [typeId, sku],
    );
    const id = Number((await db.rows<{ entity_id: number }>(`SELECT entity_id FROM catalog_product_entity WHERE sku = ?`, [sku]))[0].entity_id);
    const put = (table: string, attribute: number, value: unknown) =>
      db.run(`INSERT INTO ${table} (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)`, [typeId, attribute, id, value]);
    await put("catalog_product_entity_varchar", await attrId("name"), name);
    await put("catalog_product_entity_int", await attrId("status"), status);
    await put("catalog_product_entity_int", software, sw);
    await put("catalog_product_entity_int", level, lv);
    await put("catalog_product_entity_decimal", await attrId("price"), price);
    await put("catalog_product_entity_decimal", await attrId("duration"), duration);
  };
  await product("PARC01", "Parity Course Funded", 1, funded, beginner, 500, 14);
  await product("PARC02", "Parity Course Disabled", 2, nonfunded, beginner, 0, 0);
  await product("PARC03", "Parity Course Enabled Nonfunded", 1, nonfunded, beginner, 250.5, 7);
  return added;
}

async function cleanup(db: Db, added: Added) {
  await db.run(`DELETE FROM catalog_product_entity_varchar WHERE entity_id IN (SELECT entity_id FROM catalog_product_entity WHERE sku LIKE 'PARC%')`);
  await db.run(`DELETE FROM catalog_product_entity_int WHERE entity_id IN (SELECT entity_id FROM catalog_product_entity WHERE sku LIKE 'PARC%')`);
  await db.run(`DELETE FROM catalog_product_entity_decimal WHERE entity_id IN (SELECT entity_id FROM catalog_product_entity WHERE sku LIKE 'PARC%')`);
  await db.run(`DELETE FROM catalog_product_entity WHERE sku LIKE 'PARC%'`);
  for (const id of added.options) {
    await db.run(`DELETE FROM eav_attribute_option_value WHERE option_id = ?`, [id]);
    await db.run(`DELETE FROM eav_attribute_option WHERE option_id = ?`, [id]);
  }
  for (const id of added.attrs) await db.run(`DELETE FROM eav_attribute WHERE attribute_id = ?`, [id]);
  for (const id of added.types) await db.run(`DELETE FROM eav_entity_type WHERE entity_type_id = ?`, [id]);
}

// Rows without the database-specific id, so the two runs can be compared.
const shape = (list: { total: number; pages: number; page: number; rows: { sku: string }[] }) => ({
  total: list.total, pages: list.pages, page: list.page,
  rows: list.rows.map(({ ...r }: any) => { delete r.id; return r; }),
});

async function main() {
  const addedMy = await seed(mysql);
  const addedPg = await seed(postgres);
  let failures = 0;
  try {
    const cases: [string, { q?: string; status?: string; page?: number }][] = [
      ["q=PARC", { q: "PARC" }],
      ["q=PARC enabled", { q: "PARC", status: "enabled" }],
      ["q=PARC disabled", { q: "PARC", status: "disabled" }],
      ["q=parity (case-insensitive name match)", { q: "parity" }],
      ["q=PARC page 9 (clamped)", { q: "PARC", page: 9 }],
      ["q=no-such-course", { q: "zzz-no-such-course" }],
    ];
    for (const [label, opts] of cases) {
      const a = JSON.stringify(shape(await myList(opts)));
      const b = JSON.stringify(shape(await pgList(opts)));
      if (a !== b) {
        failures++;
        console.log(`DIFF ${label}\n  mysql:    ${a.slice(0, 300)}\n  postgres: ${b.slice(0, 300)}`);
      } else {
        console.log(`same ${label}: ${a.slice(0, 120)}`);
      }
    }
  } finally {
    await cleanup(mysql, addedMy);
    await cleanup(postgres, addedPg);
  }
  console.log(failures ? `${failures} difference(s)` : "parity OK");
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
