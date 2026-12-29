// Parity check for the Registrations read paths: three fixture orders are written to the MySQL dev database and to
// the local PostgreSQL database, then src/registrations.ts and src/pg/registrationsPg.ts are run on each and
// compared. Fixture increment IDs start with PARR and entity IDs are 880001-880003; all are removed afterwards.
//   node --env-file=.env --import tsx scripts/pg/parity-registrations.mts
import { q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import * as my from "../../src/registrations.js";
import * as pgm from "../../src/pg/registrationsPg.js";
import * as my2 from "../../src/registrations.js";
import * as pgw from "../../src/pg/registrationsWritesPg.js";

type Db = { name: string; run: (sql: string, params?: unknown[]) => Promise<unknown> };
const mysql: Db = { name: "mysql", run: (s, p) => q(s, p) };
const postgres: Db = { name: "postgres", run: (s, p) => pq(s, p) };

const ORDERS = [880001, 880002, 880003];

// PHP-serialised options as Magento stores them: a course date and time, as the registration page writes them.
const options = (date: string, time: string) =>
  `a:1:{s:7:"options";a:2:{i:0;a:2:{s:5:"label";s:11:"Course Date";s:5:"value";s:${date.length}:"${date}";}` +
  `i:1;a:2:{s:5:"label";s:11:"Course Time";s:5:"value";s:${time.length}:"${time}";}}}`;

async function clean(db: Db) {
  const ids = ORDERS.join(",");
  await db.run(`DELETE FROM sales_flat_order_status_history WHERE parent_id IN (${ids})`);
  await db.run(`DELETE FROM sales_flat_order_payment WHERE parent_id IN (${ids})`);
  await db.run(`DELETE FROM sales_flat_order_item WHERE order_id IN (${ids})`);
  await db.run(`DELETE FROM sales_flat_order_address WHERE parent_id IN (${ids})`);
  await db.run(`DELETE FROM sales_flat_order WHERE entity_id IN (${ids})`);
}

async function seed(db: Db) {
  await clean(db);
  const orders: [number, string, string, string, number][] = [
    [880001, "PARR0001", "pending", "ana@parity.test", 350],
    [880002, "PARR0002", "processing", "ben@parity.test", 0],
    [880003, "PARR0003", "pending", "cho@parity.test", 120],
  ];
  for (const [id, inc, status, email, total] of orders) {
    await db.run(
      `INSERT INTO sales_flat_order (entity_id, increment_id, status, state, customer_email, grand_total, billing_address_id, created_at, updated_at)
       VALUES (?, ?, ?, 'new', ?, ?, ?, '2026-12-20 10:30:00', '2026-12-20 10:30:00')`,
      [id, inc, status, email, total, id],
    );
    await db.run(
      `INSERT INTO sales_flat_order_address (entity_id, parent_id, address_type, firstname, lastname, telephone, company)
       VALUES (?, ?, 'billing', ?, ?, '91234567', ?)`,
      [id, id, id === 880002 ? "Ben" : "Parity", id === 880002 ? "Ng" : `Learner${id}`, id === 880003 ? "Parity Co" : ""],
    );
    await db.run(
      `INSERT INTO sales_flat_order_payment (entity_id, parent_id, method) VALUES (?, ?, ?)`,
      [id, id, id === 880003 ? "invoicing" : "hitpay"],
    );
    await db.run(
      `INSERT INTO sales_flat_order_status_history (entity_id, parent_id, status, comment, created_at)
       VALUES (?, ?, ?, 'parity note', '2026-12-20 11:00:00')`,
      [id, id, status],
    );
  }
  // Items: order 880001 has two course lines (the list shows "+1 more"); the others have one line each.
  const items: [number, number, string, string, string, string][] = [
    [880001, 880001, "C990001", "Parity Course A", "2027-02-01", "09:00"],
    [880002, 880001, "C990002", "Parity Course B", "2027-03-01", "13:00"],
    [880003, 880002, "C990003", "Parity Course C", "2027-04-10", "09:00"],
    [880004, 880003, "TGS-990004", "Parity Funded Course", "2027-05-05", "18:30"],
  ];
  for (const [item, order, sku, name, date, time] of items) {
    await db.run(
      `INSERT INTO sales_flat_order_item (item_id, order_id, parent_item_id, sku, name, qty_ordered, price, row_total, product_options, updated_at)
       VALUES (?, ?, NULL, ?, ?, 1, 100, 100, ?, '2026-12-20 10:30:00')`,
      [item, order, sku, name, options(date, time)],
    );
  }
}

async function main() {
  await seed(mysql);
  await seed(postgres);
  let failures = 0;
  try {
    const lists: [string, { q?: string; status?: string; page?: number }][] = [
      ["q=PARR", { q: "PARR" }],
      ["q=PARR pending", { q: "PARR", status: "pending" }],
      ["q=parity learner (name and email, case-insensitive)", { q: "parity" }],
      ["q=PARR page 9 (clamped)", { q: "PARR", page: 9 }],
      ["q=no-such-order", { q: "zzz-no-such-order" }],
    ];
    for (const [label, opts] of lists) {
      const a = JSON.stringify(await my.listRegistrations(opts));
      const b = JSON.stringify(await pgm.listRegistrations(opts));
      if (a !== b) {
        failures++;
        console.log(`DIFF list ${label}\n  mysql:    ${a.slice(0, 400)}\n  postgres: ${b.slice(0, 400)}`);
      } else {
        console.log(`same list ${label}: ${a.slice(0, 110)}`);
      }
    }
    for (const id of ORDERS) {
      const a = JSON.stringify(await my.registrationDetail(id));
      const b = JSON.stringify(await pgm.registrationDetail(id));
      if (a !== b) {
        failures++;
        console.log(`DIFF detail ${id}\n  mysql:    ${a.slice(0, 400)}\n  postgres: ${b.slice(0, 400)}`);
      } else {
        console.log(`same detail ${id}: courseDate=${(JSON.parse(a) as any).courseDate} courseTime=${(JSON.parse(a) as any).courseTime} items=${(JSON.parse(a) as any).items.length}`);
      }
    }
    // Status change: the same calls on both sides, then the order row and its history must match.
    const writes: [string, number, string][] = [
      ["pending to processing", 880001, "processing"],
      ["same status again (400)", 880001, "processing"],
      ["code not changeable (422)", 880001, "complete"],
      ["processing back to pending", 880002, "pending"],
      ["missing order (404)", 999999, "processing"],
    ];
    for (const [label, id, code] of writes) {
      const run = async (lib: "my" | "pg") => {
        try {
          if (lib === "my") await my2.changeRegistrationStatus(id, code, "parity"); else await pgw.changeRegistrationStatus(id, code, "parity");
          return "ok";
        } catch (err) {
          const e = err as { status?: number; message?: string };
          return `${e.status ?? "crash"}: ${e.message ?? String(err)}`;
        }
      };
      const ra = await run("my");
      const rb = await run("pg");
      if (ra !== rb) { failures++; console.log(`DIFF write ${label}: mysql=${ra} postgres=${rb}`); continue; }
      console.log(`same write ${label}: ${ra}`);
    }
    type Rows = (sql: string, params?: unknown[]) => Promise<any[]>;
    const state = async (rows: Rows) => ({
      orders: await rows(`SELECT entity_id, status, state FROM sales_flat_order WHERE entity_id IN (880001,880002,880003) ORDER BY entity_id`),
      history: (await rows(`SELECT parent_id, status, comment, is_customer_notified, is_visible_on_front, entity_name FROM sales_flat_order_status_history WHERE parent_id IN (880001,880002,880003)`)).sort((x, y) => `${x.parent_id}|${x.status}|${x.comment}`.localeCompare(`${y.parent_id}|${y.status}|${y.comment}`)),
      // Row IDs are not compared: PostgreSQL's identity sequence does not move past explicitly loaded IDs (see memory).
    });
    const [sa, sb] = [await state((a, b) => q(a, b)), await state((a, b) => pq(a, b))];
    if (JSON.stringify(sa) !== JSON.stringify(sb)) {
      failures++;
      console.log(`DIFF order state after writes\n  mysql:    ${JSON.stringify(sa).slice(0, 500)}\n  postgres: ${JSON.stringify(sb).slice(0, 500)}`);
    } else {
      console.log(`same order state after writes: ${JSON.stringify(sa.orders)} history rows=${(sa.history as any[]).length}`);
    }
    const missing = JSON.stringify(await pgm.registrationDetail(999999));
    console.log(`missing order -> ${missing} (mysql ${JSON.stringify(await my.registrationDetail(999999))})`);
  } finally {
    await clean(mysql);
    await clean(postgres);
  }
  console.log(failures ? `${failures} difference(s)` : "parity OK");
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
