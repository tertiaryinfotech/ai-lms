// Parity check: the read-only admin lists (src/adminLists.ts, MySQL) against the PostgreSQL port (src/pg/adminListsPg.ts).
// The same fixture rows (reschedule and refund requests, one CMS page, two reviews) go into the MySQL dev database and
// the local PostgreSQL database; the dev copies of these tables are empty, so the full lists are compared. Fixture rows
// use IDs 8809xx (CMS page 9991, the smallint column) and are removed before and after the run.
//   node --env-file=.env --import tsx scripts/pg/parity-admin-lists.mts
import { q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import * as my from "../../src/adminLists.js";
import * as pgm from "../../src/pg/adminListsPg.js";

type Db = { name: string; run: <T = any>(sql: string, params?: unknown[]) => Promise<T[]> };
const mysql: Db = { name: "mysql", run: (sql, params) => q(sql, params) };
const postgres: Db = { name: "postgres", run: (sql, params) => pq(sql, params) };

async function clean(db: Db) {
  await db.run("DELETE FROM mmd_reschedule_lead WHERE lead_id IN (880991, 880992)");
  await db.run("DELETE FROM mmd_refund_lead WHERE lead_id = 880991");
  await db.run("DELETE FROM cms_page WHERE page_id = 9991");
  await db.run("DELETE FROM review_detail WHERE review_id IN (880991, 880992)");
  await db.run("DELETE FROM review WHERE review_id IN (880991, 880992)");
}

async function seed(db: Db) {
  await clean(db);
  await db.run(
    `INSERT INTO mmd_reschedule_lead (lead_id, name, nric, email, telephone, course, course_code, course_start_date, next_course_start_date, is_wsq, status, lms_status, message, created_at)
     VALUES (880991, 'Parity Alpha', 'S1234567D', 'alpha@parity.test', '81234567', 'Parity Course', 'C880960', '2027-01-10', '2027-02-10', 1, 'success', 'ok', 'moved', '2026-12-01 10:30:00')`);
  await db.run(
    `INSERT INTO mmd_reschedule_lead (lead_id, name, nric, email, telephone, course, course_code, course_start_date, next_course_start_date, is_wsq, status, created_at)
     VALUES (880992, 'Parity Beta', '', 'beta@parity.test', '91234567', 'Parity Course', 'C880961', '2027-01-11', '2027-02-11', 0, 'new', '2026-12-02 09:00:00')`);
  await db.run(
    `INSERT INTO mmd_refund_lead (lead_id, name, nric, email, telephone, course, course_code, order_ref, net_amount_paid, skillsfuture_claimed, refund_amount, source, status, message, created_at)
     VALUES (880991, 'Parity Refund', 'T7654321E', 'refund@parity.test', '82345678', 'Parity Course', 'TGS-880962', '100000123', 250.00, 0, 125.50, 'class-withdrawal', 'new', 'asked', '2026-12-03 11:15:00')`);
  await db.run(
    `INSERT INTO cms_page (page_id, title, identifier, is_active, update_time) VALUES (9991, 'Parity Page', 'parity-page', 1, '2026-12-04 08:00:00')`);
  await db.run(
    `INSERT INTO review (review_id, entity_pk_value, status_id, is_featured, created_at) VALUES (880991, 880960, 1, 1, '2026-12-05 07:00:00')`);
  await db.run(
    `INSERT INTO review_detail (review_id, store_id, title, detail, nickname) VALUES (880991, 1, 'Great', 'Very good course', 'Parity Fan')`);
  await db.run(
    `INSERT INTO review (review_id, entity_pk_value, status_id, is_featured, created_at) VALUES (880992, 0, 2, 0, '2026-12-06 07:00:00')`);
}

async function run(lib: "my" | "pg") {
  const l = lib === "my"
    ? { listReschedules: my.listReschedules, listRefunds: my.listRefunds, listCmsPages: my.listCmsPages, listAllReviews: my.listAllReviews }
    : { listReschedules: pgm.listReschedulesPg, listRefunds: pgm.listRefundsPg, listCmsPages: pgm.listCmsPagesPg, listAllReviews: pgm.listAllReviewsPg };
  return {
    "reschedules, search": await l.listReschedules({ q: "parity", page: 1 }),
    "reschedules, all": await l.listReschedules({ page: 1 }),
    "refunds, search": await l.listRefunds({ q: "PARITY" }),
    "refunds, all": await l.listRefunds({}),
    "cms, search": await l.listCmsPages({ q: "parity" }),
    "cms, all": await l.listCmsPages({}),
    "reviews": await l.listAllReviews({}),
    "reviews, page 9 clamps": await l.listAllReviews({ page: 9 }),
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
    console.log("postgres reviews:", JSON.stringify(theirs["reviews"].rows));
  } finally {
    await clean(mysql);
    await clean(postgres);
  }
  process.exit(failures ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(2); });
