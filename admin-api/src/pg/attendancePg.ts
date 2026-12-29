// PostgreSQL source for the E-Attendance reads (src/attendance.ts AttendanceSource). The rules are the MySQL module's and
// run unchanged; this file only holds the PostgreSQL queries (to_char for DATE_FORMAT, the same columns and filters).

import { pq } from "../pgdb.js";
import type {
  AttendanceCountRow, AttendanceRow, AttendanceSource, CertificateRow, EnrolRow, OrderOptionRow, RunRecord,
} from "../attendance.js";
import { attendanceView } from "../attendance.js";
import { certificateRoster } from "../certificates.js";

export const pgAttendanceSource: AttendanceSource = {
  async runRecord(runId) {
    const [r] = await pq<RunRecord>(
      `SELECT r.run_id, r.class_id, r.product_id, r.course_sku,
              to_char(r.course_start_date, 'YYYY-MM-DD') AS start_ymd, to_char(r.course_end_date, 'YYYY-MM-DD') AS end_ymd,
              r.course_start_time, r.course_end_time
         FROM course_runs r WHERE r.run_id = ?`, [runId]);
    return r ?? null;
  },
  async productName(productId) {
    const [nameAttr] = await pq<{ attribute_id: number }>(
      "SELECT a.attribute_id FROM eav_attribute a JOIN eav_entity_type t ON t.entity_type_id = a.entity_type_id WHERE t.entity_type_code = 'catalog_product' AND a.attribute_code = 'name' LIMIT 1");
    if (!nameAttr) return null;
    const [title] = await pq<{ value: string }>(
      "SELECT value FROM catalog_product_entity_varchar WHERE entity_id = ? AND attribute_id = ? AND store_id = 0", [productId, nameAttr.attribute_id]);
    return title?.value ?? null;
  },
  async productOptions(productId) {
    const rows = await pq<{ product_options: string | null }>(
      `SELECT oi.product_options FROM sales_flat_order_item oi
        WHERE oi.product_id = ? AND oi.parent_item_id IS NULL ORDER BY oi.item_id DESC LIMIT 2000`, [productId]);
    return rows.map((r) => r.product_options);
  },
  async handoverSessionsJson(runId) {
    const [link] = await pq<{ sessions_json: string | null }>("SELECT sessions_json FROM mmd_tms_run_link WHERE run_id = ?", [runId]);
    return link ? link.sessions_json : undefined;
  },
  async orderRosterRows(productId) {
    return pq<OrderOptionRow>(
      `SELECT oi.product_options, o.customer_email, o.customer_firstname, o.customer_lastname
         FROM sales_flat_order_item oi JOIN sales_flat_order o ON o.entity_id = oi.order_id
        WHERE oi.product_id = ? AND oi.parent_item_id IS NULL AND o.state NOT IN ('canceled', 'closed')
        ORDER BY oi.item_id DESC LIMIT 2000`, [productId]);
  },
  async enrolments(runId) {
    return pq<EnrolRow>("SELECT learner_name, learner_email, learner_phone FROM course_run_enrolments WHERE run_id = ? ORDER BY learner_name", [runId]);
  },
  async attendanceRows(runId) {
    return pq<AttendanceRow>(
      `SELECT learner_email, session_key, learner_name, is_present, minutes_attended, reason_of_absence, is_walkin
         FROM mmd_course_run_attendance WHERE run_id = ?`, [runId]);
  },
  async thresholdValue(path) {
    const [row] = await pq<{ value: string | null }>(
      "SELECT value FROM core_config_data WHERE path = ? ORDER BY (scope = 'default') DESC, scope_id LIMIT 1", [path]);
    return row ? row.value : null;
  },
  async attendanceCounts(runId) {
    return pq<AttendanceCountRow>(
      `SELECT LOWER(learner_email) AS e, MAX(learner_name) AS n,
              COUNT(DISTINCT CASE WHEN is_present = 1 THEN session_key END) AS p
         FROM mmd_course_run_attendance WHERE run_id = ? GROUP BY LOWER(learner_email)`, [runId]);
  },
  async certificateRows(runId) {
    return pq<CertificateRow>(
      `SELECT LOWER(learner_email) AS e, status, cert_no, to_char(sent_at, 'YYYY-MM-DD HH24:MI') AS sent_at
         FROM mmd_course_run_certificate WHERE run_id = ?`, [runId]);
  },
};

// Route wrappers: the attendance view and the certificate roster on the PostgreSQL source (the rules are the MySQL modules').
export const attendanceViewPg = (runId: number) => attendanceView(runId, pgAttendanceSource);
export const certificateRosterPg = (runId: number) => certificateRoster(runId, pgAttendanceSource);
