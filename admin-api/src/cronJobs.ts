// Training Provider → System → Cron Jobs (read only): the heartbeat and the latest 100 runs, from cron_schedule (the
// same table the PHP page reads). The configured jobs are in cronConfig.ts. Not ported: the marketing pipeline log
// tail. Nothing here schedules, runs or clears a job.

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { q } from "./db.js";

// The marketing pipeline log, last lines. The PHP page reads var/log of the Magento install; here the default is the
// repo's var/log, and MARKETING_CRON_LOG overrides it (set it when the log lives elsewhere on a deployment).
export const MARKETING_LOG_LINES = 30;
export const MARKETING_LOG_DEFAULT = resolve(fileURLToPath(new URL("../../var/log/marketing-cron.log", import.meta.url)));

export type MarketingLogTail = { found: boolean; lines: string[] };

// The path is not returned to the browser: it is a server location.
export function marketingLogTail(path: string = process.env.MARKETING_CRON_LOG || MARKETING_LOG_DEFAULT): MarketingLogTail {
  if (!existsSync(path)) return { found: false, lines: [] };
  const all = readFileSync(path, "utf8").split(/\r?\n/);
  while (all.length && all[all.length - 1] === "") all.pop();
  return { found: true, lines: all.slice(-MARKETING_LOG_LINES) };
}

export const CRON_RUN_LIMIT = 100;

export type CronRun = {
  id: number; jobCode: string; status: string; scheduledAt: string; executedAt: string; finishedAt: string; messages: string;
};
export type CronStatus = {
  lastExecutedAt: string;     // newest executed_at across all jobs; "" if none
  overduePending: number;     // pending runs scheduled more than 30 minutes ago
  errorsLastDay: number;      // runs with status error scheduled in the last 24 hours
  runs: CronRun[];            // latest CRON_RUN_LIMIT runs, newest first
};

export async function cronStatus(): Promise<CronStatus> {
  const [hb] = await q<{ last_exec: string | null; pending_n: number; err_n: number }>(
    `SELECT DATE_FORMAT(MAX(executed_at), '%Y-%m-%d %H:%i') AS last_exec,
            SUM(CASE WHEN status = 'pending' AND scheduled_at < NOW() - INTERVAL 30 MINUTE THEN 1 ELSE 0 END) AS pending_n,
            SUM(CASE WHEN status = 'error' AND scheduled_at > NOW() - INTERVAL 1 DAY THEN 1 ELSE 0 END) AS err_n
       FROM cron_schedule`, []);
  const runs = await q<{ schedule_id: number; job_code: string; status: string; messages: string | null;
    scheduled_at: string | null; executed_at: string | null; finished_at: string | null }>(
    `SELECT schedule_id, job_code, status, messages,
            DATE_FORMAT(scheduled_at, '%Y-%m-%d %H:%i:%s') AS scheduled_at,
            DATE_FORMAT(executed_at, '%Y-%m-%d %H:%i:%s') AS executed_at,
            DATE_FORMAT(finished_at, '%Y-%m-%d %H:%i:%s') AS finished_at
       FROM cron_schedule ORDER BY schedule_id DESC LIMIT ?`, [CRON_RUN_LIMIT]);
  return {
    lastExecutedAt: hb?.last_exec ?? "",
    overduePending: Number(hb?.pending_n ?? 0),
    errorsLastDay: Number(hb?.err_n ?? 0),
    runs: runs.map((r) => ({
      id: Number(r.schedule_id), jobCode: r.job_code, status: r.status,
      scheduledAt: r.scheduled_at ?? "", executedAt: r.executed_at ?? "", finishedAt: r.finished_at ?? "",
      messages: r.messages ?? "",
    })),
  };
}
