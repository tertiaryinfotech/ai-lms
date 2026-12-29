// PostgreSQL ports of three small read lists: the Google Sitemap files (src/sitemaps.ts), the Form Builder templates
// (src/formTemplates.ts) and the Cache Types (src/cacheTypes.ts, the saved settings only; the declared types come from
// the code on disk). The row rules are the MySQL modules'; only the dates (to_char) and the query runner differ.

import { pq } from "../pgdb.js";
import { listSitemaps, type SitemapRow } from "../sitemaps.js";
import { countSections, type FormTemplateRow } from "../formTemplates.js";
import { listCacheTypes, type CacheTypeRow } from "../cacheTypes.js";

export async function listSitemapsPg(): Promise<SitemapRow[]> {
  const rows = await pq<{ sitemap_id: number; sitemap_filename: string; sitemap_path: string; sitemap_time: string | null }>(
    `SELECT sitemap_id, sitemap_filename, sitemap_path, to_char(sitemap_time, 'YYYY-MM-DD HH24:MI') AS sitemap_time
       FROM sitemap ORDER BY sitemap_id ASC`);
  return rows.map((r) => ({
    id: Number(r.sitemap_id), filename: r.sitemap_filename, path: r.sitemap_path,
    link: `${r.sitemap_path}${r.sitemap_filename}`, generatedAt: r.sitemap_time ?? "",
  }));
}

export async function listFormTemplatesPg(): Promise<FormTemplateRow[]> {
  const rows = await pq<{ template_id: number; title: string; sections: string; is_active: number; updated_at: string }>(
    `SELECT template_id, title, sections, is_active, to_char(updated_at, 'YYYY-MM-DD HH24:MI') AS updated_at
       FROM mmd_feedback_form_template ORDER BY template_id ASC`);
  return rows.map((r) => {
    const c = countSections(r.sections);
    return { id: Number(r.template_id), title: r.title, active: Number(r.is_active) === 1, sections: c.sections, questions: c.questions, updatedAt: r.updated_at };
  });
}

export const listCacheTypesPg = (opts: { q?: string } = {}): Promise<CacheTypeRow[]> =>
  listCacheTypes(opts, (sql) => pq(sql));
