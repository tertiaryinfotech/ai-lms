// Marketing → Promotions → URL Rewrite (read only): core_url_rewrite as the PHP grid lists it (ordered by url_rewrite_id,
// the PHP default sort). Nothing here creates, edits or deletes a rewrite. Course slug changes go through the
// course-url-change process, which adds the 301 rows.

import { q } from "./db.js";

export const URL_REWRITE_PAGE_SIZE = 50;

export type UrlRewriteRow = {
  id: number; type: string; idPath: string; requestPath: string; targetPath: string; options: string;
};
export type UrlRewriteList = { page: number; pages: number; total: number; rows: UrlRewriteRow[] };

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export async function listUrlRewrites(opts: { q?: string; page?: number }): Promise<UrlRewriteList> {
  const term = (opts.q ?? "").trim();
  const where = term ? "WHERE (request_path LIKE ? OR target_path LIKE ? OR id_path LIKE ?)" : "";
  const like = `%${escapeLike(term)}%`;
  const params: string[] = term ? [like, like, like] : [];
  const [count] = await q<{ n: number }>(`SELECT COUNT(*) AS n FROM core_url_rewrite ${where}`, params);
  const total = Number(count?.n ?? 0);
  const pages = total > 0 ? Math.ceil(total / URL_REWRITE_PAGE_SIZE) : 1;
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1) || 1), pages);
  const rows = await q<{ url_rewrite_id: number; is_system: number; id_path: string | null; request_path: string;
    target_path: string; options: string | null }>(
    `SELECT url_rewrite_id, is_system, id_path, request_path, target_path, options
       FROM core_url_rewrite ${where}
      ORDER BY url_rewrite_id ASC LIMIT ? OFFSET ?`, [...params, URL_REWRITE_PAGE_SIZE, (page - 1) * URL_REWRITE_PAGE_SIZE]);
  return {
    page, pages, total,
    rows: rows.map((r) => ({
      id: Number(r.url_rewrite_id), type: Number(r.is_system) === 1 ? "System" : "Custom", idPath: r.id_path ?? "",
      requestPath: r.request_path, targetPath: r.target_path, options: r.options ?? "",
    })),
  };
}
