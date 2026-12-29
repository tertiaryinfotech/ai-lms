// Parity check: the read-only Sales pages (src/sales.ts, MySQL) against the PostgreSQL port (src/pg/salesPg.ts).
// The same fixture goes into the MySQL dev database and the local PostgreSQL database: one order, two invoices in the
// invoice grid and two payment transactions. The dev copies of these tables are empty, so the full lists are compared.
// Fixture IDs 880960-880961 and PARS* order numbers; removed in a finally block that also runs when seeding fails.
//   node --env-file=.env --import tsx scripts/pg/parity-sales.mts
import { q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import * as my from "../../src/sales.js";
import * as pgm from "../../src/pg/salesPg.js";

type Db = { name: string; run: <T = any>(sql: string, params?: unknown[]) => Promise<T[]> };
const mysql: Db = { name: "mysql", run: (sql, params) => q(sql, params) };
const postgres: Db = { name: "postgres", run: (sql, params) => pq(sql, params) };

async function clean(db: Db) {
  await db.run("DELETE FROM sales_payment_transaction WHERE transaction_id IN (880960, 880961)");
  await db.run("DELETE FROM sales_flat_invoice_grid WHERE entity_id IN (880960, 880961)");
  await db.run("DELETE FROM sales_flat_order WHERE entity_id = 880960");
}

async function seed(db: Db) {
  await db.run("INSERT INTO sales_flat_order (entity_id, state, created_at, increment_id) VALUES (880960, 'processing', '2026-12-11 08:00:00', 'PARS880960')");
  await db.run(
    `INSERT INTO sales_flat_invoice_grid (entity_id, order_id, increment_id, order_increment_id, billing_name, grand_total, order_currency_code, state, created_at)
     VALUES (880960, 880960, 'PARI880960', 'PARS880960', 'Parity Buyer  ', 250.50, 'SGD', 2, '2026-12-11 09:00:00'),
            (880961, 880960, 'PARI880961', 'PARS880960', NULL, 99.00, 'SGD', 1, '2026-12-11 10:00:00')`);
  await db.run(
    `INSERT INTO sales_payment_transaction (transaction_id, order_id, txn_id, parent_txn_id, txn_type, is_closed, created_at)
     VALUES (880960, 880960, 'TXN-PARITY-1', NULL, 'authorization', 0, '2026-12-11 08:30:00'),
            (880961, 880960, 'TXN-PARITY-2', 'TXN-PARITY-1', 'capture', 1, '2026-12-11 08:45:00')`);
}

async function run(lib: "my" | "pg") {
  const l = lib === "my"
    ? { listInvoices: my.listInvoices, listTransactions: my.listTransactions }
    : { listInvoices: pgm.listInvoicesPg, listTransactions: pgm.listTransactionsPg };
  return {
    "invoices, all": await l.listInvoices({}),
    "invoices, search": await l.listInvoices({ q: "parity" }),
    "invoices, number": await l.listInvoices({ q: "PARI88096" }),
    "transactions, all": await l.listTransactions({}),
    "transactions, search": await l.listTransactions({ q: "TXN-PARITY" }),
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
    console.log("postgres invoices:", JSON.stringify(theirs["invoices, all"].rows));
  } finally {
    await clean(mysql);
    await clean(postgres);
  }
  process.exit(failures ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(2); });
