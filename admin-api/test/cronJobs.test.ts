// System → Cron Jobs (read only) against the local dev database. Seeds one errored run from the last day and one pending
// run scheduled over 30 minutes ago, both under a unique job code, then removes exactly those rows. The heartbeat
// counts are compared before and after seeding, so rows already in the database do not matter.
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cronStatus } from "../src/routeDb.js";
import { agoSql, closeDb, insertRow, query } from "./support/dialect.js";

const JOB = "tst_cron_990988";
const ids: number[] = [];
let base: Awaited<ReturnType<typeof cronStatus>>;

before(async () => {
  base = await cronStatus();
  ids.push(await insertRow(
    `INSERT INTO cron_schedule (job_code, status, messages, scheduled_at, executed_at, finished_at, created_at)
     VALUES (?, 'error', 'TST cron error 990988', ${agoSql(2, "HOUR")}, ${agoSql(2, "HOUR")}, ${agoSql(2, "HOUR")}, NOW())`,
    [JOB], "schedule_id"));
  ids.push(await insertRow(
    `INSERT INTO cron_schedule (job_code, status, scheduled_at, created_at) VALUES (?, 'pending', ${agoSql(2, "HOUR")}, NOW())`,
    [JOB], "schedule_id"));
});

after(async () => {
  for (const id of ids) await query("DELETE FROM cron_schedule WHERE schedule_id = ?", [id]);
  await closeDb();
});

test("the run log shows the seeded run with its status and messages, newest first", async () => {
  const s = await cronStatus();
  const run = s.runs.find((r) => r.id === ids[0]);
  assert.ok(run, "the errored run is in the log");
  assert.equal(run!.jobCode, JOB);
  assert.equal(run!.status, "error");
  assert.equal(run!.messages, "TST cron error 990988");
  assert.equal(s.runs[0].id >= ids[0], true, "newest first");
  assert.ok(s.runs.length <= 100, "the log is capped at 100");
});

test("the heartbeat counts the errored run and the overdue pending run it added", async () => {
  const s = await cronStatus();
  assert.equal(s.errorsLastDay - base.errorsLastDay, 1, "one error in the last day");
  assert.equal(s.overduePending - base.overduePending, 1, "one pending run scheduled over 30 minutes ago");
});
