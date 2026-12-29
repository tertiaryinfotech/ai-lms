import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { q } from "./db.js";
import { composeTitle } from "./titles.js";
import { coursesBySku, publicHtml, R2 } from "./catalog.js";

// MMD_Blog: published = status 1, newest first, 12 per page; tags live in Magento's `tag` table.
const PUBLISHED = 1;
const PER_PAGE = 12;

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/**
 * Hero image as the live blog shows it: Cloudflare R2 and YouTube thumbnails as-is; images on the
 * live site's own domain only when the same file is in this repo (so nothing is fetched from it).
 */
export const heroUrl = (u: string | null) => {
  if (!u) return null;
  if (R2.test(u) || /^https:\/\/i\.ytimg\.com\//i.test(u)) return u;
  const local = u.replace(/^https?:\/\/(www\.)?tertiarycourses\.com\.sg\//i, "/");
  // Only theme images and media/wysiwyg are served locally.
  if (!local.startsWith("/media/wysiwyg/") && !local.startsWith("/skin/frontend/ultimo/default/")) return null;
  return existsSync(path.join(repo, decodeURIComponent(local.split("?")[0]))) ? local : null;
};

async function tagsFor(postIds: number[]) {
  const out = new Map<number, string[]>(postIds.map((id) => [id, []]));
  if (!postIds.length) return out;
  const rows = await q<any>(
    "SELECT bpt.post_id, t.name FROM mmd_blog_post_tag bpt JOIN tag t ON t.tag_id = bpt.tag_id WHERE bpt.post_id IN (?) ORDER BY t.name",
    [postIds],
  );
  for (const r of rows) out.get(r.post_id)!.push(r.name);
  return out;
}

export async function blogList(opts: { q?: string; tag?: string; page?: number }) {
  const where = ["p.status = ?"];
  const params: unknown[] = [PUBLISHED];
  let join = "";
  if (opts.tag) {
    join = "JOIN mmd_blog_post_tag bpt ON bpt.post_id = p.post_id JOIN tag t ON t.tag_id = bpt.tag_id";
    where.push("t.name = ?");
    params.push(opts.tag);
  }
  if (opts.q) {
    where.push("(p.title LIKE ? OR p.excerpt LIKE ? OR p.content LIKE ?)");
    const like = `%${opts.q.replace(/[%_]/g, "\\$&")}%`;
    params.push(like, like, like);
  }
  const sql = `FROM mmd_blog_post p ${join} WHERE ${where.join(" AND ")}`;
  const [{ n }] = await q<any>(`SELECT COUNT(DISTINCT p.post_id) n ${sql}`, params);
  const pages = Math.max(1, Math.ceil(n / PER_PAGE));
  const page = Math.min(pages, Math.max(1, opts.page ?? 1));
  const rows = await q<any>(
    `SELECT DISTINCT p.post_id, p.title, p.url_key, p.excerpt, p.hero_image_url, p.published_at, p.rating_sum, p.rating_count
       ${sql} ORDER BY p.published_at DESC, p.post_id DESC LIMIT ? OFFSET ?`,
    [...params, PER_PAGE, (page - 1) * PER_PAGE],
  );
  const tags = await tagsFor(rows.map((r) => r.post_id));
  const [{ total }] = await q<any>("SELECT COUNT(*) total FROM mmd_blog_post WHERE status = ?", [PUBLISHED]);
  const allTags = await q<any>(
    `SELECT DISTINCT t.name FROM tag t JOIN mmd_blog_post_tag bpt ON bpt.tag_id = t.tag_id
       JOIN mmd_blog_post p ON p.post_id = bpt.post_id WHERE p.status = ? ORDER BY t.name`,
    [PUBLISHED],
  );
  return {
    total: Number(total),
    results: Number(n),
    page,
    pages,
    tags: allTags.map((t) => t.name as string),
    posts: rows.map((r) => ({
      id: r.post_id as number,
      title: r.title as string,
      url: `/blog/${r.url_key}`,
      excerpt: r.excerpt as string | null,
      hero: heroUrl(r.hero_image_url),
      date: r.published_at,
      rating: r.rating_count ? Math.round((r.rating_sum / r.rating_count) * 10) / 10 : null,
      tags: tags.get(r.post_id)!,
    })),
  };
}

export async function blogPost(urlKey: string) {
  const [p] = await q<any>("SELECT * FROM mmd_blog_post WHERE url_key = ? AND status = ?", [urlKey, PUBLISHED]);
  if (!p) return null;
  const tags = (await tagsFor([p.post_id])).get(p.post_id)!;
  const content = publicHtml(p.content);
  const words = content.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
  return {
    id: p.post_id as number,
    title: p.title as string,
    url: `/blog/${p.url_key}`,
    hero: heroUrl(p.hero_image_url),
    author: p.author as string | null,
    date: p.published_at,
    readingMinutes: Math.max(1, Math.round(words / 220)),
    content,
    tags,
    pageTitle: await composeTitle(String(p.meta_title || p.title)),
    metaDescription: (p.meta_description || p.excerpt) as string | null,
    metaKeywords: p.meta_keywords as string | null,
    related: await coursesBySku(String(p.related_skus ?? "").split(",").map((s: string) => s.trim()).filter(Boolean), 4),
  };
}
