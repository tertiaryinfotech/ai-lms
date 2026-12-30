// Loads the Advance Safe courses and their course-page content from the storefront's data files into as_course.
// Idempotent: re-running updates the same rows (keyed by slug). Run after sql/pg/advsafe-courses.sql.
//   node --env-file=.env --import tsx scripts/pg/seed-advsafe-courses.mts
import { COURSES } from "../../../advsafe-site/src/data/courses.ts";
import { COURSE_DETAILS } from "../../../advsafe-site/src/data/courseDetails.ts";
import { COURSE_CARD } from "../../../advsafe-site/src/data/courseImages.ts";
import { COURSE_BANNERS } from "../../../advsafe-site/src/data/courseBanners.ts";
import { pgPool } from "../../src/pgdb.js";

let n = 0;
for (const [i, c] of COURSES.entries()) {
  const d = COURSE_DETAILS[c.slug];
  const card = COURSE_CARD[c.slug];
  await pgPool.query(
    `INSERT INTO as_course (slug, title, subtitle, category, duration, sort_order, code, fee, excerpt, image, banner, overview, outcomes, outline)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
     ON CONFLICT (slug) DO UPDATE SET title = EXCLUDED.title, subtitle = EXCLUDED.subtitle, category = EXCLUDED.category,
       duration = EXCLUDED.duration, sort_order = EXCLUDED.sort_order, code = EXCLUDED.code, fee = EXCLUDED.fee,
       excerpt = EXCLUDED.excerpt, image = EXCLUDED.image, banner = EXCLUDED.banner, overview = EXCLUDED.overview,
       outcomes = EXCLUDED.outcomes, outline = EXCLUDED.outline, updated_at = now()`,
    [
      c.slug, c.title, c.subtitle, c.category, c.duration, i + 1,
      d?.code ?? "", d?.fee ?? "", card?.excerpt ?? "", card?.image ?? "", COURSE_BANNERS[c.slug] ?? "",
      d?.overview ?? "", JSON.stringify(d?.outcomes ?? []), JSON.stringify(d?.outline ?? []),
    ],
  );
  n++;
}
console.log(`seeded ${n} courses`);
await pgPool.end();
