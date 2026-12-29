// PostgreSQL data source for the pro forma PDF (src/proformaPdf.ts). The PDF's own rules are the MySQL module's; this
// file only reads the order, its billing address and the store configuration from PostgreSQL, and builds the same shape.

import { pq } from "../pgdb.js";
import { buildOrder, type ItemRecord, type OrderRecord, type ProformaSource } from "../proformaPdf.js";

export const pgSource: ProformaSource = {
  async storeConfig(path: string): Promise<string> {
    const [row] = await pq<{ value: string | null }>(
      "SELECT value FROM core_config_data WHERE path = ? ORDER BY (scope = 'default') DESC, scope_id LIMIT 1", [path]);
    return row?.value ?? "";
  },
  async loadOrder(orderId: number) {
    const [o] = await pq<OrderRecord>(
      `SELECT o.increment_id, to_char(o.created_at, 'YYYY-MM-DD HH24:MI:SS') AS created_at, o.order_currency_code, o.grand_total, o.tax_amount,
              o.customer_firstname, o.customer_lastname,
              TRIM(COALESCE(a.firstname, '') || ' ' || COALESCE(a.lastname, '')) AS billing_name
         FROM sales_flat_order o LEFT JOIN sales_flat_order_address a ON a.entity_id = o.billing_address_id
        WHERE o.entity_id = ?`, [orderId]);
    if (!o) return null;
    const items = await pq<ItemRecord>(
      `SELECT sku, name, qty_ordered, row_total, discount_amount, tax_amount, product_options
         FROM sales_flat_order_item WHERE order_id = ? AND parent_item_id IS NULL ORDER BY item_id`, [orderId]);
    return buildOrder(o, items);
  },
};
