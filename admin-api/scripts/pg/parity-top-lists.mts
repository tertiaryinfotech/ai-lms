// Parity check: the Marketing Dashboard ranked cards (src/topLists.ts, MySQL) against the PostgreSQL port
// (src/pg/topListsPg.ts). The same fixture goes into the MySQL dev database and the local PostgreSQL database: two
// products (880960 funded TGS-, 880961 non-WSQ), three orders (one cancelled, left out), daily views, search terms and
// their daily hits. Dates are yesterday in UTC so every period filter includes them. Fixture IDs 880960-880962 are
// removed in a finally block that also runs when seeding fails.
//   node --env-file=.env --import tsx scripts/pg/parity-top-lists.mts
import { q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import * as my from "../../src/topLists.js";
import { topListPg } from "../../src/pg/topListsPg.js";

type Db = { name: string; run: <T = any>(sql: string, params?: unknown[]) => Promise<T[]> };
const mysql: Db = { name: "mysql", run: (sql, params) => q(sql, params) };
const postgres: Db = { name: "postgres", run: (sql, params) => pq(sql, params) };

const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

async function clean(db: Db) {
  await db.run("DELETE FROM mmd_search_term_daily WHERE query_id IN (880960, 880961)");
  await db.run("DELETE FROM catalogsearch_query WHERE query_id IN (880960, 880961)");
  await db.run("DELETE FROM sales_flat_order_item WHERE item_id IN (880960, 880961, 880962)");
  await db.run("DELETE FROM sales_flat_order WHERE entity_id IN (880960, 880961)");
  await db.run("DELETE FROM report_viewed_product_aggregated_daily WHERE product_id IN (880960, 880961)");
  await db.run("DELETE FROM catalog_product_entity WHERE entity_id IN (880960, 880961)");
}

async function seed(db: Db) {
  await db.run(
    `INSERT INTO catalog_product_entity (entity_id, entity_type_id, attribute_set_id, type_id, sku, has_options, required_options, created_at, updated_at)
     VALUES (880960, 4, 4, 'simple', 'TGS-880960', 0, 0, NOW(), NOW()), (880961, 4, 4, 'simple', 'C880961', 0, 0, NOW(), NOW())`);
  await db.run(
    `INSERT INTO report_viewed_product_aggregated_daily (period, store_id, product_id, product_name, views_num) VALUES
       (?, 1, 880960, 'Parity Funded', 7), (?, 1, 880961, 'Parity Non', 3), (?, 0, 880960, 'Parity Funded', 99)`,
    [yesterday, yesterday, yesterday]);
  await db.run(
    `INSERT INTO sales_flat_order (entity_id, state, created_at, increment_id) VALUES
       (880960, 'processing', ?, 'PARO880960'), (880961, 'canceled', ?, 'PARO880961')`, [`${yesterday} 10:00:00`, `${yesterday} 11:00:00`]);
  await db.run(
    `INSERT INTO sales_flat_order_item (item_id, order_id, product_id, sku, name, qty_ordered, parent_item_id, updated_at, created_at) VALUES
       (880960, 880960, 880960, 'TGS-880960', 'Parity Funded', 2, NULL, NOW(), NOW()),
       (880961, 880960, 880961, 'C880961', 'Parity Non', 1, NULL, NOW(), NOW()),
       (880962, 880961, 880961, 'C880961', 'Parity Non', 5, NULL, NOW(), NOW())`);
  await db.run(
    `INSERT INTO catalogsearch_query (query_id, query_text, num_results, popularity) VALUES (880960, 'parity alpha', 3, 10), (880961, 'parity beta', 0, 4)`);
  await db.run(
    `INSERT INTO mmd_search_term_daily (query_id, day, hits) VALUES (880960, ?, 5), (880961, ?, 2)`, [yesterday, yesterday]);
}

async function run(lib: "my" | "pg") {
  const fetch = lib === "my"
    ? (o: any) => my.topList(o)
    : (o: any) => topListPg(o);
  const out: Record<string, unknown> = {};
  for (const key of ["views", "signups", "searches"] as const) {
    out[`${key}, 12 months`] = await fetch({ key, period: 12, n: 10 });
    out[`${key}, all time`] = await fetch({ key, period: "all", n: 10 });
  }
  out["views, funded"] = await fetch({ key: "views", period: 12, n: 10, type: "funded" });
  out["signups, non-WSQ"] = await fetch({ key: "signups", period: 12, n: 10, type: "nonwsq" });
  out["signups, funded, 1 month"] = await fetch({ key: "signups", period: 1, n: 10, type: "funded" });
  return out;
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
    const mine = await run("my");
    const theirs = await run("pg");
    steps = Object.keys(mine).length;
    for (const key of Object.keys(mine)) {
      const d = firstDiff((mine as any)[key], (theirs as any)[key]);
      if (d) { failures++; console.log(`DIFF ${key}: ${d.slice(0, 400)}`); }
    }
    console.log(`compared ${steps} cards, ${failures} difference(s)`);
    console.log("postgres views, 12 months:", JSON.stringify((theirs as any)["views, 12 months"].rows));
  } finally {
    await clean(mysql);
    await clean(postgres);
  }
  process.exit(failures ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(2); });
