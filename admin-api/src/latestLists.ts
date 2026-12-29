// Marketing → Marketing Dashboard (read only): the two "Latest" cards of the PHP dashboard. Latest Sign-Ups are the newest
// registrations (order items, cancelled and held orders left out), optionally by course type (funded = TGS- SKU,
// non-WSQ = any other SKU). Latest Search Terms are the most recently updated terms, optionally only those with results
// or with none. The count is 1–20, as the PHP sliders.

import { q } from "./db.js";
import { clampN, clampType } from "./topLists.js";
import type { TopType } from "./topLists.js";

export type LatestSignup = {
  id: number; orderNumber: string; createdAt: string; learner: string; email: string; courseName: string; sku: string;
  type: "funded" | "nonwsq";
};
export type LatestSearch = { id: number; term: string; results: number; popularity: number; updatedAt: string; type: "hit" | "zero" };

export const SEARCH_FILTERS = ["all", "hit", "zero"] as const;
export type SearchFilter = (typeof SEARCH_FILTERS)[number];

export function clampSearchFilter(raw: unknown): SearchFilter {
  return (SEARCH_FILTERS as readonly string[]).includes(String(raw)) ? (raw as SearchFilter) : "all";
}

export async function latestSignups(opts: { type?: unknown; n?: unknown }): Promise<LatestSignup[]> {
  const type: TopType = clampType(opts.type);
  const n = clampN(opts.n);
  const skuClause = type === "funded" ? " AND oi.sku LIKE ?" : type === "nonwsq" ? " AND oi.sku NOT LIKE ?" : "";
  const params: string[] = type === "all" ? [] : ["TGS-%"];
  const rows = await q<{
    item_id: number; increment_id: string; created_at: string; customer_email: string | null; learner: string;
    course_name: string | null; sku: string | null;
  }>(
    `SELECT oi.item_id, o.increment_id, DATE_FORMAT(o.created_at, '%Y-%m-%d %H:%i') AS created_at,
            o.customer_email, TRIM(CONCAT_WS(' ', o.customer_firstname, o.customer_lastname)) AS learner,
            oi.name AS course_name, oi.sku
       FROM sales_flat_order_item oi
       JOIN sales_flat_order o ON oi.order_id = o.entity_id AND o.state NOT IN ('canceled', 'holded')
      WHERE oi.parent_item_id IS NULL${skuClause}
      ORDER BY o.created_at DESC, oi.item_id DESC LIMIT ${n}`, params);
  return rows.map((r) => {
    const sku = String(r.sku ?? "");
    return {
      id: Number(r.item_id),
      orderNumber: String(r.increment_id),
      createdAt: String(r.created_at),
      learner: String(r.learner ?? "") || String(r.customer_email ?? ""),
      email: String(r.customer_email ?? ""),
      courseName: String(r.course_name ?? ""),
      sku,
      type: sku.startsWith("TGS-") ? "funded" : "nonwsq",
    };
  });
}

export async function latestSearches(opts: { filter?: unknown; n?: unknown }): Promise<LatestSearch[]> {
  const filter = clampSearchFilter(opts.filter);
  const n = clampN(opts.n);
  const cond = filter === "hit" ? " WHERE num_results > 0" : filter === "zero" ? " WHERE num_results = 0" : "";
  const rows = await q<{ query_id: number; query_text: string; num_results: number; popularity: number; updated_at: string }>(
    `SELECT query_id, query_text, num_results, popularity, DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i') AS updated_at
       FROM catalogsearch_query${cond}
      ORDER BY updated_at DESC, query_id DESC LIMIT ${n}`, []);
  return rows.map((r) => ({
    id: Number(r.query_id),
    term: String(r.query_text ?? ""),
    results: Number(r.num_results),
    popularity: Number(r.popularity),
    updatedAt: String(r.updated_at ?? ""),
    type: Number(r.num_results) > 0 ? "hit" : "zero",
  }));
}
