// Seeds the LOCAL PostgreSQL dev database with sample-only rows so the class, course, lesson and pro forma
// routes have real data to show. Sample names and example.com emails only: no real learner data.
// Hosted databases are refused unless BOTH are set on the command line (the dev project only, sample rows only):
//   SEED_TARGET=neon-dev SEED_ALLOWED_HOST=<dev project endpoint id> node --env-file=.env --import tsx scripts/pg/seed-sample-data.mts
// Without PG_URL it writes to the local dev database. Idempotent: deletes its own ids first, then inserts them again.
import { pq } from "../../src/pgdb.js";

if (process.env.PG_URL) {
  const allowed = process.env.SEED_ALLOWED_HOST ?? "";
  const host = new URL(process.env.PG_URL.replace(/^postgresql:/, "http:")).hostname;
  if (process.env.SEED_TARGET !== "neon-dev" || !allowed || !host.includes(allowed)) {
    console.error("Refused: PG_URL is set and the seed was not told it may write to this hosted database.");
    process.exit(1);
  }
  console.log("Target: hosted dev database (sample rows only).");
}

const PRODUCT = 990100;
const RUN = 990101;
const ORDER = 990201;
const ITEM = 990201;
const SELF = 'a:1:{s:7:"options";a:2:{i:0;a:2:{s:5:"label";s:11:"Course Date";s:5:"value";s:10:"2027-02-08";}i:1;a:2:{s:5:"label";s:11:"Sponsorship";s:5:"value";s:4:"Self";}}}';

async function clean() {
  await pq("DELETE FROM course_run_enrolments WHERE run_id = ?", [RUN]);
  await pq("DELETE FROM course_run_trainer_invitations WHERE run_id = ?", [RUN]);
  await pq("DELETE FROM course_runs WHERE run_id = ?", [RUN]);
  await pq("DELETE FROM sales_flat_order_item WHERE item_id = ?", [ITEM]);
  await pq("DELETE FROM sales_flat_order_address WHERE entity_id = ?", [ORDER]);
  await pq("DELETE FROM sales_flat_order WHERE entity_id = ?", [ORDER]);
  await pq("DELETE FROM mmd_lesson_quiz WHERE product_id = ?", [PRODUCT]);
  await pq("DELETE FROM catalog_product_entity_varchar WHERE entity_id = ?", [PRODUCT]);
  await pq("DELETE FROM catalog_product_entity_int WHERE entity_id = ?", [PRODUCT]);
  await pq("DELETE FROM catalog_product_entity_decimal WHERE entity_id = ?", [PRODUCT]);
  await pq("DELETE FROM catalog_product_entity_text WHERE entity_id = ?", [PRODUCT]);
  await pq("DELETE FROM catalog_product_entity WHERE entity_id = ?", [PRODUCT]);
}

async function ensureEav(): Promise<Record<string, number>> {
  const [type] = await pq<{ entity_type_id: number }>("SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'catalog_product'");
  let typeId = type?.entity_type_id;
  if (!typeId) {
    const [row] = await pq<{ entity_type_id: number }>(
      `INSERT INTO eav_entity_type (entity_type_code, entity_model, entity_table, entity_id_field)
       VALUES ('catalog_product', 'catalog/product', 'catalog/product', 'entity_id') RETURNING entity_type_id`);
    typeId = row.entity_type_id;
  }
  const attrs: [string, string][] = [["name", "varchar"], ["status", "int"], ["price", "decimal"], ["duration", "decimal"], ["software", "int"], ["level", "int"], ["description", "text"]];
  const ids: Record<string, number> = {};
  for (const [code, backend] of attrs) {
    const [hit] = await pq<{ attribute_id: number }>("SELECT attribute_id FROM eav_attribute WHERE entity_type_id = ? AND attribute_code = ?", [typeId, code]);
    if (hit) { ids[code] = hit.attribute_id; continue; }
    const [row] = await pq<{ attribute_id: number }>(
      `INSERT INTO eav_attribute (entity_type_id, attribute_code, backend_type, frontend_label) VALUES (?, ?, ?, ?) RETURNING attribute_id`,
      [typeId, code, backend, code]);
    ids[code] = row.attribute_id;
  }
  return ids;
}

async function seed(ids: Record<string, number>) {
  const typeRow = await pq<{ entity_type_id: number }>("SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'catalog_product'");
  const typeId = typeRow[0].entity_type_id;
  await pq(`INSERT INTO catalog_product_entity (entity_id, entity_type_id, attribute_set_id, type_id, sku, created_at, updated_at)
            VALUES (?, ?, 4, 'simple', 'C990100', NOW(), NOW())`, [PRODUCT, typeId]);
  await pq("INSERT INTO catalog_product_entity_varchar (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)",
    [typeId, ids.name, PRODUCT, "Sample Course for Local Checks"]);
  await pq("INSERT INTO catalog_product_entity_int (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, 1)",
    [typeId, ids.status, PRODUCT]);
  await pq("INSERT INTO catalog_product_entity_decimal (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, 500)",
    [typeId, ids.price, PRODUCT]);
  await pq("INSERT INTO catalog_product_entity_decimal (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, 15)",
    [typeId, ids.duration, PRODUCT]);
  await pq("INSERT INTO catalog_product_entity_text (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)",
    [typeId, ids.description, PRODUCT, "Sample description for local route checks. No real course content."]);

  await pq(`INSERT INTO course_runs (run_id, class_id, product_id, course_sku, course_start_date, course_end_date, course_start_time, course_end_time,
              mode_of_training, vacancy, created_at)
            VALUES (?, 'C990101', ?, 'C990100', '2027-02-08', '2027-02-09', '09:00', '18:00', 1, 'A', NOW())`, [RUN, PRODUCT]);
  for (const [i, name] of [[1, "Sample Learner One"], [2, "Sample Learner Two"]] as const) {
    await pq(`INSERT INTO course_run_enrolments (product_id, run_id, learner_email, learner_name) VALUES (?, ?, ?, ?)`,
      [PRODUCT, RUN, `sample.learner${i}@example.com`, name]);
  }

  await pq(`INSERT INTO sales_flat_order_address (entity_id, firstname, lastname) VALUES (?, 'Sample', 'Payer')`, [ORDER]);
  await pq(`INSERT INTO sales_flat_order (entity_id, increment_id, created_at, customer_firstname, customer_lastname, billing_address_id, order_currency_code, grand_total, tax_amount, state, status)
            VALUES (?, 'SAMPLE990201', '2026-12-20 06:00:00', 'Sample', 'Payer', ?, 'SGD', 500, 0, 'processing', 'processing')`, [ORDER, ORDER]);
  await pq(`INSERT INTO sales_flat_order_item (item_id, order_id, parent_item_id, sku, name, qty_ordered, row_total, discount_amount, tax_amount, product_options, updated_at, created_at)
            VALUES (?, ?, NULL, 'C990100', 'Sample Course for Local Checks', 1, 500, 0, 0, ?, NOW(), NOW())`, [ITEM, ORDER, SELF]);
  await pq("DELETE FROM core_config_data WHERE scope = 'default' AND scope_id = 0 AND path = 'sales/identity/address'");
  await pq("INSERT INTO core_config_data (scope, scope_id, path, value) VALUES ('default', 0, 'sales/identity/address', 'Sample Street<br>Singapore 000000')");
}

try {
  await clean();
  const ids = await ensureEav();
  await seed(ids);
  console.log("OK: sample product", PRODUCT, "class C990101", "order SAMPLE990201 (target:", process.env.PG_URL ? "hosted dev DB" : "local PG", ")");
} catch (err) {
  console.error("Seed failed:", err);
  process.exitCode = 1;
}
process.exit(process.exitCode ?? 0);
