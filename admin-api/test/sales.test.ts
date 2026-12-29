// Sales → Invoices and Transactions (read only) against the local dev database. Seeds one order with an invoice grid
// row and two payment transactions, and removes exactly those rows.
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { listInvoices, listTransactions } from "../src/routeDb.js";
import { closeDb, insertRow, query } from "./support/dialect.js";

const ORDER_ID = 990981;
const INVOICE_ID = 990981;
const ORDER_NO = "TSTSALE-990981";
const txnIds: number[] = [];

before(async () => {
  await query(
    "INSERT INTO sales_flat_order (entity_id, state, status, increment_id, created_at, customer_email, customer_firstname, customer_lastname) VALUES (?, 'processing', 'processing', ?, NOW(), 'sales-test@example.test', 'Sal', 'Test')",
    [ORDER_ID, ORDER_NO]);
  await query(
    "INSERT INTO sales_flat_invoice_grid (entity_id, store_id, order_id, state, increment_id, order_increment_id, created_at, billing_name, grand_total, base_grand_total, order_currency_code) VALUES (?, 1, ?, 2, 'TSTINV-990981', ?, NOW(), 'Sal Test', 120.50, 120.50, 'SGD')",
    [INVOICE_ID, ORDER_ID, ORDER_NO]);
  for (const [txn, type] of [["TSTTXN-A", "authorization"], ["TSTTXN-B", "capture"]]) {
    txnIds.push(await insertRow(
      "INSERT INTO sales_payment_transaction (order_id, payment_id, txn_id, txn_type, is_closed, additional_information, created_at) VALUES (?, 0, ?, ?, 1, 'card ending 4242 gateway-secret', NOW())",
      [ORDER_ID, txn, type], "transaction_id"));
  }
});

after(async () => {
  for (const id of txnIds) await query("DELETE FROM sales_payment_transaction WHERE transaction_id = ?", [id]);
  await query("DELETE FROM sales_flat_invoice_grid WHERE entity_id = ?", [INVOICE_ID]);
  await query("DELETE FROM sales_flat_order WHERE entity_id = ?", [ORDER_ID]);
  await closeDb();
});

test("invoices list the grid rows with their state label and search by invoice, order or billing name", async () => {
  const all = await listInvoices({});
  const ours = all.rows.find((r) => r.id === INVOICE_ID);
  assert.ok(ours, "the seeded invoice is on the first page (newest first)");
  assert.equal(ours!.invoiceNumber, "TSTINV-990981");
  assert.equal(ours!.state, "Paid");
  assert.equal(ours!.grandTotal, 120.5);
  assert.equal(ours!.currency, "SGD");
  assert.equal(ours!.billingName, "Sal Test");
  assert.ok((await listInvoices({ q: "Sal Test" })).rows.some((r) => r.id === INVOICE_ID), "search by billing name");
  assert.ok((await listInvoices({ q: ORDER_NO })).rows.some((r) => r.id === INVOICE_ID), "search by order number");
  assert.equal((await listInvoices({ q: "no-such-invoice-zzz" })).rows.length, 0);
});

test("transactions list the payments without gateway detail, search by order or transaction", async () => {
  const hits = (await listTransactions({ q: ORDER_NO })).rows;
  assert.equal(hits.length, 2);
  const capture = hits.find((r) => r.transactionId === "TSTTXN-B")!;
  assert.equal(capture.type, "capture");
  assert.equal(capture.isClosed, true);
  assert.equal(capture.orderNumber, ORDER_NO);
  assert.equal((await listTransactions({ q: "TSTTXN-A" })).rows.length, 1, "search by transaction id");
  assert.equal(JSON.stringify(hits).includes("gateway-secret"), false, "additional information is never returned");
});

test("paging stays within the page count and the page is clamped", async () => {
  const page = await listTransactions({ page: 999 });
  assert.equal(page.page, page.pages, "a page past the end is the last page");
  const first = await listInvoices({ page: 0 });
  assert.equal(first.page, 1);
});
