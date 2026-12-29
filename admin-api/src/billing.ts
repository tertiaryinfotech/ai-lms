// Learner → Billing History (read only): the learner's own orders, one row per order item, found by the
// learner's email on sales_flat_order (the same rule as the PHP dashboard). Paid = order state complete or
// processing. Totals count each order once (the PHP page adds the order total once per item, so a multi-item
// order is counted twice there). Nothing here changes an order or talks to a payment gateway.
import { q } from "./db.js";

export type BillingRow = {
  orderNumber: string;
  courseTitle: string;
  courseCode: string;
  type: string;
  invoiceNumber: string;
  date: string;
  status: string;
  isPaid: boolean;
  grandTotal: number;
};

export type BillingHistory = {
  rows: BillingRow[];
  totals: { billed: number; paid: number; pending: number };
};

const TYPE_LABEL: Record<string, string> = { virtual: "Virtual", simple: "Physical", downloadable: "Download" };
const PAID_STATES = ["complete", "processing"];

/** Shared by the MySQL and PostgreSQL versions. */
export function billingFromRows(raw: Array<{ increment_id: string; created_on: string; grand_total: number | string; status: string; state: string; item_name: string | null; item_sku: string | null; product_type: string | null; invoice_no: string | null }>): BillingHistory {
  const rows: BillingRow[] = raw.map((r) => {
    const code = `${r.item_name ?? ""} ${r.item_sku ?? ""}`.match(/\b(TGS-\d+)\b/);
    return {
      orderNumber: r.increment_id,
      courseTitle: r.item_name ?? "",
      courseCode: code ? code[1] : (r.item_sku ?? ""),
      type: TYPE_LABEL[r.product_type ?? ""] ?? "—",
      invoiceNumber: r.invoice_no || "—",
      date: r.created_on,
      status: r.status ? r.status.charAt(0).toUpperCase() + r.status.slice(1) : "",
      isPaid: PAID_STATES.includes(r.state),
      grandTotal: Number(r.grand_total),
    };
  });
  const seen = new Set<string>();
  const totals = { billed: 0, paid: 0, pending: 0 };
  for (const r of raw) {
    if (seen.has(r.increment_id)) continue;
    seen.add(r.increment_id);
    const total = Number(r.grand_total);
    totals.billed += total;
    if (PAID_STATES.includes(r.state)) totals.paid += total; else totals.pending += total;
  }
  return { rows, totals };
}

export async function listBillingHistory(email: string): Promise<BillingHistory> {
  const address = email.trim().toLowerCase();
  if (!address) return { rows: [], totals: { billed: 0, paid: 0, pending: 0 } };
  const raw = await q<Parameters<typeof billingFromRows>[0][number]>(
    `SELECT o.increment_id, DATE_FORMAT(o.created_at, '%Y-%m-%d') AS created_on, o.grand_total, o.status, o.state,
            oi.name AS item_name, oi.sku AS item_sku, oi.product_type,
            (SELECT GROUP_CONCAT(inv.increment_id) FROM sales_flat_invoice inv WHERE inv.order_id = o.entity_id) AS invoice_no
       FROM sales_flat_order o
       JOIN sales_flat_order_item oi ON oi.order_id = o.entity_id
      WHERE LOWER(o.customer_email) = ?
      ORDER BY o.created_at DESC`,
    [address],
  );
  return billingFromRows(raw);
}
