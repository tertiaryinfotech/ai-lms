// Cron Jobs → Configured jobs (read only): every <crontab><jobs> entry in the Magento module config files, with its
// schedule, the model it runs and its latest run, as the PHP monitor (auditfix/cronjobs.phtml) lists them. Nothing here
// runs, edits or clears a job.
//
// The PHP page reads the merged config. Here the module files are read directly, core first, then community, then
// local, so a later module's job with the same code replaces an earlier one. A schedule set in core_config_data
// (config_path) is read from the default scope only.

import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { q, type QueryFn } from "./db.js";

const CODE_ROOT = resolve(fileURLToPath(new URL("../../app/code", import.meta.url)));
const POOLS = ["core", "community", "local"];

export type ConfiguredJob = {
  code: string;
  schedule: string;          // cron expression, "<expr> (config)" when read from core_config_data, or "—" when unset
  runModel: string;          // the model::method the job runs
  lastRunAt: string;         // latest run that is not pending; "" when it never ran
  lastStatus: string;        // "" when it never ran
  lastMessage: string;
};
export type ConfiguredJobs = { configFound: boolean; jobs: ConfiguredJob[] };

type RawJob = { code: string; cronExpr: string; configPath: string; model: string };

/** Every <config> file of every module pool that defines <crontab><jobs>. */
export function readCronJobsFromFiles(root = CODE_ROOT): RawJob[] {
  const byCode = new Map<string, RawJob>();
  for (const file of configFiles(root)) {
    const xml = readFileSync(file, "utf8");
    for (const job of jobsIn(xml)) byCode.set(job.code, job);
  }
  return [...byCode.values()].sort((a, b) => a.code.localeCompare(b.code));
}

/** The newest run of each job that is not pending. The date text differs by database, so the SQL is passed in. */
export const MYSQL_LAST_RUNS_SQL = `SELECT s.job_code, s.status, DATE_FORMAT(s.executed_at, '%Y-%m-%d %H:%i:%s') AS executed_at, s.messages
       FROM cron_schedule s
       JOIN (SELECT job_code, MAX(schedule_id) AS mid FROM cron_schedule WHERE status <> 'pending' GROUP BY job_code) m
         ON m.mid = s.schedule_id`;

export async function configuredJobs(query: QueryFn = q, lastRunsSql: string = MYSQL_LAST_RUNS_SQL): Promise<ConfiguredJobs> {
  if (!existsSync(CODE_ROOT)) return { configFound: false, jobs: [] };
  const raw = readCronJobsFromFiles();
  const paths = raw.map((j) => j.configPath).filter((p) => p !== "");
  const values = new Map<string, string>();
  if (paths.length) {
    const rows = await query<{ path: string; value: string | null }>(
      `SELECT path, value FROM core_config_data WHERE scope = 'default' AND scope_id = 0 AND path IN (${paths.map(() => "?").join(",")})`,
      paths);
    for (const r of rows) values.set(r.path, r.value ?? "");
  }
  const lastRuns = await query<{ job_code: string; status: string; executed_at: string | null; messages: string | null }>(lastRunsSql, []);
  const lastByCode = new Map(lastRuns.map((r) => [r.job_code, r]));

  const jobs = raw.map((j): ConfiguredJob => {
    let schedule = j.cronExpr;
    if (schedule === "" && j.configPath !== "") {
      const v = values.get(j.configPath) ?? "";
      schedule = v !== "" ? `${v} (config)` : "(from config, unset)";
    }
    const last = lastByCode.get(j.code);
    return {
      code: j.code,
      schedule: schedule !== "" ? schedule : "—",
      runModel: j.model,
      lastRunAt: last?.executed_at ?? "",
      lastStatus: last?.status ?? "",
      lastMessage: (last?.messages ?? "").slice(0, 160),
    };
  });
  return { configFound: true, jobs };
}

/** Config files of every pool, in load order (core, community, local). */
function configFiles(root: string): string[] {
  const out: string[] = [];
  for (const pool of POOLS) {
    const poolDir = join(root, pool);
    if (!existsSync(poolDir)) continue;
    for (const vendor of readdirSync(poolDir)) {
      const vendorDir = join(poolDir, vendor);
      if (!isDir(vendorDir)) continue;
      for (const mod of readdirSync(vendorDir)) {
        const file = join(vendorDir, mod, "etc", "config.xml");
        if (existsSync(file)) out.push(file);
      }
    }
  }
  return out;
}

function isDir(p: string): boolean {
  try { return statSync(p).isDirectory(); } catch { return false; }
}

/**
 * The jobs of one config file. Each job is a child of <jobs>, with a <schedule> (cron_expr and/or config_path) and a
 * <run><model>. Job bodies hold no tag with the job's own name, so a lazy match up to its closing tag is exact.
 */
export function jobsIn(xml: string): RawJob[] {
  const block = /<crontab>([\s\S]*?)<\/crontab>/.exec(xml);
  if (!block) return [];
  const jobs = /<jobs>([\s\S]*?)<\/jobs>/.exec(block[1]);
  if (!jobs) return [];
  const out: RawJob[] = [];
  const body = /<([A-Za-z0-9_]+)>([\s\S]*?)<\/\1>/g;
  let m: RegExpExecArray | null;
  while ((m = body.exec(jobs[1])) !== null) {
    const inner = m[2];
    out.push({
      code: m[1],
      cronExpr: tagText(inner, "cron_expr"),
      configPath: tagText(inner, "config_path"),
      model: tagText(inner, "model"),
    });
  }
  return out;
}

function tagText(xml: string, tag: string): string {
  const m = new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(xml);
  return m ? m[1].trim() : "";
}
