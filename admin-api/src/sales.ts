// Sales → Invoices and Sales → Transactions (read only). Reads Magento's own invoice grid and payment transaction
// tables. Nothing here creates an invoice, refunds, captures or talks to a payment gateway (payments need test keys and
// the agreed scope first). Payment transaction details are not returned: additional_information can hold gateway data.

import { q } from "./db.js";

export const SALES_PAGE_SIZE = 50;
export const INVOICE_STATES: Record<number, string> = { 1: "Open", 2: "Paid", 3: "Canceled" };

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export type InvoiceRow = {
  id: number; invoiceNumber: string; orderNumber: string; billingName: string;
  grandTotal: number; currency: string; state: string; createdAt: string;
};
export type TransactionRow = {
  id: number; orderNumber: string; transactionId: string; parentTransactionId: string;
  type: string; isClosed: boolean; createdAt: string;
};
export type SalesList<T> = { page: number; pages: number; total: number; rows: T[] };

function paging(total: number, requested: number) {
  const pages = total > 0 ? Math.ceil(total / SALES_PAGE_SIZE) : 1;
  return { pages, page: Math.min(Math.max(1, Math.floor(requested) || 1), pages) };
}

export async function listInvoices(opts: { q?: string; page?: number }): Promise<SalesList<InvoiceRow>> {
  const term = (opts.q ?? "").trim();
  const where = term ? "WHERE (g.increment_id LIKE ? OR g.order_increment_id LIKE ? OR g.billing_name LIKE ?)" : "";
  const like = `%${escapeLike(term)}%`;
  const params: string[] = term ? [like, like, like] : [];
  const [count] = await q<{ n: number }>(`SELECT COUNT(*) AS n FROM sales_flat_invoice_grid g ${where}`, params);
  const total = Number(count?.n ?? 0);
  const { pages, page } = paging(total, opts.page ?? 1);
  const rows = await q<{ entity_id: number; increment_id: string; order_increment_id: string; billing_name: string | null;
    grand_total: string; order_currency_code: string | null; state: number; created_at: string }>(
    `SELECT g.entity_id, g.increment_id, g.order_increment_id, g.billing_name, g.grand_total, g.order_currency_code, g.state,
            DATE_FORMAT(g.created_at, '%Y-%m-%d %H:%i') AS created_at
       FROM sales_flat_invoice_grid g ${where}
      ORDER BY g.entity_id DESC LIMIT ? OFFSET ?`, [...params, SALES_PAGE_SIZE, (page - 1) * SALES_PAGE_SIZE]);
  return {
    page, pages, total,
    rows: rows.map((r) => ({
      id: Number(r.entity_id), invoiceNumber: r.increment_id, orderNumber: r.order_increment_id,
      billingName: (r.billing_name ?? "").trim(), grandTotal: Number(r.grand_total), currency: r.order_currency_code ?? "",
      state: INVOICE_STATES[Number(r.state)] ?? String(r.state), createdAt: r.created_at,
    })),
  };
}

export async function listTransactions(opts: { q?: string; page?: number }): Promise<SalesList<TransactionRow>> {
  const term = (opts.q ?? "").trim();
  const where = term ? "WHERE (o.increment_id LIKE ? OR t.txn_id LIKE ?)" : "";
  const like = `%${escapeLike(term)}%`;
  const params: string[] = term ? [like, like] : [];
  const FROM = "FROM sales_payment_transaction t LEFT JOIN sales_flat_order o ON o.entity_id = t.order_id";
  const [count] = await q<{ n: number }>(`SELECT COUNT(*) AS n ${FROM} ${where}`, params);
  const total = Number(count?.n ?? 0);
  const { pages, page } = paging(total, opts.page ?? 1);
  const rows = await q<{ transaction_id: number; increment_id: string | null; txn_id: string | null; parent_txn_id: string | null;
    txn_type: string | null; is_closed: number; created_at: string }>(
    `SELECT t.transaction_id, o.increment_id, t.txn_id, t.parent_txn_id, t.txn_type, t.is_closed,
            DATE_FORMAT(t.created_at, '%Y-%m-%d %H:%i') AS created_at
       ${FROM} ${where}
      ORDER BY t.transaction_id DESC LIMIT ? OFFSET ?`, [...params, SALES_PAGE_SIZE, (page - 1) * SALES_PAGE_SIZE]);
  return {
    page, pages, total,
    rows: rows.map((r) => ({
      id: Number(r.transaction_id), orderNumber: r.increment_id ?? "", transactionId: r.txn_id ?? "",
      parentTransactionId: r.parent_txn_id ?? "", type: r.txn_type ?? "", isClosed: Number(r.is_closed) === 1,
      createdAt: r.created_at,
    })),
  };
}
