// Parity check: the calendar feed access check (feedAllowed) and the feed text (buildIcs) in MySQL (src/ics.ts) against
// src/pg/icsPg.ts (PostgreSQL). Fixture (both databases, removed in a finally block): a trainer (active), an inactive
// trainer, a learner and an admin, two classes in the feed window (a classroom class with a trainer and a learner, and an
// online class with a trainer and two learners). Checks: the access check for each account and mode, and the feed text for
// the trainer, learner and admin, with DTSTAMP dropped and run ids replaced by class ids (the UID holds the run id).
//   node --env-file=.env --import tsx scripts/pg/parity-ics.mts
import { pool, q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import { feedAllowed, buildIcs } from "../../src/ics.js";
import { feedAllowedPg, buildIcsPg } from "../../src/pg/icsPg.js";
import type { CalendarMode } from "../../src/calendar.js";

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

const TRAINER = 880990, INACTIVE = 880991, LEARNER = 880992, ADMIN = 880993;
const ids = [TRAINER, INACTIVE, LEARNER, ADMIN];
const TRAINER_EMAIL = "parity-ics-trainer@parity.test";
const LEARNER_EMAIL = "parity-ics-learner@parity.test";
const ADMIN_EMAIL = "parity-ics-admin@parity.test";
const INACTIVE_EMAIL = "parity-ics-inactive@parity.test";

const ymd = (days: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore", year: "numeric", month: "2-digit", day: "2-digit" })
  .format(new Date(Date.now() + days * 864e5));

async function clean(db: Db) {
  const runs = (await db.run("SELECT run_id FROM course_runs WHERE class_id LIKE 'C99098%'")).map((r) => Number(r.run_id));
  for (const id of runs) {
    await db.run("DELETE FROM course_run_enrolments WHERE run_id = ?", [id]);
    await db.run("DELETE FROM course_runs WHERE run_id = ?", [id]);
  }
  for (const id of ids) {
    await db.run("DELETE FROM mmd_user_role_map WHERE user_id = ?", [id]);
    await db.run("DELETE FROM admin_user WHERE user_id = ?", [id]);
  }
}

async function seed(db: Db) {
  const user = (id: number, first: string, email: string, active: number) => db.run(
    "INSERT INTO admin_user (user_id, firstname, lastname, email, username, password, is_active) VALUES (?, ?, 'Parity', ?, ?, 'x', ?)",
    [id, first, email, email, active]);
  await user(TRAINER, "Pat", TRAINER_EMAIL, 1);
  await user(INACTIVE, "Ina", INACTIVE_EMAIL, 0);
  await user(LEARNER, "Lee", LEARNER_EMAIL, 1);
  await user(ADMIN, "Alex", ADMIN_EMAIL, 1);
  for (const [id, role] of [[TRAINER, "trainer"], [INACTIVE, "trainer"], [LEARNER, "learner"], [ADMIN, "admin"]] as const) {
    await db.run("INSERT INTO mmd_user_role_map (user_id, role_code, is_primary, created_at) VALUES (?, ?, 1, '2026-12-01 00:00:00')", [id, role]);
  }
  const run = (cls: string, start: string, mode: number, trainer: number, link: string | null) => db.insert(
    `INSERT INTO course_runs (product_id, course_sku, class_id, course_start_date, course_end_date, course_start_time, course_end_time,
       trainer_user_id, trainer_option_id, mode_of_training, room, virtual_link, vacancy, wheelchair, created_by, created_at)
     VALUES (0, 'C990981', ?, ?, ?, '09:00:00', '17:00:00', ?, 0, ?, 'Room P', ?, 'A', 0, 'parity', '2026-12-01 00:00:00')`,
    [cls, start, start, trainer, mode, link], "run_id");
  const r1 = await run("C990981", ymd(5), 1, TRAINER, null);
  const r2 = await run("C990982", ymd(12), 2, TRAINER, "https://meet.example.test/ics-parity");
  const enrol = (id: number, email: string) => db.run("INSERT INTO course_run_enrolments (product_id, run_id, learner_email, learner_name, created_at) VALUES (0, ?, ?, 'Parity', '2026-12-02 00:00:00')", [id, email]);
  await enrol(r1, LEARNER_EMAIL);
  await enrol(r2, LEARNER_EMAIL);
  await enrol(r2, "parity-ics-second@parity.test");
}

let failures = 0;
function check(label: string, a: unknown, b: unknown) {
  const same = JSON.stringify(a) === JSON.stringify(b);
  if (!same) failures++;
  console.log(`${same ? "OK  " : "DIFF"} ${label}`);
  if (!same) { console.log("  mysql:    " + JSON.stringify(a).slice(0, 400)); console.log("  postgres: " + JSON.stringify(b).slice(0, 400)); }
}

/** Feed text with the stamp dropped and run ids replaced by class ids. */
async function normalise(db: Db, ics: string): Promise<string> {
  let out = ics.replace(/^DTSTAMP:.*$/gm, "DTSTAMP:-").replace(/\r\n/g, "\n");
  const rows = await db.run("SELECT run_id, class_id FROM course_runs WHERE class_id LIKE 'C99098%'");
  for (const r of rows) out = out.replace(new RegExp(`class-${r.run_id}-`, "g"), `class-${r.class_id}-`);
  return out;
}

async function main() {
  await clean(mysql);
  await clean(postgres);
  const now = new Date();
  try {
    await seed(mysql);
    await seed(postgres);
    const modes: CalendarMode[] = ["admin", "trainer", "learner"];
    const accounts: [string, number][] = [["trainer", TRAINER], ["inactive trainer", INACTIVE], ["learner", LEARNER], ["admin", ADMIN]];
    for (const [who, uid] of accounts) {
      for (const mode of modes) {
        const m = await feedAllowed(uid, mode);
        const p = await feedAllowedPg(uid, mode);
        check(`access: ${who}, mode ${mode}`, m === null ? null : { email: m.email }, p === null ? null : { email: p.email });
      }
    }
    for (const [who, uid, mode, email] of [["trainer", TRAINER, "trainer", TRAINER_EMAIL], ["learner", LEARNER, "learner", LEARNER_EMAIL], ["admin", ADMIN, "admin", ADMIN_EMAIL]] as [string, number, CalendarMode, string][]) {
      const m = await normalise(mysql, await buildIcs(uid, mode, email, now));
      const p = await normalise(postgres, await buildIcsPg(uid, mode, email, now));
      check(`feed text: ${who}`, m, p);
      const events = (p.match(/BEGIN:VEVENT/g) ?? []).length;
      if (who !== "admin" && events === 0) { failures++; console.log(`DIFF ${who} feed has no events on the PostgreSQL side`); }
    }
  } finally {
    await clean(mysql);
    await clean(postgres);
  }
  await pool.end();
  console.log(failures ? `${failures} difference(s)` : "parity OK");
  process.exitCode = failures ? 1 : 0;
}

main().catch(async (e) => { console.error(e); process.exitCode = 1; await pool.end(); });
