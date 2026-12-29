// PostgreSQL port of the Admin Dashboard counts (src/adminDashboard.ts). The four buckets and the site date are the MySQL
// module's. SUM over a boolean is written as a CASE, since PostgreSQL does not sum booleans.

import { pq } from "../pgdb.js";
import { siteToday } from "../classes.js";
import type { AdminDashboard } from "../adminDashboard.js";

export async function adminDashboardPg(): Promise<AdminDashboard> {
  const today = siteToday();
  const [counts] = await pq<{ ongoing: string | null; upcoming: string | null; completed: string | null }>(
    `SELECT
       SUM(CASE WHEN cr.course_start_date <= ? AND (cr.course_end_date IS NULL OR cr.course_end_date >= ?) THEN 1 ELSE 0 END) AS ongoing,
       SUM(CASE WHEN cr.course_start_date > ? THEN 1 ELSE 0 END) AS upcoming,
       SUM(CASE WHEN cr.course_end_date < ? THEN 1 ELSE 0 END) AS completed
       FROM course_runs cr
      WHERE cr.course_start_date IS NOT NULL`,
    [today, today, today, today],
  );
  const [learners] = await pq<{ n: number }>(
    `SELECT COUNT(*) AS n
       FROM course_run_enrolments e
       JOIN course_runs cr ON cr.run_id = e.run_id
      WHERE cr.course_start_date IS NOT NULL
        AND cr.course_start_date <= ? AND (cr.course_end_date IS NULL OR cr.course_end_date >= ?)`,
    [today, today],
  );
  return {
    today,
    ongoing: Number(counts?.ongoing ?? 0),
    upcoming: Number(counts?.upcoming ?? 0),
    completed: Number(counts?.completed ?? 0),
    learnersOngoing: Number(learners?.n ?? 0),
  };
}
