// Marketing → Promotions → Search Terms (read only): the storefront search terms, as the PHP grid lists them (catalogsearch_query,
// ordered by query_id ascending as the PHP grid's default sort). Nothing here edits a term or its redirect. Redirects are
// set by the search-term rules, not from this page.

import { q } from "./db.js";

export const SEARCH_TERM_PAGE_SIZE = 50;

export type SearchTermRow = {
  id: number; term: string; results: number; uses: number; synonymFor: string; redirect: string;
  displayInTerms: boolean; updatedAt: string;
};
export type SearchTermList = { page: number; pages: number; total: number; rows: SearchTermRow[] };

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export async function listSearchTerms(opts: { q?: string; page?: number }): Promise<SearchTermList> {
  const term = (opts.q ?? "").trim();
  const where = term ? "WHERE query_text LIKE ?" : "";
  const params: string[] = term ? [`%${escapeLike(term)}%`] : [];
  const [count] = await q<{ n: number }>(`SELECT COUNT(*) AS n FROM catalogsearch_query ${where}`, params);
  const total = Number(count?.n ?? 0);
  const pages = total > 0 ? Math.ceil(total / SEARCH_TERM_PAGE_SIZE) : 1;
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1) || 1), pages);
  const rows = await q<{ query_id: number; query_text: string; num_results: number; popularity: number; synonym_for: string | null;
    redirect: string | null; display_in_terms: number; updated_at: string | null }>(
    `SELECT query_id, query_text, num_results, popularity, synonym_for, redirect, display_in_terms,
            DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i') AS updated_at
       FROM catalogsearch_query ${where}
      ORDER BY query_id ASC LIMIT ? OFFSET ?`, [...params, SEARCH_TERM_PAGE_SIZE, (page - 1) * SEARCH_TERM_PAGE_SIZE]);
  return {
    page, pages, total,
    rows: rows.map((r) => ({
      id: Number(r.query_id), term: r.query_text, results: Number(r.num_results), uses: Number(r.popularity),
      synonymFor: r.synonym_for ?? "", redirect: r.redirect ?? "", displayInTerms: Number(r.display_in_terms) === 1,
      updatedAt: r.updated_at ?? "",
    })),
  };
}
