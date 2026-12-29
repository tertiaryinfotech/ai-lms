// PostgreSQL port of the Blog Posts list (src/blogPosts.ts). The status labels, paging and row mapping are the MySQL
// module's; the SQL differs by ILIKE for the search and to_char for the dates.

import { pq } from "../pgdb.js";
import { BLOG_PAGE_SIZE, BLOG_STATUS_LABELS, type BlogPostList, type BlogPostRow } from "../blogPosts.js";

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export async function listBlogPostsPg(opts: { q?: string; status?: number; page?: number }): Promise<BlogPostList> {
  const term = (opts.q ?? "").trim();
  const clauses: string[] = [];
  const params: (string | number)[] = [];
  if (term) {
    clauses.push("(title ILIKE ? OR url_key ILIKE ?)");
    const like = `%${escapeLike(term)}%`;
    params.push(like, like);
  }
  if (opts.status !== undefined && BLOG_STATUS_LABELS[opts.status] !== undefined) {
    clauses.push("status = ?");
    params.push(opts.status);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const [count] = await pq<{ n: number }>(`SELECT COUNT(*) AS n FROM mmd_blog_post ${where}`, params);
  const total = Number(count?.n ?? 0);
  const pages = total > 0 ? Math.ceil(total / BLOG_PAGE_SIZE) : 1;
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1) || 1), pages);
  const rows = await pq<{ post_id: number; title: string | null; url_key: string | null; status: number; scheduled_publish_at: string | null;
    published_at: string | null; updated_at: string | null; likes: number | null; related_skus: string | null }>(
    `SELECT post_id, title, url_key, status,
            to_char(scheduled_publish_at, 'YYYY-MM-DD HH24:MI') AS scheduled_publish_at,
            to_char(published_at, 'YYYY-MM-DD HH24:MI') AS published_at,
            to_char(updated_at, 'YYYY-MM-DD HH24:MI') AS updated_at,
            likes, related_skus
       FROM mmd_blog_post ${where}
      ORDER BY post_id DESC LIMIT ? OFFSET ?`, [...params, BLOG_PAGE_SIZE, (page - 1) * BLOG_PAGE_SIZE]);
  return {
    page, pages, total,
    rows: rows.map((r): BlogPostRow => ({
      id: Number(r.post_id), title: r.title ?? "", slug: r.url_key ?? "",
      status: BLOG_STATUS_LABELS[Number(r.status)] ?? String(r.status), statusCode: Number(r.status),
      scheduledFor: r.scheduled_publish_at ?? "", publishedAt: r.published_at ?? "", updatedAt: r.updated_at ?? "",
      likes: Number(r.likes ?? 0), ctaCourses: r.related_skus ?? "",
    })),
  };
}
