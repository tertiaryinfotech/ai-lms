import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { pool, STORE_ID } from "./db.js";
import { findLearner, provisionLearner } from "./learnerAccounts.js";
import { FormError } from "./registrationPricing.js";

interface OpenClass extends RowDataPacket {
  id: number;
  product: number;
}

export type LearnerSignup = { name: string; email: string; classCode: string; run: number };
export const unavailableClass = "That Course Run ID is unavailable or the class has ended. Check it with your course administrator.";

export async function openClass(classCode: string, connection?: PoolConnection) {
  if (!/^C\d{6}$/.test(classCode)) return null;
  const [rows] = await (connection ?? pool).execute<OpenClass[]>(`
    SELECT r.run_id id, r.product_id product FROM course_runs r
      JOIN core_store s ON s.store_id = ? AND s.code = 'singapore'
      JOIN catalog_product_website w ON w.product_id = r.product_id AND w.website_id = s.website_id
      LEFT JOIN mmd_tms_run_link l ON l.run_id = r.run_id
     WHERE r.class_id = ? AND r.course_sku REGEXP '^C[0-9]'
       AND COALESCE(r.course_end_date, r.course_start_date) >= DATE(UTC_TIMESTAMP() + INTERVAL 8 HOUR)
       AND COALESCE(l.active, 1) = 1 LIMIT 1${connection ? " FOR UPDATE" : ""}`, [STORE_ID, classCode]);
  return rows[0] ?? null;
}

/** Shared roster write for verified LMS and future practice-exam signups. */
export async function enrolVerifiedLearner(signup: LearnerSignup) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const run = await openClass(signup.classCode, conn);
    if (!run || run.id !== signup.run) throw new FormError(unavailableClass);
    const [firstname, ...rest] = signup.name.split(" ");
    const lastname = rest.join(" ") || "-";
    await provisionLearner(conn, { firstname, lastname, email: signup.email });
    const account = await findLearner(signup.email, conn, true);
    if (!account) throw new FormError("This email cannot be used for learner signup. Contact your course administrator.");
    await conn.execute(`
      INSERT INTO course_run_enrolments (product_id, run_id, learner_email, learner_name)
      VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE enrolment_id = enrolment_id`,
    [run.product, run.id, account.email, signup.name]);
    await conn.execute(`
      UPDATE mmd_tms_member_link m JOIN mmd_tms_run_link l ON l.link_id = m.link_id
         SET m.independent_membership = 1 WHERE l.run_id = ? AND m.email = ?`, [run.id, account.email]);
    await conn.commit();
    return account;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}
