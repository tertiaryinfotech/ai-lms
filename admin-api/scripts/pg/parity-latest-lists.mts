// Parity check: the two "Latest" cards of the Marketing Dashboard (src/latestLists.ts, MySQL) against
// src/pg/latestListsPg.ts. Fixture: a funded order (880970), a cancelled order that must be left out (880971), a non-WSQ
// order (880972), and two search terms with and without results. Filters, the type split and the count are compared.
// Fixture rows are removed in a finally block that also runs when seeding fails.
//   node --env-file=.env --import tsx scripts/pg/parity-latest-lists.mts
import { q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import * as my from "../../src/latestLists.js";
import { latestSignupsPg, latestSearchesPg } from "../../src/pg/latestListsPg.js";

type Db = { name: string; run: <T = any>(sql: string, params?: unknown[]) => Promise<T[]> };
const mysql: Db = { name: "mysql", run: (sql, params) => q(sql, params) };
const postgres: Db = { name: "postgres", run: (sql, params) => pq(sql, params) };

async function clean(db: Db) {
  await db.run("DELETE FROM sales_flat_order_item WHERE item_id IN (880970, 880971, 880972)");
  await db.run("DELETE FROM sales_flat_order WHERE entity_id IN (880970, 880971, 880972)");
  await db.run("DELETE FROM catalogsearch_query WHERE query_id IN (880970, 880971)");
}

async function seed(db: Db) {
  await db.run(
    `INSERT INTO sales_flat_order (entity_id, state, created_at, increment_id, customer_email, customer_firstname, customer_lastname) VALUES
       (880970, 'processing', '2026-12-20 10:00:00', 'PARL880970', 'ann@parity.test', 'Ann', 'Tan'),
       (880971, 'canceled', '2026-12-21 10:00:00', 'PARL880971', 'gone@parity.test', 'Gone', 'Order'),
       (880972, 'processing', '2026-12-22 10:00:00', 'PARL880972', '', NULL, NULL)`);
  await db.run(
    `INSERT INTO sales_flat_order_item (item_id, order_id, product_id, parent_item_id, sku, name, updated_at, created_at) VALUES
       (880970, 880970, 880970, NULL, 'TGS-880970', 'Parity Funded', NOW(), NOW()),
       (880971, 880971, 880971, NULL, 'TGS-880971', 'Parity Cancelled', NOW(), NOW()),
       (880972, 880972, 880972, NULL, 'C880972', 'Parity Non-WSQ', NOW(), NOW())`);
  await db.run(
    `INSERT INTO catalogsearch_query (query_id, query_text, num_results, popularity, updated_at) VALUES
       (880970, 'parity one', 3, 5, '2026-12-21 08:00:00'), (880971, 'parity two', 0, 2, '2026-12-22 08:00:00')`);
}

async function run(lib: "my" | "pg") {
  const s = lib === "my"
    ? { signups: my.latestSignups, searches: my.latestSearches }
    : { signups: latestSignupsPg, searches: latestSearchesPg };
  return {
    "signups, all": await s.signups({ type: "all", n: 20 }),
    "signups, funded": await s.signups({ type: "funded", n: 20 }),
    "signups, non-WSQ": await s.signups({ type: "nonwsq", n: 20 }),
    "signups, count 1": await s.signups({ type: "all", n: 1 }),
    "searches, all": await s.searches({ filter: "all", n: 20 }),
    "searches, hits": await s.searches({ filter: "hit", n: 20 }),
    "searches, zero": await s.searches({ filter: "zero", n: 20 }),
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
    console.log(`compared ${steps} lists, ${failures} difference(s)`);
    console.log("postgres signups, all:", JSON.stringify(theirs["signups, all"]));
  } finally {
    await clean(mysql);
    await clean(postgres);
  }
  process.exit(failures ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(2); });
