// A trainer may open only the classes whose trainer account is themselves (course_runs.trainer_user_id), the same
// rule as the PHP admin's trainer scope. Used by the attendance and certificate views for the trainer role.

import { q } from "./db.js";
import { pq } from "./pgdb.js";

const PG = process.env.DB_DIALECT === "pg";

export async function trainerOwnsRun(userId: number, runId: number): Promise<boolean> {
  if (!Number.isInteger(runId) || runId <= 0) return false;
  const sql = "SELECT trainer_user_id FROM course_runs WHERE run_id = ?";
  const rows = PG ? await pq<{ trainer_user_id: number | null }>(sql, [runId]) : await q<{ trainer_user_id: number | null }>(sql, [runId]);
  return rows.length > 0 && Number(rows[0].trainer_user_id) === userId;
}
