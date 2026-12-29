// PostgreSQL port of the Search Terms list (src/searchTerms.ts). The paging and row mapping are the MySQL module's;
// the SQL differs only where the dialects do (ILIKE for the case-insensitive match, to_char for the date).

import { pq } from "../pgdb.js";
import { SEARCH_TERM_PAGE_SIZE, type SearchTermList, type SearchTermRow } from "../searchTerms.js";

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export async function listSearchTermsPg(opts: { q?: string; page?: number }): Promise<SearchTermList> {
  const term = (opts.q ?? "").trim();
  const where = term ? "WHERE query_text ILIKE ?" : "";
  const params: string[] = term ? [`%${escapeLike(term)}%`] : [];
  const [count] = await pq<{ n: number }>(`SELECT COUNT(*) AS n FROM catalogsearch_query ${where}`, params);
  const total = Number(count?.n ?? 0);
  const pages = total > 0 ? Math.ceil(total / SEARCH_TERM_PAGE_SIZE) : 1;
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1) || 1), pages);
  const rows = await pq<{ query_id: number; query_text: string; num_results: number; popularity: number; synonym_for: string | null;
    redirect: string | null; display_in_terms: number; updated_at: string | null }>(
    `SELECT query_id, query_text, num_results, popularity, synonym_for, redirect, display_in_terms,
            to_char(updated_at, 'YYYY-MM-DD HH24:MI') AS updated_at
       FROM catalogsearch_query ${where}
      ORDER BY query_id ASC LIMIT ? OFFSET ?`, [...params, SEARCH_TERM_PAGE_SIZE, (page - 1) * SEARCH_TERM_PAGE_SIZE]);
  return {
    page, pages, total,
    rows: rows.map((r): SearchTermRow => ({
      id: Number(r.query_id), term: r.query_text, results: Number(r.num_results), uses: Number(r.popularity),
      synonymFor: r.synonym_for ?? "", redirect: r.redirect ?? "", displayInTerms: Number(r.display_in_terms) === 1,
      updatedAt: r.updated_at ?? "",
    })),
  };
}
