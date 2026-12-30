// Writes sql/pg/advsafe-content-seed.sql: the Advance Safe categories, blog posts, CMS pages and FAQs as SQL,
// for running in the Neon SQL Editor (same approach as advsafe-courses-seed.sql). Re-runnable: upserts by slug; FAQs are replaced.
//   node --import tsx scripts/pg/build-advsafe-content-seed.mts
import { writeFileSync } from "node:fs";
import { CATEGORIES } from "../../../advsafe-site/src/data/courses.ts";
import { BLOG_POSTS } from "../../../advsafe-site/src/data/cmsPages.ts";
import { CMS_POSTS } from "../../../advsafe-site/src/data/cmsPosts.ts";
import { CMS_PAGES } from "../../../advsafe-site/src/data/cmsSite.ts";
import { FAQS } from "../../../advsafe-site/src/StaticPages.tsx";

const q = (v: string): string => {
  if (v.includes("$q$")) throw new Error("text contains the quote tag");
  return `$q$${v}$q$`;
};

const out: string[] = ["BEGIN;"];
CATEGORIES.forEach((c, i) => out.push(
  `INSERT INTO as_category (slug, name, sort_order) VALUES (${q(c.slug)}, ${q(c.name)}, ${i + 1}) ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, sort_order = EXCLUDED.sort_order, updated_at = now();`));
BLOG_POSTS.forEach((p, i) => {
  const body = CMS_POSTS["post-" + p.slug] ?? CMS_POSTS[p.slug];
  out.push(`INSERT INTO as_blog_post (slug, title, post_date, excerpt, image, blocks, sort_order) VALUES (${q(p.slug)}, ${q(p.title)}, ${q(p.date)}, ${q(p.excerpt)}, ${q(p.image)}, ${q(JSON.stringify(body?.blocks ?? []))}::jsonb, ${i + 1}) ON CONFLICT (slug) DO UPDATE SET title = EXCLUDED.title, post_date = EXCLUDED.post_date, excerpt = EXCLUDED.excerpt, image = EXCLUDED.image, blocks = EXCLUDED.blocks, sort_order = EXCLUDED.sort_order, updated_at = now();`);
});
Object.entries(CMS_PAGES).forEach(([slug, page], i) => out.push(
  `INSERT INTO as_cms_page (slug, title, banner, blocks, sort_order) VALUES (${q(slug)}, ${q(page.title)}, ${q(page.banner)}, ${q(JSON.stringify(page.blocks))}::jsonb, ${i + 1}) ON CONFLICT (slug) DO UPDATE SET title = EXCLUDED.title, banner = EXCLUDED.banner, blocks = EXCLUDED.blocks, sort_order = EXCLUDED.sort_order, updated_at = now();`));
out.push("DELETE FROM as_faq;");
FAQS.forEach((f, i) => out.push(`INSERT INTO as_faq (question, answer, sort_order) VALUES (${q(f.q)}, ${q(f.a)}, ${i + 1});`));
out.push("COMMIT;");

writeFileSync("sql/pg/advsafe-content-seed.sql", out.join("\n") + "\n");
console.log("statements", out.length - 2);
