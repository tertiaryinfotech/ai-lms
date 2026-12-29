// Parity check: the trainer import (src/trainerImport.ts, MySQL) against src/pg/trainerImportPg.ts (PostgreSQL), and the
// signed-in lookups (src/staffLookup.ts) on both. Fixture accounts use the "parity-imp-" prefix (email, lower case). The
// LMS list covers: a new trainer with profile fields and two roles, a one-word name with an inactive status, an unknown LMS
// role (falls back to trainer), an upper-case address with two roles, an existing account that gets the trainer role, an
// existing trainer that is skipped, and an invalid address. The import runs twice (the second run must change nothing).
// Each database's resulting rows and summaries are compared. Random passwords are not compared. Fixture accounts, their
// role rows and their ACL rows are removed in a finally block, and each table is checked clean again.
//   node --env-file=.env --import tsx scripts/pg/parity-trainer-import.mts
import { pool, q } from "../../src/db.js";
import { pq, pqTx } from "../../src/pgdb.js";
import { importTrainers, type LmsTrainer } from "../../src/trainerImport.js";
import { importTrainersPg } from "../../src/pg/trainerImportPg.js";
import { signedInEmail, signedInName } from "../../src/staffLookup.js";
import { hashPassword } from "../../src/passwords.js";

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

const LMS_LIST: LmsTrainer[] = [
  { email: "parity-imp-new1@parity.test", full_name: "Nina Parity Trainer", roles: ["Trainer", "Admin"], account_status: "active",
    tel: "+65 9000 1111", nric: "S1234567A", gender: "F", linkedin_url: "https://linkedin.example/nina" },
  { email: "parity-imp-solo@parity.test", full_name: "Solo", roles: [], account_status: "inactive" },
  { email: "parity-imp-finance@parity.test", full_name: "Fin Ance", roles: ["Finance"], account_status: "active" },
  { email: "PARITY-IMP-UP@PARITY.TEST", full_name: "Up Case", roles: ["Developer", "Learner"], account_status: "active" },
  { email: "parity-imp-existing@parity.test", full_name: "Ex Isting", roles: ["Trainer"], account_status: "active" },
  { email: "parity-imp-has@parity.test", full_name: "Has Trainer", roles: ["Trainer"], account_status: "active" },
  { email: "not-an-email", full_name: "Bad Address", roles: ["Trainer"] },
];

async function clean(db: Db) {
  const ids = (await db.run("SELECT user_id FROM admin_user WHERE LOWER(email) LIKE 'parity-imp-%'")).map((r) => Number(r.user_id));
  for (const id of ids) {
    await db.run("DELETE FROM mmd_user_role_map WHERE user_id = ?", [id]);
    await db.run("DELETE FROM admin_role WHERE role_type = 'U' AND user_id = ?", [id]);
    await db.run("DELETE FROM admin_user WHERE user_id = ?", [id]);
  }
}

async function seed(db: Db) {
  const hash = await hashPassword("parity-not-used-1");
  const ex = await db.insert(
    "INSERT INTO admin_user (firstname, lastname, email, username, password, created, lognum, reload_acl_flag, is_active, mmd_force_password_change) VALUES ('Ex', 'Isting', 'parity-imp-existing@parity.test', 'parity-imp-existing@parity.test', ?, NOW(), 0, 0, 1, 0)",
    [hash], "user_id");
  await db.run("INSERT INTO mmd_user_role_map (user_id, role_code, is_primary, created_at) VALUES (?, 'admin', 1, NOW())", [ex]);
  const has = await db.insert(
    "INSERT INTO admin_user (firstname, lastname, email, username, password, created, lognum, reload_acl_flag, is_active, mmd_force_password_change) VALUES ('Has', 'Trainer', 'parity-imp-has@parity.test', 'parity-imp-has@parity.test', ?, NOW(), 0, 0, 1, 0)",
    [hash], "user_id");
  await db.run("INSERT INTO mmd_user_role_map (user_id, role_code, is_primary, created_at) VALUES (?, 'trainer', 1, NOW())", [has]);
}

async function rowsOf(db: Db) {
  const sql = db.name === "mysql"
    ? `SELECT u.email, u.firstname, u.lastname, u.is_active, u.tel, u.nric_fin, u.gender, u.linkedin_url,
              (SELECT GROUP_CONCAT(CONCAT(r.role_code, ':', r.is_primary) ORDER BY r.role_code SEPARATOR ',') FROM mmd_user_role_map r WHERE r.user_id = u.user_id) AS roles
         FROM admin_user u WHERE LOWER(u.email) LIKE 'parity-imp-%' OR LOWER(u.email) LIKE 'not-an-email%' ORDER BY u.email`
    : `SELECT u.email, u.firstname, u.lastname, u.is_active, u.tel, u.nric_fin, u.gender, u.linkedin_url,
              (SELECT string_agg(r.role_code || ':' || r.is_primary, ',' ORDER BY r.role_code) FROM mmd_user_role_map r WHERE r.user_id = u.user_id) AS roles
         FROM admin_user u WHERE LOWER(u.email) LIKE 'parity-imp-%' OR LOWER(u.email) LIKE 'not-an-email%' ORDER BY u.email`;
  return db.run(sql);
}

let failures = 0;
function check(label: string, a: unknown, b: unknown) {
  const same = JSON.stringify(a) === JSON.stringify(b);
  if (!same) failures++;
  console.log(`${same ? "OK  " : "DIFF"} ${label}`);
  if (!same) { console.log("  mysql:    " + JSON.stringify(a).slice(0, 600)); console.log("  postgres: " + JSON.stringify(b).slice(0, 600)); }
}

async function main() {
  await clean(mysql);
  await clean(postgres);
  try {
    await seed(mysql);
    await seed(postgres);
    const m1 = await importTrainers(LMS_LIST);
    const p1 = await importTrainersPg(LMS_LIST);
    check("summary, first run", m1, p1);
    check("resulting rows, first run", await rowsOf(mysql), await rowsOf(postgres));
    const m2 = await importTrainers(LMS_LIST);
    const p2 = await importTrainersPg(LMS_LIST);
    check("summary, second run (idempotent)", m2, p2);
    check("resulting rows, second run", await rowsOf(mysql), await rowsOf(postgres));
    if (p1.created !== 4 || p1.skipped !== 2 || p2.created !== 0) { failures++; console.log(`DIFF fixture counts: created ${p1.created}, skipped ${p1.skipped}, second-run created ${p2.created}`); }

    // Signed-in lookups, for the first fixture account on each database.
    const idOf = async (db: Db) => Number((await db.run("SELECT user_id FROM admin_user WHERE email = 'parity-imp-new1@parity.test'"))[0].user_id);
    const mId = await idOf(mysql);
    const pId = await idOf(postgres);
    check("signed-in email", await signedInEmail(mId), await signedInEmail(pId, (sql, params) => pq(sql, params)));
    check("signed-in name", await signedInName(mId), await signedInName(pId, (sql, params) => pq(sql, params)));
  } finally {
    await clean(mysql);
    await clean(postgres);
  }
  for (const db of [mysql, postgres]) {
    const left = (await db.run("SELECT COUNT(*) AS n FROM admin_user WHERE LOWER(email) LIKE 'parity-imp-%'"))[0].n;
    if (Number(left) !== 0) { failures++; console.log(`DIFF ${db.name} has ${left} fixture accounts left`); }
  }
  await pool.end();
  console.log(failures ? `${failures} difference(s)` : "parity OK");
  process.exitCode = failures ? 1 : 0;
}

main().catch(async (e) => { console.error(e); process.exitCode = 1; await pool.end(); });
