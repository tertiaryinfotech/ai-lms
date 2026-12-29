// Marketing → Promotions → Catalog Price Rules and Shopping Cart Price Rules (read only). catalogrule and salesrule as the
// PHP grids list them (catalog: by name; cart: by priority, the PHP default sorts). Nothing here creates, edits, switches
// off or applies a rule. Cart rules' coupon codes live in salesrule_coupon and are not shown yet.

import { q } from "./db.js";

export type CatalogRuleRow = {
  id: number; name: string; from: string; to: string; active: boolean; priority: number;
  action: string; discount: number;
};
export type CartRuleRow = {
  id: number; name: string; from: string; to: string; active: boolean; priority: number; timesUsed: number;
};

export async function listCatalogRules(): Promise<CatalogRuleRow[]> {
  const rows = await q<{ rule_id: number; name: string; from_date: string | null; to_date: string | null; is_active: number;
    sort_order: number; simple_action: string; discount_amount: string }>(
    `SELECT rule_id, name, DATE_FORMAT(from_date, '%Y-%m-%d') AS from_date, DATE_FORMAT(to_date, '%Y-%m-%d') AS to_date,
            is_active, sort_order, simple_action, discount_amount
       FROM catalogrule ORDER BY name ASC`);
  return rows.map((r) => ({
    id: Number(r.rule_id), name: r.name, from: r.from_date ?? "", to: r.to_date ?? "", active: Number(r.is_active) === 1,
    priority: Number(r.sort_order), action: r.simple_action, discount: Number(r.discount_amount),
  }));
}

export async function listCartRules(): Promise<CartRuleRow[]> {
  const rows = await q<{ rule_id: number; name: string; from_date: string | null; to_date: string | null; is_active: number;
    sort_order: number; times_used: number }>(
    `SELECT rule_id, name, DATE_FORMAT(from_date, '%Y-%m-%d') AS from_date, DATE_FORMAT(to_date, '%Y-%m-%d') AS to_date,
            is_active, sort_order, times_used
       FROM salesrule ORDER BY sort_order ASC, rule_id ASC`);
  return rows.map((r) => ({
    id: Number(r.rule_id), name: r.name, from: r.from_date ?? "", to: r.to_date ?? "", active: Number(r.is_active) === 1,
    priority: Number(r.sort_order), timesUsed: Number(r.times_used),
  }));
}
