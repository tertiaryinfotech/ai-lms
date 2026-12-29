// PostgreSQL port of the Catalog and Cart price rule lists (src/promotions.ts). The row mapping is the MySQL module's;
// the SQL differs only in the date formatting and the name ordering, which is made case-insensitive as MySQL's
// default collation is.

import { pq } from "../pgdb.js";
import type { CartRuleRow, CatalogRuleRow } from "../promotions.js";

export async function listCatalogRulesPg(): Promise<CatalogRuleRow[]> {
  const rows = await pq<{ rule_id: number; name: string; from_date: string | null; to_date: string | null; is_active: number;
    sort_order: number; simple_action: string; discount_amount: string }>(
    `SELECT rule_id, name, to_char(from_date, 'YYYY-MM-DD') AS from_date, to_char(to_date, 'YYYY-MM-DD') AS to_date,
            is_active, sort_order, simple_action, discount_amount
       FROM catalogrule ORDER BY LOWER(name) ASC, name ASC`);
  return rows.map((r) => ({
    id: Number(r.rule_id), name: r.name, from: r.from_date ?? "", to: r.to_date ?? "", active: Number(r.is_active) === 1,
    priority: Number(r.sort_order), action: r.simple_action, discount: Number(r.discount_amount),
  }));
}

export async function listCartRulesPg(): Promise<CartRuleRow[]> {
  const rows = await pq<{ rule_id: number; name: string; from_date: string | null; to_date: string | null; is_active: number;
    sort_order: number; times_used: number }>(
    `SELECT rule_id, name, to_char(from_date, 'YYYY-MM-DD') AS from_date, to_char(to_date, 'YYYY-MM-DD') AS to_date,
            is_active, sort_order, times_used
       FROM salesrule ORDER BY sort_order ASC, rule_id ASC`);
  return rows.map((r) => ({
    id: Number(r.rule_id), name: r.name, from: r.from_date ?? "", to: r.to_date ?? "", active: Number(r.is_active) === 1,
    priority: Number(r.sort_order), timesUsed: Number(r.times_used),
  }));
}
