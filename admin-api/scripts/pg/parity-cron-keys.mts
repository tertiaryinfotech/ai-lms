// Parity check: the cron status, the configured cron jobs and the API summary keys (MySQL: src/cronJobs.ts, src/cronConfig.ts,
// src/apiSummaryKeys.ts) against src/pg/cronAndKeysPg.ts (PostgreSQL). The cron and config tables are empty in both dev
// copies, so the fixture is the whole table: four cron runs (one overdue pending, one error inside the last day, one success
// and one future pending), a config value for the first configured cron job read from the code, and two saved API keys (one
// set, one blank). Times are written with each database's own local time, so they are relative to that database's clock.
// Fixture rows are removed in a finally block, and each table is checked to be empty again.
//   node --env-file=.env --import tsx scripts/pg/parity-cron-keys.mts
import { pool, q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import * as cj from "../../src/cronJobs.js";
import * as cc from "../../src/cronConfig.js";
import * as ak from "../../src/apiSummaryKeys.js";
import { cronStatusPg, configuredJobsPg, apiSummaryPg } from "../../src/pg/cronAndKeysPg.js";

type Db = { name: string; run: (sql: string, params?: unknown[]) => Promise<any[]>; now: (hours: number) => string };
const mysql: Db = {
  name: "mysql",
  run: (sql, params) => q(sql, params),
  now: (h) => `NOW() + INTERVAL ${h} HOUR`,
};
const postgres: Db = {
  name: "postgres",
  run: (sql, params) => pq(sql, params),
  now: (h) => `LOCALTIMESTAMP + INTERVAL '${h} hours'`,
};

const API_KEY_PATH = "mmd/course_sync/api_key";
const BLANK_KEY_PATH = "mmd_reindex/api/token";

async function clean(db: Db, cronPath: string) {
  await db.run("DELETE FROM cron_schedule WHERE job_code LIKE 'parity_job_%'");
  await db.run("DELETE FROM core_config_data WHERE path IN (?, ?, ?)", [API_KEY_PATH, BLANK_KEY_PATH, cronPath]);
}

async function seed(db: Db, cronPath: string) {
  const run = (job: string, status: string, sched: string, exec: string | null, msg: string | null) => db.run(
    `INSERT INTO cron_schedule (job_code, status, messages, created_at, scheduled_at, executed_at, finished_at)
     VALUES (?, ?, ?, ${db.now(-1)}, ${sched}, ${exec ?? "NULL"}, ${exec ?? "NULL"})`,
    [job, status, msg]);
  await db.run(
    `INSERT INTO cron_schedule (job_code, status, messages, created_at, scheduled_at, executed_at, finished_at)
     VALUES ('parity_job_a', 'pending', NULL, ${db.now(-2)}, ${db.now(-2)}, NULL, NULL)`, []);
  await db.run(
    `INSERT INTO cron_schedule (job_code, status, messages, created_at, scheduled_at, executed_at, finished_at)
     VALUES ('parity_job_b', 'error', 'boom', ${db.now(-3)}, ${db.now(-3)}, ${db.now(-3)}, ${db.now(-3)})`, []);
  await db.run(
    `INSERT INTO cron_schedule (job_code, status, messages, created_at, scheduled_at, executed_at, finished_at)
     VALUES ('parity_job_b', 'success', 'ok', ${db.now(-1)}, ${db.now(-1)}, ${db.now(-1)}, ${db.now(-1)})`, []);
  await db.run(
    `INSERT INTO cron_schedule (job_code, status, messages, created_at, scheduled_at, executed_at, finished_at)
     VALUES ('parity_job_c', 'pending', NULL, ${db.now(-1)}, ${db.now(1)}, NULL, NULL)`, []);
  void run;
  await db.run("INSERT INTO core_config_data (scope, scope_id, path, value) VALUES ('default', 0, ?, 'set')", [API_KEY_PATH]);
  await db.run("INSERT INTO core_config_data (scope, scope_id, path, value) VALUES ('default', 0, ?, '')", [BLANK_KEY_PATH]);
  await db.run("INSERT INTO core_config_data (scope, scope_id, path, value) VALUES ('default', 0, ?, '0 3 * * *')", [cronPath]);
}

let failures = 0;
function check(label: string, a: unknown, b: unknown) {
  const same = JSON.stringify(a) === JSON.stringify(b);
  if (!same) failures++;
  console.log(`${same ? "OK  " : "DIFF"} ${label}`);
  if (!same) { console.log("  mysql:    " + JSON.stringify(a).slice(0, 500)); console.log("  postgres: " + JSON.stringify(b).slice(0, 500)); }
}

async function main() {
  // The first cron job in the code with a config-backed schedule, so its config value is read back.
  const raw = cc.readCronJobsFromFiles();
  const withConfig = raw.find((j) => j.configPath !== "" && j.cronExpr === "");
  if (!withConfig) throw new Error("no cron job with a config-backed schedule found in the code");
  const cronPath = withConfig.configPath;
  await clean(mysql, cronPath);
  await clean(postgres, cronPath);
  try {
    await seed(mysql, cronPath);
    await seed(postgres, cronPath);
    const sm = await cj.cronStatus();
    const sp = await cronStatusPg();
    // Run ids differ between the databases; compare the rest of each run.
    const noId = (s: cj.CronStatus) => ({ ...s, runs: s.runs.map(({ id, ...r }) => r) });
    check("cron status (heartbeat, overdue, errors, runs)", noId(sm), noId(sp));
    if (sp.overduePending !== 1 || sp.errorsLastDay !== 1) { failures++; console.log(`DIFF fixture counts: overdue ${sp.overduePending}, errors ${sp.errorsLastDay}, expected 1 and 1`); }
    check("configured cron jobs", await cc.configuredJobs(), await configuredJobsPg());
    const cfg = (await configuredJobsPg()).jobs.find((j) => j.code === withConfig.code);
    if (!cfg || !cfg.schedule.startsWith("0 3 * * *")) { failures++; console.log(`DIFF config value not read for ${withConfig.code}`); }
    check("API summary keys", await ak.apiSummary(), await apiSummaryPg());
  } finally {
    await clean(mysql, cronPath);
    await clean(postgres, cronPath);
  }
  for (const db of [mysql, postgres]) {
    const left = (await db.run("SELECT (SELECT COUNT(*) FROM cron_schedule) + (SELECT COUNT(*) FROM core_config_data) AS n"))[0].n;
    if (Number(left) !== 0) { failures++; console.log(`DIFF ${db.name} has ${left} rows left`); }
  }
  await pool.end();
  console.log(failures ? `${failures} difference(s)` : "parity OK");
  process.exitCode = failures ? 1 : 0;
}

main().catch(async (e) => { console.error(e); process.exitCode = 1; await pool.end(); });
