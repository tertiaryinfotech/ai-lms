// Parity check: the read-only System pages (src/systemTools.ts, MySQL) against the PostgreSQL port (src/pg/systemToolsPg.ts).
// The same fixture goes into the MySQL dev database and the local PostgreSQL database. Both copies of these tables are
// empty at the start, so every list is compared in full. Fixture IDs: website/group/store 9001-9002, statuses
// parity_*, template 9001-9002, indexers 9001-9002, rates SGD->USD/MYR, currency config under default scope. All removed
// before and after the run.
//   node --env-file=.env --import tsx scripts/pg/parity-system-tools.mts
import { q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import * as my from "../../src/systemTools.js";
import * as pgm from "../../src/pg/systemToolsPg.js";

type Db = { name: string; run: <T = any>(sql: string, params?: unknown[]) => Promise<T[]> };
const mysql: Db = { name: "mysql", run: (sql, params) => q(sql, params) };
const postgres: Db = { name: "postgres", run: (sql, params) => pq(sql, params) };

const SYMBOLS = 'a:2:{s:3:"SGD";s:2:"S$";s:3:"USD";s:3:"US$";}';

async function clean(db: Db) {
  await db.run("DELETE FROM core_store WHERE store_id IN (9001, 9002)");
  await db.run("DELETE FROM core_store_group WHERE group_id = 9001");
  await db.run("DELETE FROM core_website WHERE website_id = 9001");
  await db.run("DELETE FROM sales_order_status_state WHERE status LIKE 'parity_%'");
  await db.run("DELETE FROM sales_order_status WHERE status LIKE 'parity_%'");
  await db.run("DELETE FROM core_email_template WHERE template_id IN (9001, 9002)");
  await db.run("DELETE FROM directory_currency_rate WHERE currency_from = 'SGD' AND currency_to IN ('USD', 'MYR')");
  await db.run("DELETE FROM core_config_data WHERE scope = 'default' AND scope_id = 0 AND path LIKE 'currency/options/%'");
  await db.run("DELETE FROM index_process WHERE process_id IN (9001, 9002)");
}

async function seed(db: Db) {
  await clean(db);
  await db.run("INSERT INTO core_website (website_id, code, name, sort_order, default_group_id, is_default) VALUES (9001, 'parity_web', 'Parity Website', 1, 9001, 0)");
  await db.run("INSERT INTO core_store_group (group_id, website_id, name, root_category_id, default_store_id) VALUES (9001, 9001, 'Parity Group', 2, 9001)");
  await db.run("INSERT INTO core_store (store_id, code, website_id, group_id, name, sort_order, is_active) VALUES (9001, 'parity_store', 9001, 9001, 'Parity Store', 1, 1)");
  await db.run("INSERT INTO core_store (store_id, code, website_id, group_id, name, sort_order, is_active) VALUES (9002, 'parity_off', 9001, 9001, 'Parity Off', 2, 0)");
  await db.run("INSERT INTO sales_order_status (status, label) VALUES ('parity_new', 'Parity New'), ('parity_hold', 'Parity Hold')");
  await db.run("INSERT INTO sales_order_status_state (status, state, is_default) VALUES ('parity_new', 'new', 1), ('parity_new', 'processing', 0), ('parity_hold', 'holded', 1)");
  await db.run("INSERT INTO core_email_template (template_id, template_code, template_text, template_subject, template_type, added_at, modified_at) VALUES (9001, 'Parity Welcome', '<p>hi</p>', 'Parity subject', 2, '2026-12-08 09:00:00', '2026-12-08 09:30:00')");
  await db.run("INSERT INTO core_email_template (template_id, template_code, template_text, template_subject, template_type, added_at, modified_at) VALUES (9002, 'Parity Plain', 'hello', '', 1, '2026-12-09 08:00:00', '2026-12-09 08:00:00')");
  await db.run("INSERT INTO directory_currency_rate (currency_from, currency_to, rate) VALUES ('SGD', 'USD', 0.7400), ('SGD', 'MYR', 3.3000)");
  await db.run("INSERT INTO core_config_data (scope, scope_id, path, value) VALUES ('default', 0, 'currency/options/base', 'SGD'), ('default', 0, 'currency/options/allow', 'SGD,USD'), ('default', 0, 'currency/options/customsymbol', ?)", [SYMBOLS]);
  await db.run("INSERT INTO index_process (process_id, indexer_code, mode, status, ended_at) VALUES (9001, 'parity_indexer', 'real_time', 'require_reindex', '2026-12-10 10:00:00')");
  await db.run("INSERT INTO index_process (process_id, indexer_code, mode, status, ended_at) VALUES (9002, 'parity_other', 'manual', 'pending', NULL)");
}

async function run(lib: "my" | "pg") {
  const l = lib === "my"
    ? { listStores: my.listStores, listOrderStatuses: my.listOrderStatuses, listEmailTemplates: my.listEmailTemplates,
        currencyRates: my.currencyRates, listIndexers: my.listIndexers, currencySymbols: my.currencySymbols }
    : { listStores: pgm.listStoresPg, listOrderStatuses: pgm.listOrderStatusesPg, listEmailTemplates: pgm.listEmailTemplatesPg,
        currencyRates: pgm.currencyRatesPg, listIndexers: pgm.listIndexersPg, currencySymbols: pgm.currencySymbolsPg };
  return {
    stores: await l.listStores(),
    statuses: await l.listOrderStatuses(),
    templates: await l.listEmailTemplates({ page: 1 }),
    templatesSearch: await l.listEmailTemplates({ q: "parity" }),
    rates: await l.currencyRates(),
    indexers: await l.listIndexers(),
    symbols: await l.currencySymbols(),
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
    console.log("postgres symbols:", JSON.stringify(theirs.symbols), "rates:", JSON.stringify(theirs.rates.rates));
  } finally {
    await clean(mysql);
    await clean(postgres);
  }
  process.exit(failures ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(2); });
