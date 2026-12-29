// PostgreSQL port of the pro forma lookup (src/proforma.ts proformaByOrderNo). The rules (self-sponsored check, the
// store-date format, the two-decimal total) are the MySQL module's and are imported; only the SQL differs.

import { pq } from "../pgdb.js";
import { phpUnserialize } from "../phpSerialize.js";
import { selfSponsored, sponsorshipOf, storeDate, type ProformaOrder } from "../proforma.js";

type Obj = Record<string, unknown>;

export async function proformaByOrderNoPg(orderNo: string): Promise<ProformaOrder[]> {
  const term = orderNo.trim();
  if (term === "") return [];
  const orders = await pq<{ entity_id: number; increment_id: string; created_at: string; customer_firstname: string | null;
    customer_lastname: string | null; order_currency_code: string | null; grand_total: string }>(
    `SELECT entity_id, increment_id, to_char(created_at, 'YYYY-MM-DD HH24:MI:SS') AS created_at, customer_firstname, customer_lastname,
            order_currency_code, grand_total
       FROM sales_flat_order WHERE increment_id = ? ORDER BY entity_id DESC`, [term]);
  const out: ProformaOrder[] = [];
  for (const o of orders) {
    const items = await pq<{ name: string | null; product_options: string | null }>(
      `SELECT i.name, i.product_options FROM sales_flat_order_item i WHERE i.order_id = ? AND i.parent_item_id IS NULL ORDER BY i.item_id`, [o.entity_id]);
    out.push({
      orderId: Number(o.entity_id),
      increment: o.increment_id,
      created: storeDate(o.created_at),
      customer: `${o.customer_firstname ?? ""} ${o.customer_lastname ?? ""}`.trim(),
      grand: `${o.order_currency_code ?? ""} ${Number(o.grand_total).toFixed(2)}`.trim(),
      courses: items.map((i) => i.name ?? "").filter((n) => n !== ""),
      selfSponsored: selfSponsored(items.map((i) => sponsorshipOf(i.product_options ? phpUnserialize(i.product_options) as Obj | null : null))),
    });
  }
  return out;
}
