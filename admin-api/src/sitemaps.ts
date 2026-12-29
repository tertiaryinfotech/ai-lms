// Marketing → Promotions → Google Sitemap (read only): the sitemap files the site has generated (sitemap table), as the PHP
// grid lists them. Nothing here generates, edits or deletes a sitemap file.

import { q } from "./db.js";

export type SitemapRow = { id: number; filename: string; path: string; link: string; generatedAt: string };

export async function listSitemaps(): Promise<SitemapRow[]> {
  const rows = await q<{ sitemap_id: number; sitemap_filename: string; sitemap_path: string; sitemap_time: string | null }>(
    `SELECT sitemap_id, sitemap_filename, sitemap_path, DATE_FORMAT(sitemap_time, '%Y-%m-%d %H:%i') AS sitemap_time
       FROM sitemap ORDER BY sitemap_id ASC`);
  return rows.map((r) => ({
    id: Number(r.sitemap_id), filename: r.sitemap_filename, path: r.sitemap_path,
    link: `${r.sitemap_path}${r.sitemap_filename}`, generatedAt: r.sitemap_time ?? "",
  }));
}
