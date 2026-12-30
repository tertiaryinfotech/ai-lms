// Round-trip check of the Advance Safe course editor's save (PostgreSQL). Edits one course, reads it back,
// restores it, and checks that bad input is refused and a missing course is not found.
//   node --env-file=.env --import tsx scripts/pg/check-advsafe-course-edit.mts
import { getAdvsafeCourse, updateAdvsafeCourse, checkAdvsafeCourse } from "../../src/pg/coursesPg.js";
import { pgPool } from "../../src/pgdb.js";

const fails: string[] = [];
const [first] = (await pgPool.query("SELECT id FROM as_course ORDER BY sort_order LIMIT 1")).rows;
const before = await getAdvsafeCourse(Number(first.id));
if (!before) { console.log("FAIL: no course to test"); process.exit(1); }

const edited = await updateAdvsafeCourse(before.id, { ...before, title: before.title + " (edit check)", outcomes: ["One", "Two"] });
if (!edited || !edited.title.endsWith("(edit check)")) fails.push("title not saved");
if (!edited || edited.outcomes.join("|") !== "One|Two") fails.push("outcomes not saved");

const restored = await updateAdvsafeCourse(before.id, before);
if (!restored || JSON.stringify(restored) !== JSON.stringify(before)) fails.push("restore did not match the original");

for (const bad of [{ ...before, title: "" }, { ...before, category: "cooking" }]) {
  try { checkAdvsafeCourse(bad); fails.push("bad input accepted"); } catch { /* expected */ }
}
if ((await getAdvsafeCourse(999999)) !== null) fails.push("missing course not null");

console.log(fails.length ? `FAIL: ${fails.join("; ")}` : "OK: course save round-trip, validation and not-found");
await pgPool.end();
process.exit(fails.length ? 1 : 0);
