// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
// Certificate roster (read only) against the local dev database. Seeds one class with four sessions, three enrolled
// learners (present in 3, 1 and 0 sessions; the last one already has a sent certificate) and one walk-in.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { meetsAttendance } from "../src/certificates.js";
import { certificateRoster } from "../src/routeDb.js";
import { closeDb, query } from "./support/dialect.js";

const RUN = 990971;
const PRODUCT = 990971;
let inserted = false;

before(async () => {
  await query("INSERT INTO course_runs (run_id, class_id, product_id, course_sku, course_start_date, course_end_date, course_start_time, course_end_time) VALUES (?, 'C990971', ?, 'C990971', '2026-08-03', '2026-08-04', '09:30:00', '18:00:00')", [RUN, PRODUCT]);
  inserted = true;
  for (const [email, name] of [["cert-a@example.test", "Ann"], ["cert-b@example.test", "Ben"], ["cert-c@example.test", "Cat"]]) {
    await query("INSERT INTO course_run_enrolments (product_id, run_id, learner_email, learner_name) VALUES (?, ?, ?, ?)", [PRODUCT, RUN, email, name]);
  }
  const marks: [string, string, number][] = [
    ["cert-a@example.test", "d1am", 1], ["cert-a@example.test", "d1pm", 1], ["cert-a@example.test", "d2am", 1], ["cert-a@example.test", "d2pm", 0],
    ["cert-b@example.test", "d1am", 1],
  ];
  for (const [email, key, present] of marks) {
    await query("INSERT INTO mmd_course_run_attendance (run_id, class_id, learner_email, session_key, learner_name, is_present, is_walkin) VALUES (?, 'C990971', ?, ?, 'x', ?, 0)", [RUN, email, key, present]);
  }
  await query("INSERT INTO mmd_course_run_attendance (run_id, class_id, learner_email, session_key, learner_name, is_present, is_walkin) VALUES (?, 'C990971', 'walk-cert@example.test', 'd2am', 'Walk Cert', 1, 1)", [RUN]);
  await query("INSERT INTO mmd_course_run_certificate (run_id, class_id, course_sku, course_title, learner_email, learner_name, token, status, cert_no, sent_at) VALUES (?, 'C990971', 'C990971', 'Test', 'cert-c@example.test', 'Cat', ?, 'sent', 'SG990971-001', NOW())", [RUN, `tok-${RUN}`]);
});

after(async () => {
  await query("DELETE FROM mmd_course_run_certificate WHERE run_id = ?", [RUN]);
  await query("DELETE FROM mmd_course_run_attendance WHERE run_id = ?", [RUN]);
  await query("DELETE FROM course_run_enrolments WHERE run_id = ?", [RUN]);
  if (inserted) await query("DELETE FROM course_runs WHERE run_id = ?", [RUN]);
  await closeDb();
});

test("the threshold is a percentage of the class sessions, inclusive", () => {
  assert.equal(meetsAttendance(3, 4, 60), true, "75% meets 60%");
  assert.equal(meetsAttendance(2, 4, 60), false, "50% is below 60%");
  assert.equal(meetsAttendance(3, 5, 60), true, "exactly 60% meets 60%");
});

test("each learner has sessions present, a percentage and any certificate; walk-ins are listed", async () => {
  const roster = await certificateRoster(RUN);
  assert.ok(roster);
  assert.equal(roster!.totalSessions, 4);
  assert.equal(roster!.thresholdPct, 60, "no threshold is set in the dev DB, so the default applies");
  const by = (e: string) => roster!.learners.find((l) => l.email === e)!;
  assert.equal(by("cert-a@example.test").presentSessions, 3);
  assert.equal(by("cert-a@example.test").attendancePct, 75);
  assert.equal(by("cert-a@example.test").meetsAttendance, true);
  assert.equal(by("cert-b@example.test").meetsAttendance, false);
  assert.equal(by("cert-b@example.test").attendancePct, 25);
  assert.equal(by("cert-c@example.test").certStatus, "sent");
  assert.equal(by("cert-c@example.test").certNo, "SG990971-001");
  assert.equal(by("walk-cert@example.test").presentSessions, 1);
  assert.equal(roster!.learners.length, 4);
});

test("an unknown class gives null", async () => {
  assert.equal(await certificateRoster(999999999), null);
});
