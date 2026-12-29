// Parity check: the trainer sign-up (src/trainerSignup.ts, MySQL store) against src/pg/trainerSignupPg.ts (PostgreSQL
// store). Each database has an open class C990990 (2027 dates, no catalogue product, so the course name is empty) and an
// existing trainer-candidate account. The same six requests run on each database with a capturing mail function (no mail
// is sent): honeypot, unknown class, short name, a new trainer, the same trainer again, and an existing account under an
// upper-case address. Compared: each result or error (status and message), the mails (recipient, subject, body with the
// account id normalised), and the accounts afterwards (name, active flag, roles). The admin notice address is set for the
// run. Fixture rows are removed in a finally block, and each table is checked clean again.
//   node --env-file=.env --import tsx scripts/pg/parity-trainer-signup.mts
import { pool, q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import { registerTrainer, mysqlSignupStore, type TrainerSignupInput } from "../../src/trainerSignup.js";
import { registerTrainerPg } from "../../src/pg/trainerSignupPg.js";
import { UserError } from "../../src/users.js";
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

const CLASS = "C990990";
const EXISTING = "parity-signup-existing@parity.test";

async function clean(db: Db) {
  await db.run("DELETE FROM course_runs WHERE class_id = ?", [CLASS]);
  const ids = (await db.run("SELECT user_id FROM admin_user WHERE LOWER(email) LIKE 'parity-signup-%'")).map((r) => Number(r.user_id));
  for (const id of ids) {
    await db.run("DELETE FROM mmd_user_role_map WHERE user_id = ?", [id]);
    await db.run("DELETE FROM admin_role WHERE role_type = 'U' AND user_id = ?", [id]);
    await db.run("DELETE FROM admin_user WHERE user_id = ?", [id]);
  }
}

async function seed(db: Db) {
  await db.run(
    `INSERT INTO course_runs (product_id, course_sku, class_id, course_start_date, course_end_date, course_start_time, course_end_time, vacancy, wheelchair, mode_of_training, created_by, created_at)
     VALUES (0, 'C990990', ?, '2027-02-01', '2027-02-02', '09:00:00', '17:00:00', 'A', 0, 1, 'parity', '2026-12-01 00:00:00')`, [CLASS]);
  const hash = await hashPassword("parity-not-used-2");
  const id = await db.insert(
    "INSERT INTO admin_user (firstname, lastname, email, username, password, created, lognum, reload_acl_flag, is_active, mmd_force_password_change) VALUES ('Old', 'Candidate', ?, ?, ?, NOW(), 0, 0, 1, 0)",
    [EXISTING, EXISTING, hash], "user_id");
  await db.run("INSERT INTO mmd_user_role_map (user_id, role_code, is_primary, created_at) VALUES (?, 'admin', 1, NOW())", [id]);
}

type Mail = { to: string; subject: string; html: string };
let captured: Mail[] = [];
const capture = async (to: string, subject: string, html: string) => { captured.push({ to, subject, html }); };

const requests: { label: string; input: TrainerSignupInput }[] = [
  { label: "honeypot filled", input: { name: "Bot Person", email: "parity-signup-hon@parity.test", classCode: CLASS, website: "x", ip: "p-honeypot" } },
  { label: "unknown class", input: { name: "Nora Trainer", email: "parity-signup-nope@parity.test", classCode: "C999999", ip: "p-noclass" } },
  { label: "short name", input: { name: "A", email: "parity-signup-short@parity.test", classCode: CLASS, ip: "p-short" } },
  { label: "new trainer", input: { name: "Nora  Trainer Parity", email: "parity-signup-new@parity.test", classCode: "c990990", ip: "p-new" } },
  { label: "same trainer again", input: { name: "Nora Trainer Parity", email: "parity-signup-new@parity.test", classCode: CLASS, ip: "p-again" } },
  { label: "existing account, upper-case address", input: { name: "Old Candidate", email: "PARITY-SIGNUP-EXISTING@PARITY.TEST", classCode: CLASS, ip: "p-existing" } },
];

async function runAll(which: "mysql" | "pg") {
  const out: unknown[] = [];
  for (const r of requests) {
    captured = [];
    let result: unknown;
    try {
      result = which === "mysql" ? await registerTrainer(r.input, mysqlSignupStore, capture) : await registerTrainerPg(r.input, capture);
    } catch (err) {
      result = err instanceof UserError ? { error: err.status, message: err.message } : { error: String(err) };
    }
    out.push({ label: r.label, result, mails: captured.map((m) => ({ ...m, html: m.html.replace(/#\d+/g, "#N") })) });
  }
  return out;
}

async function accountsOf(db: Db) {
  return db.run(
    `SELECT u.email, u.firstname, u.lastname, u.is_active,
            (SELECT ${db.name === "mysql" ? "GROUP_CONCAT(r.role_code ORDER BY r.role_code SEPARATOR ',')" : "string_agg(r.role_code, ',' ORDER BY r.role_code)"}
               FROM mmd_user_role_map r WHERE r.user_id = u.user_id) AS roles
       FROM admin_user u WHERE LOWER(u.email) LIKE 'parity-signup-%' ORDER BY u.email`);
}

let failures = 0;
function check(label: string, a: unknown, b: unknown) {
  const same = JSON.stringify(a) === JSON.stringify(b);
  if (!same) failures++;
  console.log(`${same ? "OK  " : "DIFF"} ${label}`);
  if (!same) { console.log("  mysql:    " + JSON.stringify(a).slice(0, 700)); console.log("  postgres: " + JSON.stringify(b).slice(0, 700)); }
}

async function main() {
  process.env.TRAINER_SIGNUP_ADMIN_EMAIL = "parity-signup-admin@parity.test";
  await clean(mysql);
  await clean(postgres);
  try {
    await seed(mysql);
    await seed(postgres);
    const m = await runAll("mysql");
    const p = await runAll("pg");
    for (let i = 0; i < requests.length; i++) check(`request: ${requests[i].label}`, m[i], p[i]);
    check("accounts after the requests", await accountsOf(mysql), await accountsOf(postgres));
    const newOne = (p[3] as any).result;
    if (!newOne || (newOne as any).status !== "registered") { failures++; console.log("DIFF new trainer not registered"); }
    if ((p[3] as any).mails.length !== 2) { failures++; console.log(`DIFF new trainer sent ${(p[3] as any).mails.length} mails, expected 2 (trainee and admin)`); }
  } finally {
    delete process.env.TRAINER_SIGNUP_ADMIN_EMAIL;
    await clean(mysql);
    await clean(postgres);
  }
  for (const db of [mysql, postgres]) {
    const left = (await db.run("SELECT (SELECT COUNT(*) FROM admin_user WHERE LOWER(email) LIKE 'parity-signup-%') + (SELECT COUNT(*) FROM course_runs WHERE class_id = ?) AS n", [CLASS]))[0].n;
    if (Number(left) !== 0) { failures++; console.log(`DIFF ${db.name} has ${left} rows left`); }
  }
  await pool.end();
  console.log(failures ? `${failures} difference(s)` : "parity OK");
  process.exitCode = failures ? 1 : 0;
}

main().catch(async (e) => { console.error(e); process.exitCode = 1; await pool.end(); });
