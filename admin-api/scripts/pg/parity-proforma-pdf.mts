// Parity check: the pro forma PDF's data source. The MySQL source (mysqlSource in src/proformaPdf.ts) and the PostgreSQL
// source (src/pg/proformaPdfPg.ts) read the same fixture: a self-sponsored order 880970 with a billing address and a
// course item carrying a Course Date and a Sponsorship option, an employer-sponsored order 880971, and the address
// config. The order data, the config values and the PDF outcome are compared (PDF bytes are not: they carry a timestamp).
// Fixture rows are removed in a finally block that also runs when seeding fails.
//   node --env-file=.env --import tsx scripts/pg/parity-proforma-pdf.mts
import { q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import { mysqlSource, proformaPdf, type ProformaSource } from "../../src/proformaPdf.js";
import { pgSource } from "../../src/pg/proformaPdfPg.js";

type Db = { name: string; run: <T = any>(sql: string, params?: unknown[]) => Promise<T[]> };
const mysql: Db = { name: "mysql", run: (sql, params) => q(sql, params) };
const postgres: Db = { name: "postgres", run: (sql, params) => pq(sql, params) };

const SELF = 'a:1:{s:7:"options";a:2:{i:0;a:2:{s:5:"label";s:11:"Course Date";s:5:"value";s:10:"2027-01-10";}i:1;a:2:{s:5:"label";s:11:"Sponsorship";s:5:"value";s:4:"Self";}}}';
const EMPLOYER = 'a:1:{s:7:"options";a:1:{i:0;a:2:{s:5:"label";s:11:"Sponsorship";s:5:"value";s:8:"Employer";}}}';

async function clean(db: Db) {
  await db.run("DELETE FROM sales_flat_order_item WHERE item_id IN (880970, 880971)");
  await db.run("DELETE FROM sales_flat_order WHERE entity_id IN (880970, 880971)");
  await db.run("DELETE FROM sales_flat_order_address WHERE entity_id = 880970");
  await db.run("DELETE FROM core_config_data WHERE scope = 'default' AND scope_id = 0 AND path = 'sales/identity/address'");
}

async function seed(db: Db) {
  await db.run(
    `INSERT INTO sales_flat_order_address (entity_id, firstname, lastname) VALUES (880970, 'Bill', 'Payer')`);
  await db.run(
    `INSERT INTO sales_flat_order (entity_id, increment_id, created_at, customer_firstname, customer_lastname, billing_address_id, order_currency_code, grand_total, tax_amount, state)
     VALUES (880970, 'PARQ880970', '2026-12-14 06:00:00', 'Ann', 'Tan', 880970, 'SGD', 500, 0, 'processing'),
            (880971, 'PARQ880971', '2026-12-14 07:00:00', 'Guest', 'Person', NULL, 'SGD', 300, 0, 'processing')`);
  await db.run(
    `INSERT INTO sales_flat_order_item (item_id, order_id, parent_item_id, sku, name, qty_ordered, row_total, discount_amount, tax_amount, product_options, updated_at, created_at) VALUES
       (880970, 880970, NULL, 'C880970', 'Parity PDF Course', 1, 500, 0, 0, ?, NOW(), NOW()),
       (880971, 880971, NULL, 'C880971', 'Parity Company Course', 1, 300, 0, 0, ?, NOW(), NOW())`, [SELF, EMPLOYER]);
  await db.run("INSERT INTO core_config_data (scope, scope_id, path, value) VALUES ('default', 0, 'sales/identity/address', 'Parity Street<br>Singapore 000000')");
}

function summary(src: ProformaSource) {
  return Promise.all([
    src.loadOrder(880970),
    src.loadOrder(880971),
    src.loadOrder(880999),
    src.storeConfig("sales/identity/address"),
    src.storeConfig("sales/identity/logo"),
    proformaPdf(880970, src).then((r) => ({ status: r.status })),
    proformaPdf(880971, src).then((r) => ({ status: r.status })),
    proformaPdf(880999, src).then((r) => ({ status: r.status })),
  ]).then(([self, company, missing, address, logo, pdfSelf, pdfCompany, pdfMissing]) => ({
    self, company, missing, address, logo, pdfSelf, pdfCompany, pdfMissing,
  }));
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
  let steps = 0;
  try {
    await clean(mysql);
    await clean(postgres);
    await seed(mysql);
    await seed(postgres);
    const mine = await summary(mysqlSource);
    const theirs = await summary(pgSource);
    steps = Object.keys(mine).length;
    for (const key of Object.keys(mine)) {
      const d = firstDiff((mine as any)[key], (theirs as any)[key]);
      if (d) { failures++; console.log(`DIFF ${key}: ${d.slice(0, 400)}`); }
    }
    console.log(`compared ${steps} results, ${failures} difference(s)`);
    console.log("postgres self-sponsored order:", JSON.stringify(theirs.self));
  } finally {
    await clean(mysql);
    await clean(postgres);
  }
  process.exit(failures ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(2); });
