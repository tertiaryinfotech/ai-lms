// Loads the Advance Safe categories, blog posts, CMS pages and FAQs from the storefront's data files.
// Idempotent: re-running updates the same rows (keyed by slug, or by position for FAQs).
// Run after sql/pg/advsafe-content.sql:
//   node --env-file=.env --import tsx scripts/pg/seed-advsafe-content.mts
import { CATEGORIES } from "../../../advsafe-site/src/data/courses.ts";
import { BLOG_POSTS } from "../../../advsafe-site/src/data/cmsPages.ts";
import { CMS_POSTS } from "../../../advsafe-site/src/data/cmsPosts.ts";
import { CMS_PAGES } from "../../../advsafe-site/src/data/cmsSite.ts";
import { FAQS } from "../../../advsafe-site/src/StaticPages.tsx";
import { pgPool } from "../../src/pgdb.js";

const client = await pgPool.connect();
try {
  await client.query("BEGIN");

  let categories = 0;
  for (const [i, c] of CATEGORIES.entries()) {
    await client.query(
      `INSERT INTO as_category (slug, name, sort_order) VALUES ($1, $2, $3)
       ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, sort_order = EXCLUDED.sort_order, updated_at = now()`,
      [c.slug, c.name, i + 1],
    );
    categories++;
  }

  let posts = 0;
  let postsWithoutBody = 0;
  for (const [i, p] of BLOG_POSTS.entries()) {
    const body = CMS_POSTS["post-" + p.slug] ?? CMS_POSTS[p.slug];
    if (!body) postsWithoutBody++;
    await client.query(
      `INSERT INTO as_blog_post (slug, title, post_date, excerpt, image, blocks, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
       ON CONFLICT (slug) DO UPDATE SET title = EXCLUDED.title, post_date = EXCLUDED.post_date,
         excerpt = EXCLUDED.excerpt, image = EXCLUDED.image, blocks = EXCLUDED.blocks,
         sort_order = EXCLUDED.sort_order, updated_at = now()`,
      [p.slug, p.title, p.date, p.excerpt, p.image, JSON.stringify(body?.blocks ?? []), i + 1],
    );
    posts++;
  }

  let pages = 0;
  for (const [i, [slug, page]] of Object.entries(CMS_PAGES).entries()) {
    await client.query(
      `INSERT INTO as_cms_page (slug, title, banner, blocks, sort_order)
       VALUES ($1, $2, $3, $4::jsonb, $5)
       ON CONFLICT (slug) DO UPDATE SET title = EXCLUDED.title, banner = EXCLUDED.banner,
         blocks = EXCLUDED.blocks, sort_order = EXCLUDED.sort_order, updated_at = now()`,
      [slug, page.title, page.banner, JSON.stringify(page.blocks), i + 1],
    );
    pages++;
  }

  // FAQs have no slug: the seed replaces the list, so re-running gives the same 1..n rows.
  await client.query("DELETE FROM as_faq");
  for (const [i, f] of FAQS.entries()) {
    await client.query(
      `INSERT INTO as_faq (question, answer, sort_order) VALUES ($1, $2, $3)`,
      [f.q, f.a, i + 1],
    );
  }

  await client.query("COMMIT");
  console.log(`OK categories=${categories} blog_posts=${posts} (without body=${postsWithoutBody}) cms_pages=${pages} faqs=${FAQS.length}`);
} catch (err) {
  await client.query("ROLLBACK");
  throw err;
} finally {
  client.release();
  await pgPool.end();
}
