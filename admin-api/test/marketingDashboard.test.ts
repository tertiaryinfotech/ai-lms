// Marketing → Marketing Dashboard (read only) against the local dev database. Counts are compared before and after
// seeding, so existing rows in the database do not matter. Seeds one lead inside the window, one outside it, and three
// blog posts (published inside the window, unpublished, published long ago), then removes exactly those rows.
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { marketingDashboard } from "../src/routeDb.js";
import { agoSql, closeDb, insertRow, query } from "./support/dialect.js";

const SOURCE = "TST-MKT-990986";
const TITLE = "TST Marketing 990986";
const leadIds: number[] = [];
const postIds: number[] = [];
let before0: Awaited<ReturnType<typeof marketingDashboard>>;

before(async () => {
  before0 = await marketingDashboard();
  const lead = (createdAt: string) => insertRow(
    `INSERT INTO mmd_lead (store_code, name, email, comment, status, created_at, updated_at)
     VALUES (?, 'TST Lead', 'tst-mkt-990986@local.test', '', 'new', ${createdAt}, NOW())`,
    [SOURCE], "lead_id");
  leadIds.push(await lead("NOW()"));
  leadIds.push(await lead(agoSql(60, "DAY")));

  const post = (status: number, publishedAt: string, slug: string) => insertRow(
    `INSERT INTO mmd_blog_post (title, url_key, status, published_at, created_at, updated_at)
     VALUES (?, ?, ?, ${publishedAt}, NOW(), NOW())`,
    [TITLE, slug, status], "post_id");
  postIds.push(await post(1, "NOW()", "tst-mkt-990986-live"));
  postIds.push(await post(0, "NOW()", "tst-mkt-990986-draft"));
  postIds.push(await post(1, agoSql(60, "DAY"), "tst-mkt-990986-old"));
});

after(async () => {
  for (const id of leadIds) await query("DELETE FROM mmd_lead WHERE lead_id = ?", [id]);
  for (const id of postIds) await query("DELETE FROM mmd_blog_post WHERE post_id = ?", [id]);
  await closeDb();
});

test("the leads and blogs counted are those in the last 30 days (only the seeded in-window rows are added)", async () => {
  const after1 = await marketingDashboard();
  assert.equal(after1.leadsLast30d - before0.leadsLast30d, 1, "the lead from 60 days ago is outside the window");
  assert.equal(after1.blogsLast30d - before0.blogsLast30d, 1, "only the published-in-window post counts; drafts and old posts do not");
});

test("leads by source group the seeded lead under its store code", async () => {
  const r = await marketingDashboard();
  const row = r.leadsBySource.find((s) => s.source === SOURCE);
  assert.ok(row, "the seeded source is listed");
  assert.equal(row!.count, 1, "the out-of-window lead is not counted");
});
