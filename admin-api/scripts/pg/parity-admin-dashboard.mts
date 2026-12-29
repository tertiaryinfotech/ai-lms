// Parity check: the Admin Dashboard counts (src/adminDashboard.ts, MySQL) against src/pg/adminDashboardPg.ts (PostgreSQL).
// The counts are for the whole database, which differs between the two copies, so the check compares what a fixture
// adds: the counts are read before and after seeding on each database, and the change must match. The fixture has two
// ongoing classes (one with two learners), one upcoming class (one learner) and one completed class (no learner).
// Every fixture row is removed in a finally block.
//   node --env-file=.env --import tsx scripts/pg/parity-admin-dashboard.mts
import { pool, q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import { adminDashboard } from "../../src/adminDashboard.js";
import { adminDashboardPg } from "../../src/pg/adminDashboardPg.js";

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

const SKU = "C990975";

async function clean(db: Db) {
  const runs = (await db.run("SELECT run_id FROM course_runs WHERE class_id LIKE 'C99097%'")).map((r) => Number(r.run_id));
  for (const id of runs) {
    await db.run("DELETE FROM course_run_enrolments WHERE run_id = ?", [id]);
    await db.run("DELETE FROM course_runs WHERE run_id = ?", [id]);
  }
}

async function seed(db: Db) {
  // Dates relative to the site's today, so the ongoing / upcoming / completed buckets hold whatever today is.
  const ymd = (days: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date(Date.now() + days * 864e5));
  const run = (cls: string, start: string, end: string | null) => db.insert(
    "INSERT INTO course_runs (product_id, course_sku, class_id, course_start_date, course_end_date, course_start_time, course_end_time, vacancy, wheelchair, mode_of_training, created_by, created_at) VALUES (0, ?, ?, ?, ?, '09:00:00', '17:00:00', 'A', 0, 1, 'parity', '2026-12-01 00:00:00')",
    [SKU, cls, start, end], "run_id");
  const ongoing1 = await run("C990971", ymd(-2), ymd(2));
  const ongoing2 = await run("C990972", ymd(-1), null);
  const upcoming = await run("C990973", ymd(10), ymd(11));
  await run("C990974", ymd(-30), ymd(-29));
  const enrol = (id: number, email: string) => db.run("INSERT INTO course_run_enrolments (product_id, run_id, learner_email, learner_name, created_at) VALUES (0, ?, ?, 'Parity', '2026-12-02 00:00:00')", [id, email]);
  await enrol(ongoing1, "parity-dash-1@parity.test");
  await enrol(ongoing1, "parity-dash-2@parity.test");
  await enrol(ongoing2, "parity-dash-3@parity.test");
  await enrol(upcoming, "parity-dash-4@parity.test");
}

let failures = 0;
async function main() {
  const before = { m: await adminDashboard(), p: await adminDashboardPg() };
  await clean(mysql);
  await clean(postgres);
  try {
    await seed(mysql);
    await seed(postgres);
    const after = { m: await adminDashboard(), p: await adminDashboardPg() };
    const delta = (x: typeof after.m, y: typeof before.m) => ({
      ongoing: x.ongoing - y.ongoing, upcoming: x.upcoming - y.upcoming, completed: x.completed - y.completed,
      learnersOngoing: x.learnersOngoing - y.learnersOngoing,
    });
    const dm = delta(after.m, before.m);
    const dp = delta(after.p, before.p);
    const same = JSON.stringify(dm) === JSON.stringify(dp);
    console.log(`${same ? "OK  " : "DIFF"} change made by the fixture`);
    console.log("  mysql:    " + JSON.stringify(dm));
    console.log("  postgres: " + JSON.stringify(dp));
    if (!same) failures++;
    // The fixture must have moved the counts it was built for.
    if (dm.ongoing !== 2 || dm.upcoming !== 1 || dm.completed !== 1 || dm.learnersOngoing !== 3) {
      failures++;
      console.log(`DIFF fixture change not as built: ${JSON.stringify(dm)}`);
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
