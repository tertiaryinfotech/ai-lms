// Checks the Manage Courses list on PostgreSQL against the Advance Safe course table (as_course).
//   node --env-file=.env --import tsx scripts/pg/check-advsafe-courses.mts
import { listCourses } from "../../src/pg/coursesPg.js";
import { pgPool } from "../../src/pgdb.js";

const all = await listCourses({});
const fails: string[] = [];
if (all.total !== 25) fails.push(`total ${all.total}, expected 25`);
if (all.rows.length !== Math.min(25, all.total)) fails.push(`rows ${all.rows.length}`);
if (!all.rows.every((r) => r.status === "Enabled")) fails.push("expected every course enabled");
const search = await listCourses({ q: "first aid" });
if (search.total < 1) fails.push("search 'first aid' found nothing");
const disabled = await listCourses({ status: "disabled" });
if (disabled.total !== 0) fails.push(`disabled ${disabled.total}, expected 0`);
console.log(all.rows.slice(0, 2));
console.log(fails.length ? `FAIL: ${fails.join("; ")}` : `OK: ${all.total} courses, search and status filters work`);
await pgPool.end();
process.exit(fails.length ? 1 : 0);
