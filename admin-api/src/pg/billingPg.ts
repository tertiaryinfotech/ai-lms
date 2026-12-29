// PostgreSQL port of src/billing.ts (learner Billing History). Same rows and totals; only the SQL differs.
import { pq } from "../pgdb.js";
import { billingFromRows, type BillingHistory } from "../billing.js";

export async function listBillingHistoryPg(email: string): Promise<BillingHistory> {
  const address = email.trim().toLowerCase();
  if (!address) return billingFromRows([]);
  const raw = await pq<Parameters<typeof billingFromRows>[0][number]>(
    `SELECT o.increment_id, to_char(o.created_at, 'YYYY-MM-DD') AS created_on, o.grand_total, o.status, o.state,
            oi.name AS item_name, oi.sku AS item_sku, oi.product_type,
            (SELECT string_agg(inv.increment_id, ',') FROM sales_flat_invoice inv WHERE inv.order_id = o.entity_id) AS invoice_no
       FROM sales_flat_order o
       JOIN sales_flat_order_item oi ON oi.order_id = o.entity_id
      WHERE LOWER(o.customer_email) = ?
      ORDER BY o.created_at DESC`,
    [address],
  );
  return billingFromRows(raw);
}
