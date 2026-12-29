// Parity check: the Blog Posts list (src/blogPosts.ts, MySQL) against src/pg/blogPostsPg.ts (PostgreSQL).
// Fixture: four posts with the "parity-blog" slug prefix (published, draft, scheduled with a time, pending review with a
// % in the title), removed in a finally block. Each filter runs on both databases; rows are compared without database ids
// (the fixture posts are matched by slug). A guard checks the fixture count per filter.
//   node --env-file=.env --import tsx scripts/pg/parity-blog-posts.mts
import { pool, q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import * as blog from "../../src/blogPosts.js";
import { listBlogPostsPg } from "../../src/pg/blogPostsPg.js";

type Db = { name: string; run: (sql: string, params?: unknown[]) => Promise<any[]>; insert: (sql: string, params: unknown[], pk: string) => Promise<number> };
const mysql: Db = {
  name: "mysql",
  run: (sql, params) => q(sql, params),
  insert: async (sql, params) => Number((await pool.query<any>(sql, params))[0].insertId),
};
const postgres: Db = {
  name: "postgres",
  run: (sql, params) => pq(sql, params),
  insert: async (sql, params, pk) => Number((await pq<any>(`${sql} RETURNING ${pk}`, params))[0][pk]),
};

async function clean(db: Db) {
  await db.run("DELETE FROM mmd_blog_post WHERE url_key LIKE 'parity-blog-%'");
}

async function seed(db: Db) {
  const post = (title: string, slug: string, status: number, scheduled: string | null, published: string | null, likes: number, skus: string | null) =>
    db.run(`INSERT INTO mmd_blog_post (title, url_key, status, scheduled_publish_at, published_at, likes, related_skus, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, '2026-12-01 09:00:00', '2026-12-20 10:30:00')`,
      [title, slug, status, scheduled, published, likes, skus]);
  await post("Parity Python Guide", "parity-blog-python", 1, null, "2026-12-15", 4, "TGS-990991,C990991");
  await post("Parity draft 100% done", "parity-blog-draft", 0, null, null, 0, null);
  await post("Parity Excel scheduled", "parity-blog-scheduled", 3, "2027-01-05 09:00:00", null, 2, "C990992");
  await post("parity Review Pending", "parity-blog-review", 2, null, null, 1, null);
}

let failures = 0;
function check(label: string, a: unknown, b: unknown) {
  const same = JSON.stringify(a) === JSON.stringify(b);
  if (!same) failures++;
  console.log(`${same ? "OK  " : "DIFF"} ${label}`);
  if (!same) { console.log("  mysql:    " + JSON.stringify(a).slice(0, 500)); console.log("  postgres: " + JSON.stringify(b).slice(0, 500)); }
}

/** Drops the database id; the fixture rows are kept by their order (newest id first) and their slugs. */
const noId = (list: { rows: { id: number }[] } & Record<string, unknown>) => ({ ...list, rows: list.rows.map(({ id, ...r }) => r) });

async function main() {
  await clean(mysql);
  await clean(postgres);
  try {
    await seed(mysql);
    await seed(postgres);
    const cases: { label: string; opts: { q?: string; status?: number; page?: number }; expect: number }[] = [
      { label: "term parity-blog", opts: { q: "parity-blog" }, expect: 4 },
      { label: "term PARITY (case-insensitive)", opts: { q: "PARITY" }, expect: 4 },
      { label: "term 100% (escaped, matches the draft title)", opts: { q: "100%" }, expect: 1 },
      { label: "term parity-blog, published", opts: { q: "parity-blog", status: 1 }, expect: 1 },
      { label: "term parity-blog, scheduled", opts: { q: "parity-blog", status: 3 }, expect: 1 },
      { label: "term parity-blog, page 9 (clamped)", opts: { q: "parity-blog", page: 9 }, expect: 4 },
      { label: "no term, status pending review", opts: { status: 2 }, expect: -1 },
    ];
    for (const c of cases) {
      const m = noId(await blog.listBlogPosts(c.opts));
      const p = noId(await listBlogPostsPg(c.opts));
      check(c.label, m, p);
      // Term queries have a fixed fixture total; the status-only query also counts real rows, so it is not checked.
      if (c.expect >= 0 && m.total !== c.expect) {
        failures++;
        console.log(`DIFF ${c.label}: ${m.total} rows, expected ${c.expect}`);
      }
    }
  } finally {
    await clean(mysql);
    await clean(postgres);
  }
  await pool.end();
  console.log(failures ? `${failures} difference(s)` : "parity OK");
  process.exitCode = failures ? 1 : 0;
}

main().catch(async (e) => { console.error(e); process.exitCode = 1; await pool.end(); });
