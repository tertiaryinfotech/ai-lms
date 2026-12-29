// PostgreSQL port of the URL Rewrite list (src/urlRewrites.ts). Paging and row mapping are the MySQL module's; the SQL
// differs only by ILIKE for the case-insensitive match.

import { pq } from "../pgdb.js";
import { URL_REWRITE_PAGE_SIZE, type UrlRewriteList, type UrlRewriteRow } from "../urlRewrites.js";

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export async function listUrlRewritesPg(opts: { q?: string; page?: number }): Promise<UrlRewriteList> {
  const term = (opts.q ?? "").trim();
  const where = term ? "WHERE (request_path ILIKE ? OR target_path ILIKE ? OR id_path ILIKE ?)" : "";
  const like = `%${escapeLike(term)}%`;
  const params: string[] = term ? [like, like, like] : [];
  const [count] = await pq<{ n: number }>(`SELECT COUNT(*) AS n FROM core_url_rewrite ${where}`, params);
  const total = Number(count?.n ?? 0);
  const pages = total > 0 ? Math.ceil(total / URL_REWRITE_PAGE_SIZE) : 1;
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1) || 1), pages);
  const rows = await pq<{ url_rewrite_id: number; is_system: number; id_path: string | null; request_path: string;
    target_path: string; options: string | null }>(
    `SELECT url_rewrite_id, is_system, id_path, request_path, target_path, options
       FROM core_url_rewrite ${where}
      ORDER BY url_rewrite_id ASC LIMIT ? OFFSET ?`, [...params, URL_REWRITE_PAGE_SIZE, (page - 1) * URL_REWRITE_PAGE_SIZE]);
  return {
    page, pages, total,
    rows: rows.map((r): UrlRewriteRow => ({
      id: Number(r.url_rewrite_id), type: Number(r.is_system) === 1 ? "System" : "Custom", idPath: r.id_path ?? "",
      requestPath: r.request_path, targetPath: r.target_path, options: r.options ?? "",
    })),
  };
}
