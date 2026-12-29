// Marketing → Blog & SMM → Blog Posts (read only) against the local dev database. Seeds two posts with a unique slug
// (a published one and a draft with a CTA course), then removes exactly those rows.
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { listBlogPosts } from "../src/routeDb.js";
import { closeDb, insertId, query } from "./support/dialect.js";

const SLUG = "tst-blog-990987";
const ids: number[] = [];

before(async () => {
  ids.push(await insertId(
    `INSERT INTO mmd_blog_post (title, url_key, status, published_at, likes, created_at, updated_at)
     VALUES ('TST Blog Published 990987', ?, 1, NOW(), 7, NOW(), NOW())`,
    `INSERT INTO mmd_blog_post (title, url_key, status, published_at, likes, created_at, updated_at)
     VALUES ('TST Blog Published 990987', ?, 1, NOW(), 7, NOW(), NOW()) RETURNING post_id`,
    [`${SLUG}-pub`]));
  ids.push(await insertId(
    `INSERT INTO mmd_blog_post (title, url_key, status, related_skus, likes, created_at, updated_at)
     VALUES ('TST Blog Draft 990987', ?, 0, 'C138', 0, NOW(), NOW())`,
    `INSERT INTO mmd_blog_post (title, url_key, status, related_skus, likes, created_at, updated_at)
     VALUES ('TST Blog Draft 990987', ?, 0, 'C138', 0, NOW(), NOW()) RETURNING post_id`,
    [`${SLUG}-draft`]));
});

after(async () => {
  for (const id of ids) await query("DELETE FROM mmd_blog_post WHERE post_id = ?", [id]);
  await closeDb();
});

test("each post shows its status label, likes and CTA courses", async () => {
  const r = await listBlogPosts({ q: SLUG });
  const pub = r.rows.find((x) => x.slug === `${SLUG}-pub`);
  const draft = r.rows.find((x) => x.slug === `${SLUG}-draft`);
  assert.ok(pub && draft, "both seeded posts are found by slug search");
  assert.equal(pub!.status, "Published");
  assert.equal(pub!.statusCode, 1);
  assert.equal(pub!.likes, 7);
  assert.equal(draft!.status, "Draft");
  assert.equal(draft!.ctaCourses, "C138");
});

test("the status filter keeps only the chosen status, and the search keeps only matching posts", async () => {
  const drafts = await listBlogPosts({ q: SLUG, status: 0 });
  assert.deepEqual(drafts.rows.map((x) => x.slug), [`${SLUG}-draft`]);
  const none = await listBlogPosts({ q: "no-such-blog-990987-zzz" });
  assert.equal(none.total, 0);
  assert.equal(none.pages, 1);
});
