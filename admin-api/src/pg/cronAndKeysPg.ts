// PostgreSQL side of the cron status (src/cronJobs.ts), the configured cron jobs (src/cronConfig.ts) and the API summary
// keys (src/apiSummaryKeys.ts). The rules are the MySQL modules'. cronStatus has its own SQL because its windows use
// NOW() - INTERVAL in MySQL; PostgreSQL uses LOCALTIMESTAMP (the database's local time, as the cron rows are written).

import { pq } from "../pgdb.js";
import { CRON_RUN_LIMIT, type CronStatus } from "../cronJobs.js";
import { configuredJobs } from "../cronConfig.js";
import { apiSummary } from "../apiSummaryKeys.js";

const query = (sql: string, params?: unknown[]) => pq(sql, params);

export async function cronStatusPg(): Promise<CronStatus> {
  const [hb] = await pq<{ last_exec: string | null; pending_n: number; err_n: number }>(
    `SELECT to_char(MAX(executed_at), 'YYYY-MM-DD HH24:MI') AS last_exec,
            SUM(CASE WHEN status = 'pending' AND scheduled_at < LOCALTIMESTAMP - INTERVAL '30 minutes' THEN 1 ELSE 0 END) AS pending_n,
            SUM(CASE WHEN status = 'error' AND scheduled_at > LOCALTIMESTAMP - INTERVAL '1 day' THEN 1 ELSE 0 END) AS err_n
       FROM cron_schedule`, []);
  const runs = await pq<{ schedule_id: number; job_code: string; status: string; messages: string | null;
    scheduled_at: string | null; executed_at: string | null; finished_at: string | null }>(
    `SELECT schedule_id, job_code, status, messages,
            to_char(scheduled_at, 'YYYY-MM-DD HH24:MI:SS') AS scheduled_at,
            to_char(executed_at, 'YYYY-MM-DD HH24:MI:SS') AS executed_at,
            to_char(finished_at, 'YYYY-MM-DD HH24:MI:SS') AS finished_at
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

const PG_LAST_RUNS_SQL = `SELECT s.job_code, s.status, to_char(s.executed_at, 'YYYY-MM-DD HH24:MI:SS') AS executed_at, s.messages
       FROM cron_schedule s
       JOIN (SELECT job_code, MAX(schedule_id) AS mid FROM cron_schedule WHERE status <> 'pending' GROUP BY job_code) m
         ON m.mid = s.schedule_id`;

export const configuredJobsPg = () => configuredJobs(query, PG_LAST_RUNS_SQL);
export const apiSummaryPg = () => apiSummary(query);
