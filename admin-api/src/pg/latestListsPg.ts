// PostgreSQL port of the two "Latest" cards of the Marketing Dashboard (src/latestLists.ts). The type, filter and count
// rules are the MySQL module's; only the SQL differs (LIKE -> ILIKE, DATE_FORMAT -> to_char). Read only.

import { pq } from "../pgdb.js";
import { clampN, clampType } from "../topLists.js";
import { clampSearchFilter, type LatestSearch, type LatestSignup } from "../latestLists.js";

export async function latestSignupsPg(opts: { type?: unknown; n?: unknown }): Promise<LatestSignup[]> {
  const type = clampType(opts.type);
  const n = clampN(opts.n);
  const skuClause = type === "funded" ? " AND oi.sku ILIKE ?" : type === "nonwsq" ? " AND oi.sku NOT ILIKE ?" : "";
  const params: string[] = type === "all" ? [] : ["TGS-%"];
  const rows = await pq<{
    item_id: number; increment_id: string; created_at: string; customer_email: string | null; learner: string;
    course_name: string | null; sku: string | null;
  }>(
    `SELECT oi.item_id, o.increment_id, to_char(o.created_at, 'YYYY-MM-DD HH24:MI') AS created_at,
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

export async function latestSearchesPg(opts: { filter?: unknown; n?: unknown }): Promise<LatestSearch[]> {
  const filter = clampSearchFilter(opts.filter);
  const n = clampN(opts.n);
  const cond = filter === "hit" ? " WHERE num_results > 0" : filter === "zero" ? " WHERE num_results = 0" : "";
  const rows = await pq<{ query_id: number; query_text: string; num_results: number; popularity: number; updated_at: string }>(
    `SELECT query_id, query_text, num_results, popularity, to_char(updated_at, 'YYYY-MM-DD HH24:MI') AS updated_at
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
