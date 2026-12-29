// Parity check: the Affiliate Marketing list (src/affiliates.ts, MySQL) against src/pg/affiliatesPg.ts (PostgreSQL).
// The affiliate and referral tables are empty in both dev copies, so the fixture is the whole table: three affiliates
// (active with attended, paid and pending referrals; inactive with one attended; active with none) and their referrals.
// Rows are compared without database ids (affiliates are matched by code). Both tables are checked empty again after.
//   node --env-file=.env --import tsx scripts/pg/parity-affiliates.mts
import { pool, q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import { listAffiliates } from "../../src/affiliates.js";
import { listAffiliatesPg } from "../../src/pg/affiliatesPg.js";

type Db = { name: string; run: (sql: string, params?: unknown[]) => Promise<any[]>; insert: (sql: string, params: unknown[], pk: string) => Promise<number> };
const mysql: Db = {
  name: "mysql",
  run: (sql, params) => q(sql, params),
  insert: async (sql, params) => Number((await pool.query<any>(sql, params))[0].insertId),
};
const postgres: Db = {
  name: "postgres",
  run: (sql, params) => pq(sql, params),
  insert: async (sql, params, pk) => Number((await pq<any>(`${sql} RETURNING ${pk}`, params))[0][pk]),
};

const CODES = ["parity-aff-a", "parity-aff-b", "parity-aff-c"];

async function clean(db: Db) {
  await db.run("DELETE FROM mmd_affiliate_referral WHERE affiliate_id IN (SELECT affiliate_id FROM mmd_affiliate WHERE code LIKE 'parity-aff-%')");
  await db.run("DELETE FROM mmd_affiliate WHERE code LIKE 'parity-aff-%'");
}

async function seed(db: Db) {
  const aff = (code: string, name: string, active: number, clicks: number, commission: number, created: string) => db.insert(
    `INSERT INTO mmd_affiliate (code, name, email, phone, commission_amount, is_active, clicks, login_code_attempts, created_at, updated_at)
     VALUES (?, ?, ?, '+65 6000 0000', ?, ?, ?, 0, ?, ?)`,
    [code, name, `${code}@parity.test`, commission, active, clicks, created, created], "affiliate_id");
  const a = await aff("parity-aff-a", "Parity Alpha", 1, 14, 50, "2026-12-01 09:00:00");
  const b = await aff("parity-aff-b", "Parity Beta", 0, 3, 40, "2026-12-05 09:00:00");
  await aff("parity-aff-c", "Parity Gamma", 1, 0, 60, "2026-12-10 09:00:00");
  const ref = (affiliate: number, order: number, status: string, amount: number) => db.run(
    `INSERT INTO mmd_affiliate_referral (affiliate_id, order_id, order_item_id, status, commission_amount, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, '2026-12-12 09:00:00', '2026-12-12 09:00:00')`,
    [affiliate, order, order, status, amount]);
  await ref(a, 1, "attended", 50);
  await ref(a, 2, "attended", 50);
  await ref(a, 3, "paid", 50);
  await ref(a, 4, "pending", 50);
  await ref(b, 5, "attended", 40);
}

let failures = 0;
function check(label: string, a: unknown, b: unknown) {
  const same = JSON.stringify(a) === JSON.stringify(b);
  if (!same) failures++;
  console.log(`${same ? "OK  " : "DIFF"} ${label}`);
  if (!same) { console.log("  mysql:    " + JSON.stringify(a).slice(0, 500)); console.log("  postgres: " + JSON.stringify(b).slice(0, 500)); }
}

async function main() {
  await clean(mysql);
  await clean(postgres);
  try {
    await seed(mysql);
    await seed(postgres);
    const pick = (rows: { code: string }[]) => rows.filter((r) => CODES.includes(r.code));
    const m = await listAffiliates();
    const p = await listAffiliatesPg();
    const noId = (rows: { id: number }[]) => rows.map(({ id, ...r }) => r);
    check("affiliates list (fixture rows, in list order)", noId(pick(m as any)), noId(pick(p as any)));
    const row = (await listAffiliatesPg()).find((r) => r.trackingPath === "/affiliate-parity-aff-a");
    if (!row || row.referrals !== 4 || row.attended !== 3 || row.payable !== 100 || row.paid !== 50) {
      failures++;
      console.log(`DIFF fixture totals for parity-aff-a: ${JSON.stringify(row)}`);
    }
  } finally {
    await clean(mysql);
    await clean(postgres);
  }
  for (const db of [mysql, postgres]) {
    const left = (await db.run("SELECT (SELECT COUNT(*) FROM mmd_affiliate) + (SELECT COUNT(*) FROM mmd_affiliate_referral) AS n"))[0].n;
    if (Number(left) !== 0) { failures++; console.log(`DIFF ${db.name} has ${left} rows left`); }
  }
  await pool.end();
  console.log(failures ? `${failures} difference(s)` : "parity OK");
  process.exitCode = failures ? 1 : 0;
}

main().catch(async (e) => { console.error(e); process.exitCode = 1; await pool.end(); });
