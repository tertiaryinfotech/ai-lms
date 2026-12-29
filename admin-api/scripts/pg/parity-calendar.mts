// Parity check: the Admin, Trainer and Learner calendars (src/calendar.ts, MySQL dialect) against src/pg/calendarPg.ts
// (PostgreSQL dialect). Fixture (created in both databases and removed in a finally block):
//   users 880990 (trainer, role trainer), 880991 (learner), 880992 (admin, role admin);
//   five runs: a classroom class with a trainer and a handover link (R1), a class with no trainer (R2, Pending),
//   a class with no learners (R3, not on any calendar), a non-C course (R4, excluded), an online class with two
//   learners and a trainer (R5). Rows are compared with run ids replaced by their class ids. Guards check the
//   fixture classes each viewer sees.
//   node --env-file=.env --import tsx scripts/pg/parity-calendar.mts
import { pool, q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import { calendarFor, type Viewer } from "../../src/calendar.js";
import { calendarForPg } from "../../src/pg/calendarPg.js";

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

const TRAINER = 880990, LEARNER = 880991, ADMIN = 880992;
const LEARNER_EMAIL = "parity-learner@parity.test";
const LEARNER2_EMAIL = "parity-learner2@parity.test";
const TRAINER_EMAIL = "parity-trainer@parity.test";
const ADMIN_EMAIL = "parity-admin@parity.test";

async function clean(db: Db) {
  const runs = (await db.run("SELECT run_id FROM course_runs WHERE class_id LIKE 'C99096%' OR course_sku = 'TGS-990967'")).map((r) => Number(r.run_id));
  for (const id of runs) {
    await db.run("DELETE FROM mmd_tms_run_link WHERE run_id = ?", [id]);
    await db.run("DELETE FROM course_run_enrolments WHERE run_id = ?", [id]);
    await db.run("DELETE FROM course_runs WHERE run_id = ?", [id]);
  }
  for (const id of [TRAINER, LEARNER, ADMIN]) {
    await db.run("DELETE FROM mmd_user_role_map WHERE user_id = ?", [id]);
    await db.run("DELETE FROM admin_user WHERE user_id = ?", [id]);
  }
}

async function seed(db: Db): Promise<Map<number, string>> {
  const user = (id: number, first: string, email: string) => db.run(
    "INSERT INTO admin_user (user_id, firstname, lastname, email, username, password, is_active) VALUES (?, ?, 'Parity', ?, ?, 'x', 1)",
    [id, first, email, email]);
  await user(TRAINER, "Pat", TRAINER_EMAIL);
  await user(LEARNER, "Lee", LEARNER_EMAIL);
  await user(ADMIN, "Alex", ADMIN_EMAIL);
  for (const [id, role] of [[TRAINER, "trainer"], [LEARNER, "learner"], [ADMIN, "admin"]] as const) {
    await db.run("INSERT INTO mmd_user_role_map (user_id, role_code, is_primary, created_at) VALUES (?, ?, 1, '2026-12-01 00:00:00')", [id, role]);
  }
  const run = (classId: string, sku: string, start: string | null, end: string | null, trainer: number, mode: number, extra: Record<string, unknown> = {}) =>
    db.insert(
      `INSERT INTO course_runs (product_id, course_sku, class_id, course_start_date, course_end_date, course_start_time, course_end_time,
         trainer_user_id, trainer_option_id, mode_of_training, room, virtual_link, vacancy, wheelchair, created_by, created_at)
       VALUES (0, ?, ?, ?, ?, '09:00:00', '17:00:00', ?, 0, ?, ?, ?, 'A', 0, 'parity', '2026-12-01 00:00:00')`,
      [sku, classId, start, end, trainer, mode, extra.room ?? null, extra.virtual_link ?? null], "run_id");
  const names = new Map<number, string>();
  const r1 = await run("C990965", "C990965", "2027-01-10", "2027-01-11", TRAINER, 1, { room: "Room A" });
  const r2 = await run("C990966", "C990965", "2027-01-15", "2027-01-15", 0, 1, { room: "Room B" });
  const r3 = await run("C990967", "C990965", "2027-01-16", "2027-01-16", TRAINER, 1, { room: "Room C" });
  const r4 = await run("C990968", "TGS-990967", "2027-01-12", "2027-01-12", TRAINER, 1, { room: "Room D" });
  const r5 = await run("C990969", "C990965", "2027-01-20", "2027-01-22", TRAINER, 2, { virtual_link: "https://meet.example.test/parity" });
  names.set(r1, "C990965-1"); names.set(r2, "C990966-pending"); names.set(r3, "C990967-no-learners");
  names.set(r4, "C990968-tgs"); names.set(r5, "C990969-online");
  const enrol = (runId: number, email: string, name: string) => db.run(
    "INSERT INTO course_run_enrolments (product_id, run_id, learner_email, learner_name, created_at) VALUES (0, ?, ?, ?, '2026-12-02 00:00:00')", [runId, email, name]);
  await enrol(r1, LEARNER_EMAIL, "Lee Parity");
  await enrol(r2, LEARNER_EMAIL, "Lee Parity");
  await enrol(r4, LEARNER_EMAIL, "Lee Parity");
  await enrol(r5, LEARNER_EMAIL, "Lee Parity");
  await enrol(r5, LEARNER2_EMAIL, "Second Parity");
  await db.run(
    `INSERT INTO mmd_tms_run_link (provider_id, source_run_key, run_id, course_code, revision, snapshot_hash, active, sessions_json, feedback_url, synced_at)
     VALUES ('parity', 'parity-r1', ?, 'C990965', 1, ?, 1, ?, '', '2026-12-01 00:00:00')`,
    [r1, "a".repeat(64), JSON.stringify([{ date: "2027-01-10", start_time: "09:00:00", end_time: "12:00:00" }])]);
  return names;
}

let failures = 0;
function check(label: string, a: unknown, b: unknown) {
  const same = JSON.stringify(a) === JSON.stringify(b);
  if (!same) failures++;
  console.log(`${same ? "OK  " : "DIFF"} ${label}`);
  if (!same) { console.log("  mysql:    " + JSON.stringify(a).slice(0, 600)); console.log("  postgres: " + JSON.stringify(b).slice(0, 600)); }
}

/** Replaces each run id with the fixture class id, so the two databases compare alike. */
function relabel(result: any, names: Map<number, string>) {
  const label = (id: number) => names.get(Number(id)) ?? `#${id}`;
  return {
    ...result,
    classes: result.classes.map((c: any) => ({ ...c, runId: label(c.runId) })),
    days: result.days.map((d: any) => ({ ...d, runId: label(d.runId) })),
  };
}

async function runNames(db: Db): Promise<Map<number, string>> {
  const rows = await db.run("SELECT run_id, class_id, course_sku FROM course_runs WHERE class_id LIKE 'C99096%' OR course_sku = 'TGS-990967'");
  const m = new Map<number, string>();
  const want: Record<string, string> = { C990965: "C990965-1", C990966: "C990966-pending", C990967: "C990967-no-learners", C990968: "C990968-tgs", C990969: "C990969-online" };
  for (const r of rows) m.set(Number(r.run_id), want[r.class_id] ?? `#${r.run_id}`);
  return m;
}

async function main() {
  await clean(mysql);
  await clean(postgres);
  try {
    await seed(mysql);
    await seed(postgres);
    const nm = await runNames(mysql);
    const np = await runNames(postgres);
    const viewers: { label: string; v: Viewer; expect: number }[] = [
      { label: "admin", v: { mode: "admin", userId: ADMIN, email: ADMIN_EMAIL }, expect: 3 },
      { label: "trainer", v: { mode: "trainer", userId: TRAINER, email: TRAINER_EMAIL }, expect: 2 },
      { label: "learner", v: { mode: "learner", userId: LEARNER, email: LEARNER_EMAIL }, expect: 2 },
    ];
    for (const { label, v, expect } of viewers) {
      const m = relabel(await calendarFor(v, "2027-01-01", "2027-01-31"), nm);
      const p = relabel(await calendarForPg(v, "2027-01-01", "2027-01-31"), np);
      check(`${label} calendar, January 2027`, m, p);
      const fixture = m.classes.filter((c: any) => String(c.runId).startsWith("C99096")).length;
      if (fixture !== expect) { failures++; console.log(`DIFF ${label}: ${fixture} fixture classes, expected ${expect}`); }
    }
    const emptyM = relabel(await calendarFor(viewers[0].v, "2026-06-01", "2026-06-30"), nm);
    const emptyP = relabel(await calendarForPg(viewers[0].v, "2026-06-01", "2026-06-30"), np);
    check("admin calendar, June 2026 (no fixture classes)", emptyM, emptyP);
  } finally {
    await clean(mysql);
    await clean(postgres);
  }
  await pool.end();
  console.log(failures ? `${failures} difference(s)` : "parity OK");
  process.exitCode = failures ? 1 : 0;
}

main().catch(async (e) => { console.error(e); process.exitCode = 1; await pool.end(); });
