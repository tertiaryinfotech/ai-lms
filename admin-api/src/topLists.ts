// Marketing → Marketing Dashboard (read only): the three ranked cards of the PHP dashboard, Most Popular Courses
// (course page views), Top Courses by Sign-Ups (learners per course) and Top Search Terms. Each takes a period
// (the last 1–24 months, or "all") and a top N (1–20). The course cards also take a course type: all, funded (SKU
// TGS-) or non-WSQ (any other SKU). Search terms have no course type. Cancelled and held orders are left out of
// sign-ups, as in PHP. The PHP page ranks month buckets in the browser; here the period and type are query
// parameters, so the screen makes one call per change.

import { q } from "./db.js";

export const TOP_KEYS = ["views", "signups", "searches"] as const;
export type TopKey = (typeof TOP_KEYS)[number];
export const TOP_TYPES = ["all", "funded", "nonwsq"] as const;
export type TopType = (typeof TOP_TYPES)[number];

export type TopItem = { id: number; name: string; sku: string; value: number; results: number | null };
export type TopList = { key: TopKey; period: string; type: TopType; since: string | null; rows: TopItem[] };

/** "all", or a whole number of months from 1 to 24 (anything else is 12). */
export function clampPeriod(raw: unknown): number | "all" {
  if (raw === "all") return "all";
  const n = Math.trunc(Number(raw));
  return Number.isFinite(n) ? Math.min(24, Math.max(1, n)) : 12;
}

export function clampN(raw: unknown): number {
  const n = Math.trunc(Number(raw));
  return Number.isFinite(n) ? Math.min(20, Math.max(1, n)) : 10;
}

export function clampType(raw: unknown): TopType {
  return (TOP_TYPES as readonly string[]).includes(String(raw)) ? (raw as TopType) : "all";
}

/** SQL for the course type on a SKU column: funded = TGS- prefix, non-WSQ = anything else. */
export function typeClause(type: TopType, column: string): { sql: string; params: string[] } {
  if (type === "funded") return { sql: ` AND ${column} LIKE ?`, params: ["TGS-%"] };
  if (type === "nonwsq") return { sql: ` AND (${column} IS NULL OR ${column} NOT LIKE ?)`, params: ["TGS-%"] };
  return { sql: "", params: [] };
}

export async function topList(opts: { key: TopKey; period: unknown; n: unknown; type?: unknown }): Promise<TopList> {
  const months = clampPeriod(opts.period);
  const n = clampN(opts.n);
  const type = clampType(opts.type);
  const period = months === "all" ? "all" : String(months);
  const since = months === "all" ? null : (await q<{ since: string }>(
    "SELECT DATE_FORMAT(UTC_DATE() - INTERVAL ? MONTH, '%Y-%m-%d') AS since", [months]))[0]?.since ?? null;

  if (opts.key === "views") {
    // Course page views from the daily aggregate, store 0 rows left out (they repeat the per-store ones).
    const t = typeClause(type, "e.sku");
    const rows = await q<{ id: number; name: string; sku: string; v: number }>(
      `SELECT v.product_id AS id, COALESCE(MAX(vc.value), MAX(v.product_name), '') AS name,
              MAX(e.sku) AS sku, SUM(v.views_num) AS v
         FROM report_viewed_product_aggregated_daily v
         LEFT JOIN catalog_product_entity e ON e.entity_id = v.product_id
         LEFT JOIN catalog_product_entity_varchar vc ON vc.entity_id = v.product_id AND vc.store_id = 0
              AND vc.attribute_id = (SELECT ea.attribute_id FROM eav_attribute ea
                    JOIN eav_entity_type et ON et.entity_type_id = ea.entity_type_id
                   WHERE et.entity_type_code = 'catalog_product' AND ea.attribute_code = 'name' LIMIT 1)
        WHERE v.store_id <> 0 AND v.product_id IS NOT NULL${months === "all" ? "" : " AND v.period > UTC_DATE() - INTERVAL ? MONTH"}${t.sql}
        GROUP BY v.product_id
        ORDER BY v DESC, id ASC LIMIT ${n}`,
      [...(months === "all" ? [] : [months]), ...t.params]);
    return { key: opts.key, period, type, since, rows: rows.map(toItem) };
  }

  if (opts.key === "signups") {
    const t = typeClause(type, "oi.sku");
    const rows = await q<{ id: number; name: string; sku: string; v: number }>(
      `SELECT oi.product_id AS id, MAX(oi.name) AS name, MAX(oi.sku) AS sku, SUM(oi.qty_ordered) AS v
         FROM sales_flat_order o
         JOIN sales_flat_order_item oi ON oi.order_id = o.entity_id
        WHERE o.state NOT IN ('canceled', 'holded') AND oi.parent_item_id IS NULL AND oi.product_id IS NOT NULL${months === "all" ? "" : " AND o.created_at >= UTC_TIMESTAMP() - INTERVAL ? MONTH"}${t.sql}
        GROUP BY oi.product_id
        ORDER BY v DESC, id ASC LIMIT ${n}`,
      [...(months === "all" ? [] : [months]), ...t.params]);
    return { key: opts.key, period, type, since, rows: rows.map(toItem) };
  }

  // Search terms have no course type: the type is reported as "all" whatever was asked.
  if (months === "all") {
    // All time: the cumulative popularity counter on the search term itself.
    const rows = await q<{ id: number; name: string; results: number; v: number }>(
      `SELECT query_id AS id, query_text AS name, num_results AS results, popularity AS v
         FROM catalogsearch_query ORDER BY popularity DESC, query_text ASC LIMIT ${n}`, []);
    return { key: opts.key, period, type: "all", since: null, rows: rows.map(toSearch) };
  }
  const rows = await q<{ id: number; name: string; results: number; v: number }>(
    `SELECT d.query_id AS id, MAX(sq.query_text) AS name, MAX(sq.num_results) AS results, SUM(d.hits) AS v
       FROM mmd_search_term_daily d
       JOIN catalogsearch_query sq ON sq.query_id = d.query_id
      WHERE d.day > UTC_DATE() - INTERVAL ? MONTH
      GROUP BY d.query_id
      ORDER BY v DESC, name ASC LIMIT ${n}`, [months]);
  return { key: opts.key, period, type: "all", since, rows: rows.map(toSearch) };
}

export function toItem(r: { id: number; name: string; sku: string; v: number }): TopItem {
  return { id: Number(r.id), name: String(r.name ?? ""), sku: String(r.sku ?? ""), value: Number(r.v), results: null };
}

export function toSearch(r: { id: number; name: string; results: number; v: number }): TopItem {
  return { id: Number(r.id), name: String(r.name ?? ""), sku: "", value: Number(r.v), results: Number(r.results) };
}
