// Local dev DB only: three TST classes (ongoing, upcoming, completed) and two learners on the ongoing one.
import { pool, q } from "./src/db.js";
const action = process.argv[2];
const RUNS = [
  { cid: "C990901", start: "2026-12-20", end: "2027-01-10", label: "ongoing" },
  { cid: "C990902", start: "2027-02-01", end: "2027-02-02", label: "upcoming" },
  { cid: "C990903", start: "2026-11-01", end: "2026-11-02", label: "completed" },
];
if (action === "seed") {
  for (const r of RUNS) {
    await pool.query(
      "INSERT IGNORE INTO course_runs (product_id, course_sku, course_start_date, course_end_date, class_id) VALUES (0, ?, ?, ?, ?)",
      [`TST-${r.label}`, r.start, r.end, r.cid]);
  }
  const [ongoing] = await q<{ run_id: number }>("SELECT run_id FROM course_runs WHERE class_id = 'C990901'");
  await pool.query(
    "INSERT IGNORE INTO course_run_enrolments (product_id, run_id, learner_email, learner_name) VALUES (0, ?, 'tst-ann-990901@regs.test', 'TST Ann'), (0, ?, 'tst-ben-990901@regs.test', 'TST Ben')",
    [ongoing.run_id, ongoing.run_id]);
  console.log("seeded");
} else if (action === "clean") {
  const ids = (await q<{ run_id: number }>("SELECT run_id FROM course_runs WHERE class_id IN ('C990901','C990902','C990903')")).map((x) => x.run_id);
  if (ids.length) {
    await q("DELETE FROM course_run_enrolments WHERE run_id IN (?)", [ids]);
    await q("DELETE FROM course_runs WHERE run_id IN (?)", [ids]);
  }
  console.log("removed", ids.length, "test classes");
}
process.exit(0);
