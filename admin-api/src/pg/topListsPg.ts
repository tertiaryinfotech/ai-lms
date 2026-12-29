// PostgreSQL port of the Marketing Dashboard ranked cards (src/topLists.ts): Most Popular Courses, Top Courses by
// Sign-Ups and Top Search Terms. The period, type and N rules and the row shapes are the MySQL module's; only the SQL
// differs (INTERVAL and UTC_DATE/UTC_TIMESTAMP, DATE_FORMAT, LIKE). Read only.

import { pq } from "../pgdb.js";
import { clampN, clampPeriod, clampType, toItem, toSearch, type TopKey, type TopList, type TopType } from "../topLists.js";

const UTC_DATE = "((now() AT TIME ZONE 'UTC')::date)";
const UTC_TIMESTAMP = "(now() AT TIME ZONE 'UTC')";

/** SQL for the course type on a SKU column: funded = TGS- prefix, non-WSQ = anything else. */
function typeClausePg(type: TopType, column: string): { sql: string; params: string[] } {
  if (type === "funded") return { sql: ` AND ${column} ILIKE ?`, params: ["TGS-%"] };
  if (type === "nonwsq") return { sql: ` AND (${column} IS NULL OR ${column} NOT ILIKE ?)`, params: ["TGS-%"] };
  return { sql: "", params: [] };
}

export async function topListPg(opts: { key: TopKey; period: unknown; n: unknown; type?: unknown }): Promise<TopList> {
  const months = clampPeriod(opts.period);
  const n = clampN(opts.n);
  const type = clampType(opts.type);
  const period = months === "all" ? "all" : String(months);
  const since = months === "all" ? null : (await pq<{ since: string }>(
    `SELECT to_char(${UTC_DATE} - (? * INTERVAL '1 month'), 'YYYY-MM-DD') AS since`, [months]))[0]?.since ?? null;

  if (opts.key === "views") {
    const t = typeClausePg(type, "e.sku");
    const rows = await pq<{ id: number; name: string; sku: string; v: number }>(
      `SELECT v.product_id AS id, COALESCE(MAX(vc.value), MAX(v.product_name), '') AS name,
              MAX(e.sku) AS sku, SUM(v.views_num) AS v
         FROM report_viewed_product_aggregated_daily v
         LEFT JOIN catalog_product_entity e ON e.entity_id = v.product_id
         LEFT JOIN catalog_product_entity_varchar vc ON vc.entity_id = v.product_id AND vc.store_id = 0
              AND vc.attribute_id = (SELECT ea.attribute_id FROM eav_attribute ea
                    JOIN eav_entity_type et ON et.entity_type_id = ea.entity_type_id
                   WHERE et.entity_type_code = 'catalog_product' AND ea.attribute_code = 'name' LIMIT 1)
        WHERE v.store_id <> 0 AND v.product_id IS NOT NULL${months === "all" ? "" : ` AND v.period > ${UTC_DATE} - (? * INTERVAL '1 month')`}${t.sql}
        GROUP BY v.product_id
        ORDER BY v DESC, id ASC LIMIT ${n}`,
      [...(months === "all" ? [] : [months]), ...t.params]);
    return { key: opts.key, period, type, since, rows: rows.map(toItem) };
  }

  if (opts.key === "signups") {
    const t = typeClausePg(type, "oi.sku");
    const rows = await pq<{ id: number; name: string; sku: string; v: number }>(
      `SELECT oi.product_id AS id, MAX(oi.name) AS name, MAX(oi.sku) AS sku, SUM(oi.qty_ordered) AS v
         FROM sales_flat_order o
         JOIN sales_flat_order_item oi ON oi.order_id = o.entity_id
        WHERE o.state NOT IN ('canceled', 'holded') AND oi.parent_item_id IS NULL AND oi.product_id IS NOT NULL${months === "all" ? "" : ` AND o.created_at >= ${UTC_TIMESTAMP} - (? * INTERVAL '1 month')`}${t.sql}
        GROUP BY oi.product_id
        ORDER BY v DESC, id ASC LIMIT ${n}`,
      [...(months === "all" ? [] : [months]), ...t.params]);
    return { key: opts.key, period, type, since, rows: rows.map(toItem) };
  }

  // Search terms have no course type: the type is reported as "all" whatever was asked.
  if (months === "all") {
    const rows = await pq<{ id: number; name: string; results: number; v: number }>(
      `SELECT query_id AS id, query_text AS name, num_results AS results, popularity AS v
         FROM catalogsearch_query ORDER BY popularity DESC, query_text ASC LIMIT ${n}`, []);
    return { key: opts.key, period, type: "all", since: null, rows: rows.map(toSearch) };
  }
  const rows = await pq<{ id: number; name: string; results: number; v: number }>(
    `SELECT d.query_id AS id, MAX(sq.query_text) AS name, MAX(sq.num_results) AS results, SUM(d.hits) AS v
       FROM mmd_search_term_daily d
       JOIN catalogsearch_query sq ON sq.query_id = d.query_id
      WHERE d.day > ${UTC_DATE} - (? * INTERVAL '1 month')
      GROUP BY d.query_id
      ORDER BY v DESC, name ASC LIMIT ${n}`, [months]);
  return { key: opts.key, period, type: "all", since, rows: rows.map(toSearch) };
}

