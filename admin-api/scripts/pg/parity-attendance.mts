// Parity check: the E-Attendance reads and the certificate roster, run through the MySQL source and the PostgreSQL
// source (src/pg/attendancePg.ts) on the same fixture. Run 880960 has a Course Date on its order, enrolments, marks and a
// certificate; run 880961 has no order and a handover link with sessions, so its marks come from the attendance rows.
// Walk-ins, present counts and the threshold config are included. Fixture rows are removed in a finally block that
// also runs when seeding fails.
//   node --env-file=.env --import tsx scripts/pg/parity-attendance.mts
import { q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import { attendanceView, mysqlAttendanceSource, type AttendanceSource } from "../../src/attendance.js";
import { certificateRoster } from "../../src/certificates.js";
import { pgAttendanceSource } from "../../src/pg/attendancePg.js";

type Db = { name: string; run: <T = any>(sql: string, params?: unknown[]) => Promise<T[]> };
const mysql: Db = { name: "mysql", run: (sql, params) => q(sql, params) };
const postgres: Db = { name: "postgres", run: (sql, params) => pq(sql, params) };

const RUNS = [880960, 880961];
const SESSIONS_JSON = JSON.stringify([
  { key: "h1", date: "2027-02-01", start_time: "09:00", end_time: "13:00" },
  { key: "h2", date: "2027-02-02", start_time: "14:00", end_time: "18:00" },
]);

async function clean(db: Db) {
  await db.run("DELETE FROM mmd_course_run_certificate WHERE run_id IN (880960, 880961)");
  await db.run("DELETE FROM mmd_course_run_attendance WHERE run_id IN (880960, 880961)");
  await db.run("DELETE FROM course_run_enrolments WHERE run_id IN (880960, 880961)");
  await db.run("DELETE FROM mmd_tms_run_link WHERE run_id IN (880960, 880961)");
  await db.run("DELETE FROM course_runs WHERE run_id IN (880960, 880961)");
  await db.run("DELETE FROM sales_flat_order_item WHERE item_id = 880960");
  await db.run("DELETE FROM sales_flat_order WHERE entity_id = 880960");
  await db.run("DELETE FROM core_config_data WHERE scope = 'default' AND scope_id = 0 AND path = 'mmd/certificate/attendance_threshold_pct'");
}

async function seed(db: Db) {
  await db.run(
    `INSERT INTO course_runs (run_id, class_id, product_id, course_sku, trainer_option_id, course_start_date, course_end_date, course_start_time, course_end_time, vacancy, created_by)
     VALUES (880960, 'C880960', 880960, 'C880960', 0, '2027-01-10', '2027-01-11', '09:00:00', '18:00:00', 'A', 'parity'),
            (880961, 'C880961', 880961, 'C880961', 0, '2027-02-01', '2027-02-03', '09:30:00', '17:00:00', 'A', 'parity')`);
  await db.run("INSERT INTO sales_flat_order (entity_id, state, created_at, increment_id, customer_email, customer_firstname, customer_lastname) VALUES (880960, 'processing', '2026-12-15 09:00:00', 'PARA880960', 'ann@parity.test', 'Ann', 'Tan')");
  const options = 'a:1:{s:7:"options";a:1:{i:0;a:2:{s:5:"label";s:11:"Course Date";s:5:"value";s:14:"10/11 Jan 2027";}}}';
  await db.run(
    "INSERT INTO sales_flat_order_item (item_id, order_id, product_id, parent_item_id, product_options, qty_ordered, created_at, updated_at) VALUES (880960, 880960, 880960, NULL, ?, 1, NOW(), NOW())",
    [options]);
  await db.run("INSERT INTO course_run_enrolments (product_id, run_id, learner_email, learner_name, learner_phone) VALUES (880960, 880960, 'ann@parity.test', 'Ann Tan', '81234567')");
  await db.run(
    `INSERT INTO mmd_course_run_attendance (run_id, class_id, learner_email, session_key, learner_name, is_present, minutes_attended, reason_of_absence, is_walkin) VALUES
       (880960, 'C880960', 'ann@parity.test', 'd1am', 'Ann Tan', 1, 30, '', 0),
       (880960, 'C880960', 'ann@parity.test', 'd1pm', 'Ann Tan', 0, NULL, 'MC', 0),
       (880960, 'C880960', 'walk@parity.test', 'd2pm', 'Walk In', 1, NULL, '', 1),
       (880961, 'C880961', 'ann@parity.test', 'h1', 'Ann Tan', 1, NULL, '', 0)`);
  await db.run(
    `INSERT INTO mmd_course_run_certificate (run_id, class_id, course_sku, course_title, learner_email, learner_name, token, status, cert_no, sent_at)
     VALUES (880960, 'C880960', 'C880960', 'Parity', 'ann@parity.test', 'Ann Tan', 'parity-tok-880960', 'sent', 'SG880960-001', '2026-12-20 10:00:00')`);
  await db.run(
    "INSERT INTO mmd_tms_run_link (provider_id, source_run_key, run_id, course_code, revision, snapshot_hash, sessions_json, synced_at, active, result_json) VALUES ('1', 'parity-880961', 880961, 'C880961', 1, 'parity', ?, '2026-12-30 09:00:00', 0, '{}')",
    [SESSIONS_JSON]);
  await db.run("INSERT INTO core_config_data (scope, scope_id, path, value) VALUES ('default', 0, 'mmd/certificate/attendance_threshold_pct', '50')");
}

async function snapshot(src: AttendanceSource) {
  return {
    "view with order dates": await attendanceView(880960, src),
    "view with handover link": await attendanceView(880961, src),
    "view missing run": await attendanceView(880999, src),
    "certificates, run with a certificate": await certificateRoster(880960, src),
    "certificates, run without": await certificateRoster(880961, src),
  };
}

function firstDiff(a: any, b: any, path = ""): string | null {
  if (JSON.stringify(a) === JSON.stringify(b)) return null;
  if (a && b && typeof a === "object" && typeof b === "object") {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const d = firstDiff(a[k], b[k], `${path}.${k}`);
      if (d) return d;
    }
  }
  return `${path}: mysql=${JSON.stringify(a)} postgres=${JSON.stringify(b)}`;
}

async function main() {
  let failures = 0;
  let steps = 0;
  try {
    await clean(mysql);
    await clean(postgres);
    await seed(mysql);
    await seed(postgres);
    const mine = await snapshot(mysqlAttendanceSource);
    const theirs = await snapshot(pgAttendanceSource);
    steps = Object.keys(mine).length;
    for (const key of Object.keys(mine)) {
      const d = firstDiff((mine as any)[key], (theirs as any)[key]);
      if (d) { failures++; console.log(`DIFF ${key}: ${d.slice(0, 400)}`); }
    }
    console.log(`compared ${steps} reads, ${failures} difference(s)`);
    console.log("postgres handover view sessions:", JSON.stringify((theirs as any)["view with handover link"]?.sessionSource));
  } finally {
    await clean(mysql);
    await clean(postgres);
  }
  process.exit(failures ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(2); });
