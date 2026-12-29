// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
// System → Cron Jobs → Configured jobs (read only). Parsing is checked on a sample, the override order on a temporary
// module tree, and the real module files against the dev database. Nothing is written.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { configuredJobs } from "../src/routeDb.js";
import { jobsIn, readCronJobsFromFiles } from "../src/cronConfig.js";
import { closeDb } from "./support/dialect.js";

const SAMPLE = `<?xml version="1.0"?>
<config>
  <crontab>
    <jobs>
      <demo_daily>
        <schedule><cron_expr>0 3 * * *</cron_expr></schedule>
        <run><model>demo/cron::daily</model></run>
      </demo_daily>
      <demo_config>
        <schedule><config_path>demo/crontab/expr</config_path></schedule>
        <run><model>demo/cron::configured</model></run>
      </demo_config>
    </jobs>
  </crontab>
</config>`;

test("jobs are read from the crontab block, with the cron expression, the config path and the model", () => {
  const jobs = jobsIn(SAMPLE);
  assert.deepEqual(jobs.map((j) => j.code), ["demo_daily", "demo_config"]);
  assert.equal(jobs[0].cronExpr, "0 3 * * *");
  assert.equal(jobs[0].model, "demo/cron::daily");
  assert.equal(jobs[1].cronExpr, "");
  assert.equal(jobs[1].configPath, "demo/crontab/expr");
});

test("a file without a crontab block gives no jobs", () => {
  assert.deepEqual(jobsIn("<config><global></global></config>"), []);
});

test("a job defined in a later pool replaces the same job code from an earlier one (core, community, local)", () => {
  const root = mkdtempSync(join(tmpdir(), "cron-config-test-"));
  try {
    const mod = (pool: string, name: string, xml: string) => {
      const dir = join(root, pool, "Vendor", name, "etc");
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "config.xml"), xml);
    };
    mod("core", "Core", `<config><crontab><jobs><shared_job><schedule><cron_expr>0 1 * * *</cron_expr></schedule><run><model>core/a::run</model></run></shared_job></jobs></crontab></config>`);
    mod("local", "Local", `<config><crontab><jobs><shared_job><schedule><cron_expr>0 9 * * *</cron_expr></schedule><run><model>local/b::run</model></run></shared_job></jobs></crontab></config>`);
    const jobs = readCronJobsFromFiles(root);
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].model, "local/b::run");
    assert.equal(jobs[0].cronExpr, "0 9 * * *");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the real module files list jobs, and each has a schedule and a model", async () => {
  const result = await configuredJobs();
  assert.equal(result.configFound, true, "the app/code folder is found from the API's location");
  assert.ok(result.jobs.length >= 20, `expected many configured jobs, got ${result.jobs.length}`);
  for (const j of result.jobs) {
    assert.ok(j.code, "every job has a code");
    assert.ok(j.schedule !== "", "every job has a schedule (or a dash)");
    assert.ok(j.runModel.includes("::") || j.runModel === "", `model looks like model::method: ${j.runModel}`);
  }
});

after(async () => {
  await closeDb();
});
