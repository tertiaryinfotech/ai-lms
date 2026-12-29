import { q, STORE_ID } from "./db.js";

const emptyCombine = (type: string) =>
  `s:4:"type";s:${type.length}:"${type}";s:9:"attribute";N;s:8:"operator";N;s:5:"value";s:1:"1";s:18:"is_value_processed";N;s:10:"aggregator";s:3:"all";`;
const cartConditions = `a:6:{${emptyCombine("salesrule/rule_condition_combine")}}`;
const productCombine = emptyCombine("salesrule/rule_condition_product_combine");
const skuCondition = /^s:10:"conditions";a:1:\{i:0;a:5:\{s:4:"type";s:32:"salesrule\/rule_condition_product";s:9:"attribute";s:3:"sku";s:8:"operator";s:2:"==";s:5:"value";s:(\d+):"([^"]+)";s:18:"is_value_processed";b:0;\}\}\}$/;

// The local snapshot has percent-off codes for all eligible courses or a single SKU.
export async function couponRule(code: string) {
  if (!code) return null;
  const [rule] = await q<{
    code: string; rule_id: number; coupon_id: number; discount_amount: string; conditions_serialized: string; actions_serialized: string;
  }>(
    `SELECT c.code, r.rule_id, c.coupon_id, r.discount_amount, r.conditions_serialized, r.actions_serialized
       FROM salesrule_coupon c JOIN salesrule r USING (rule_id) JOIN salesrule_website w USING (rule_id)
       JOIN salesrule_customer_group g USING (rule_id) JOIN core_store s ON s.website_id = w.website_id
      WHERE c.code = ? AND s.store_id = ? AND g.customer_group_id = 0 AND r.is_active = 1
        AND r.simple_action = 'by_percent' AND r.discount_amount > 0 AND r.discount_amount <= 100
        AND (r.discount_qty IS NULL OR r.discount_qty = 0) AND r.discount_step = 0
        AND (r.from_date IS NULL OR r.from_date <= CURRENT_DATE()) AND (r.to_date IS NULL OR r.to_date >= CURRENT_DATE())
        AND (c.expiration_date IS NULL OR c.expiration_date >= UTC_TIMESTAMP())
        AND (c.usage_limit IS NULL OR c.usage_limit = 0 OR c.times_used < c.usage_limit)`, [code, STORE_ID],
  );
  if (!rule || rule.conditions_serialized !== cartConditions) return null;
  const base = { code: rule.code, id: rule.coupon_id, ruleId: rule.rule_id, percent: Number(rule.discount_amount) };
  if (rule.actions_serialized === `a:6:{${productCombine}}`) return { ...base, sku: null };
  const skuPrefix = `a:7:{${productCombine}`;
  if (!rule.actions_serialized.startsWith(skuPrefix)) return null;
  const match = rule.actions_serialized.slice(skuPrefix.length).match(skuCondition);
  return match && Buffer.byteLength(match[2]) === Number(match[1]) ? { ...base, sku: match[2] } : null;
}
