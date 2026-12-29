// Admin → Admin Dashboard (read only): class counts in the same four buckets as the All / Ongoing / Upcoming /
// Completed Classes lists (classes.ts), and the learners in ongoing classes. Trainer counts are not here yet: they
// need the trainer-matching rules of the PHP dashboard.

import { q } from "./db.js";
import { siteToday } from "./classes.js";

export type AdminDashboard = {
  today: string;
  ongoing: number;
  upcoming: number;
  completed: number;
  learnersOngoing: number;
};

export async function adminDashboard(): Promise<AdminDashboard> {
  const today = siteToday();
  const [counts] = await q<{ ongoing: string | null; upcoming: string | null; completed: string | null }>(
    `SELECT
       SUM(cr.course_start_date <= ? AND (cr.course_end_date IS NULL OR cr.course_end_date >= ?)) AS ongoing,
       SUM(cr.course_start_date > ?) AS upcoming,
       SUM(cr.course_end_date < ?) AS completed
       FROM course_runs cr
      WHERE cr.course_start_date IS NOT NULL`,
    [today, today, today, today],
  );
  const [learners] = await q<{ n: number }>(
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
