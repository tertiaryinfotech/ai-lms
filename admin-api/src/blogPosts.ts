// Marketing → Blog & SMM → Blog Posts (read only): the posts as the PHP grid lists them (mmd_blog_post). The body text is
// not read here, and nothing here creates, edits, reviews or publishes a post. Default order is newest ID first; the PHP
// grid's own default sort is not otherwise specified in its block.

import { q } from "./db.js";

export const BLOG_PAGE_SIZE = 50;

export const BLOG_STATUS_LABELS: Record<number, string> = {
  0: "Draft", 1: "Published", 2: "Pending Review", 3: "Scheduled", 4: "Changes Requested",
};

export type BlogPostRow = {
  id: number; title: string; slug: string; status: string; statusCode: number;
  scheduledFor: string; publishedAt: string; updatedAt: string; likes: number; ctaCourses: string;
};
export type BlogPostList = { page: number; pages: number; total: number; rows: BlogPostRow[] };

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export async function listBlogPosts(opts: { q?: string; status?: number; page?: number }): Promise<BlogPostList> {
  const term = (opts.q ?? "").trim();
  const clauses: string[] = [];
  const params: (string | number)[] = [];
  if (term) {
    clauses.push("(title LIKE ? OR url_key LIKE ?)");
    const like = `%${escapeLike(term)}%`;
    params.push(like, like);
  }
  if (opts.status !== undefined && BLOG_STATUS_LABELS[opts.status] !== undefined) {
    clauses.push("status = ?");
    params.push(opts.status);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const [count] = await q<{ n: number }>(`SELECT COUNT(*) AS n FROM mmd_blog_post ${where}`, params);
  const total = Number(count?.n ?? 0);
  const pages = total > 0 ? Math.ceil(total / BLOG_PAGE_SIZE) : 1;
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1) || 1), pages);
  const rows = await q<{ post_id: number; title: string | null; url_key: string | null; status: number; scheduled_publish_at: string | null;
    published_at: string | null; updated_at: string | null; likes: number | null; related_skus: string | null }>(
    `SELECT post_id, title, url_key, status,
            DATE_FORMAT(scheduled_publish_at, '%Y-%m-%d %H:%i') AS scheduled_publish_at,
            DATE_FORMAT(published_at, '%Y-%m-%d %H:%i') AS published_at,
            DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i') AS updated_at,
            likes, related_skus
       FROM mmd_blog_post ${where}
      ORDER BY post_id DESC LIMIT ? OFFSET ?`, [...params, BLOG_PAGE_SIZE, (page - 1) * BLOG_PAGE_SIZE]);
  return {
    page, pages, total,
    rows: rows.map((r) => ({
      id: Number(r.post_id), title: r.title ?? "", slug: r.url_key ?? "",
      status: BLOG_STATUS_LABELS[Number(r.status)] ?? String(r.status), statusCode: Number(r.status),
      scheduledFor: r.scheduled_publish_at ?? "", publishedAt: r.published_at ?? "", updatedAt: r.updated_at ?? "",
      likes: Number(r.likes ?? 0), ctaCourses: r.related_skus ?? "",
    })),
  };
}
