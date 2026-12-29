// Parity check: the pro forma lookup by order number (src/proforma.ts, MySQL) against src/pg/proformaPg.ts.
// Fixture: a self-sponsored order PARP880960 with two course items (one with a serialised Sponsorship option, one a
// child item that must be left out), and an employer-sponsored order PARP880961. Both databases
// get the same rows; IDs 880960-880961 are removed in a finally block that also runs when seeding fails.
//   node --env-file=.env --import tsx scripts/pg/parity-proforma.mts
import { q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import { proformaByOrderNo } from "../../src/proforma.js";
import { proformaByOrderNoPg } from "../../src/pg/proformaPg.js";

type Db = { name: string; run: <T = any>(sql: string, params?: unknown[]) => Promise<T[]> };
const mysql: Db = { name: "mysql", run: (sql, params) => q(sql, params) };
const postgres: Db = { name: "postgres", run: (sql, params) => pq(sql, params) };

const SELF = 'a:1:{s:7:"options";a:1:{i:0;a:2:{s:5:"label";s:11:"Sponsorship";s:5:"value";s:4:"Self";}}}';
const EMPLOYER = 'a:1:{s:7:"options";a:1:{i:0;a:2:{s:5:"label";s:11:"Sponsorship";s:5:"value";s:8:"Employer";}}}';

async function clean(db: Db) {
  await db.run("DELETE FROM sales_flat_order_item WHERE item_id IN (880960, 880961, 880962, 880963)");
  await db.run("DELETE FROM sales_flat_order WHERE entity_id IN (880960, 880961)");
}

async function seed(db: Db) {
  await db.run(
    `INSERT INTO sales_flat_order (entity_id, increment_id, created_at, customer_firstname, customer_lastname, order_currency_code, grand_total, state)
     VALUES (880960, 'PARP880960', '2026-12-12 07:30:00', 'Ann', 'Tan', 'SGD', 1234.5, 'processing'),
            (880961, 'PARP880961', '2026-12-13 16:05:00', NULL, NULL, 'SGD', 80, 'processing')`);
  await db.run(
    `INSERT INTO sales_flat_order_item (item_id, order_id, parent_item_id, name, product_options, updated_at, created_at) VALUES
       (880960, 880960, NULL, 'Parity Course A', ?, NOW(), NOW()),
       (880961, 880960, 880960, 'Child to skip', NULL, NOW(), NOW()),
       (880962, 880961, NULL, 'Parity Course B', ?, NOW(), NOW())`, [SELF, EMPLOYER]);
}

async function run(lib: "my" | "pg") {
  const fetch = lib === "my" ? proformaByOrderNo : proformaByOrderNoPg;
  return {
    "order with self item": await fetch("PARP880960"),
    "blank number": await fetch("   "),
    "employer order": await fetch("PARP880961"),
    "unknown number": await fetch("PARP000000"),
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
    console.log(`compared ${steps} lookups, ${failures} difference(s)`);
    console.log("postgres result:", JSON.stringify(theirs["order with self item"]));
  } finally {
    await clean(mysql);
    await clean(postgres);
  }
  process.exit(failures ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(2); });
