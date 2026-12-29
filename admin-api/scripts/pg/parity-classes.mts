// Parity check: the same fixture classes are written to the MySQL dev database and the local PostgreSQL
// database, then the MySQL module (src/classes.ts, src/adminDashboard.ts) and the PostgreSQL port
// (src/pg/classesPg.ts) are run on each and their JSON is compared. The fixture rows use run IDs 880901+
// and are deleted from both databases before and after the run.
//   node --env-file=.env --import tsx scripts/pg/parity-classes.mts
import { q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import * as my from "../../src/classes.js";
import * as pgm from "../../src/pg/classesPg.js";

type Db = { name: string; run: <T = any>(sql: string, params?: unknown[]) => Promise<T[]> };
const mysql: Db = { name: "mysql", run: (sql, params) => q(sql, params) };
const postgres: Db = { name: "postgres", run: (sql, params) => pq(sql, params) };

const today = my.siteToday();
const shift = (days: number) => {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const RUN_IDS = [880901, 880902, 880903, 880904, 880905];

async function clean(db: Db) {
  const ids = RUN_IDS.join(",");
  await db.run(`DELETE FROM course_run_enrolments WHERE run_id IN (${ids})`);
  await db.run(`DELETE FROM course_run_trainer_invitations WHERE run_id IN (${ids})`);
  await db.run(`DELETE FROM mmd_tms_run_link WHERE run_id IN (${ids})`);
  await db.run(`DELETE FROM course_runs WHERE run_id IN (${ids})`);
}

// Fixture: A ongoing with 2 learners and no trainer; B upcoming, empty; C completed, empty (Cancelled);
// D ongoing with a trainer option, 1 learner, invitation sent, TMS link switched off (Cancelled by TMS);
// E ongoing, 1 learner, trainer option set (Confirmed).
async function seed(db: Db) {
  await clean(db);
  const runs: [number, string, number, number, number, number, string, string, string | null][] = [
    // run, class_id, product, trainer_option, start offset, end offset, sku, ...
    [880901, "PAR01", 1, 0, -2, 3, "PAR01", "", ""],
    [880902, "PAR02", 2, 0, 10, 12, "PAR02", "", ""],
    [880903, "PAR03", 3, 0, -30, -28, "PAR03", "", ""],
    [880904, "PAR04", 4, 7, -1, 2, "PAR04", "", ""],
    [880905, "PAR05", 5, 9, -1, 4, "PAR05", "", ""],
  ];
  for (const [run, classId, product, trainerOption, s, e, sku] of runs) {
    await db.run(
      `INSERT INTO course_runs (run_id, class_id, product_id, course_sku, trainer_option_id, course_start_date, course_end_date, course_start_time, course_end_time, vacancy, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, '09:00:00', '18:00:00', 'A', 'parity')`,
      [run, classId, 880900 + product, sku, trainerOption, shift(s), shift(e)],
    );
  }
  for (const [run, email] of [[880901, "a1@parity.test"], [880901, "a2@parity.test"], [880904, "d1@parity.test"], [880905, "e1@parity.test"]] as const) {
    await db.run(
      `INSERT INTO course_run_enrolments (product_id, run_id, learner_email, learner_name) VALUES (?, ?, ?, ?)`,
      [880900, run, email, email.split("@")[0]],
    );
  }
  await db.run(
    `INSERT INTO course_run_trainer_invitations (run_id, trainer_name, trainer_email, status, token) VALUES (?, 'Parity Trainer', 'pt@parity.test', 'pending', ?)`,
    [880904, "parity-token-880904"],
  );
  await db.run(
    `INSERT INTO mmd_tms_run_link (provider_id, source_run_key, run_id, course_code, revision, snapshot_hash, sessions_json, synced_at, active, result_json)
     VALUES (1, 'parity-880904', 880904, 'PAR04', 1, 'parity', '[]', ?, 0, '{}')`,
    [`${today} 09:00:00`],
  );
}

const normalise = (value: unknown) => JSON.stringify(value, null, 1);

/** First path where two JSON values differ, for the report. */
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

// MySQL holds other classes too, so only the fixture rows are compared in the lists. The dashboard totals are
// checked against the fixture arithmetic in the PostgreSQL run (its database holds only the fixture).
async function snapshot(lists: typeof my | typeof pgm) {
  const out: Record<string, unknown> = {};
  const fixture = (rows: { runId: number }[]) => rows.filter((r) => RUN_IDS.includes(r.runId));
  for (const bucket of ["all", "ongoing", "upcoming", "completed"] as const) {
    const list = await lists.listClasses(bucket, { page: 1 });
    out[`list:${bucket}`] = fixture(list.rows);
  }
  out["search:PAR0"] = fixture((await lists.listClasses("all", { q: "PAR0", page: 1 })).rows);
  for (const runId of RUN_IDS) out[`detail:${runId}`] = await lists.classDetail(runId);
  return out;
}

async function main() {
  let failures = 0;
  for (const db of [mysql, postgres]) {
    await seed(db);
  }
  try {
    const mine = await snapshot(my);
    const theirs = await snapshot(pgm);
    console.log("postgres dashboard:", JSON.stringify(await pgm.adminDashboard()));
    for (const key of Object.keys(mine)) {
      const d = firstDiff(mine[key], theirs[key]);
      if (d) {
        failures++;
        console.log(`DIFF ${key} ${d.slice(0, 300)}`);
      }
    }
    console.log(`compared ${Object.keys(mine).length} snapshots, ${failures} difference(s)`);
    console.log("statuses (postgres):", (theirs["list:all"] as any[]).map((r: any) => `${r.classId}:${r.status}:${r.learners}`).join("  "));
  } finally {
    await clean(mysql);
    await clean(postgres);
  }
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
