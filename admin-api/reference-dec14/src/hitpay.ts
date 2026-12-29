// Port of the Hitpay_Pay module (app/code/community/Hitpay/Pay): create a HitPay payment request for a
// placed registration, send the learner to HitPay, then settle the order from the return, the status
// poll or the webhook. Keys come only from api/.env (HITPAY_API_KEY, HITPAY_SALT) and HITPAY_MODE
// defaults to the sandbox: the keys saved in core_config_data are production keys and are never used.
//
// Local difference: HitPay cannot reach a localhost webhook, so the status poll also asks HitPay's API
// for the payment request and settles the order from that answer.

import { createHmac, timingSafeEqual } from "node:crypto";
import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool, q } from "./db.js";
import { storefrontUrl } from "./mail.js";
import { sendOrderEmail } from "./orderEmail.js";
import { storeConfig } from "./registrationPricing.js";

const apiKey = process.env.HITPAY_API_KEY ?? "";
const salt = process.env.HITPAY_SALT ?? "";
const endpoint = process.env.HITPAY_MODE === "live" ? "https://api.hit-pay.com/v1" : "https://api.sandbox.hit-pay.com/v1";

/** Hitpay_Pay_Model_Pay::isAvailable needs both the API key and the salt. */
export const hitpayConfigured = () => Boolean(apiKey && salt);

async function hitpayRequest(method: "GET" | "POST", path: string, body?: Record<string, string>) {
  const response = await fetch(endpoint + path, {
    method,
    headers: { "X-BUSINESS-API-KEY": apiKey, "X-Requested-With": "XMLHttpRequest", "Content-Type": "application/x-www-form-urlencoded" },
    body: body ? new URLSearchParams(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(result.message ?? `HitPay returned HTTP ${response.status}.`));
  return result as Record<string, unknown>;
}

type Order = {
  entity_id: number; increment_id: string; state: string; status: string; grand_total: string; base_grand_total: string;
  order_currency_code: string; customer_firstname: string; customer_lastname: string; customer_email: string; store_id: number;
};
type Payment = { id: number; payment_id: string; status: string | null; is_paid: number };

async function order(increment: string, conn: PoolConnection | typeof pool = pool) {
  const [rows] = await conn.query<(Order & RowDataPacket)[]>(
    `SELECT o.entity_id, o.increment_id, o.state, o.status, o.grand_total, o.base_grand_total, o.order_currency_code,
            o.customer_firstname, o.customer_lastname, o.customer_email, o.store_id
       FROM sales_flat_order o JOIN sales_flat_order_payment p ON p.parent_id = o.entity_id
      WHERE o.increment_id = ? AND p.method = 'hitpay'`, [increment],
  );
  return rows[0];
}
const payment = async (orderId: number) =>
  (await q<Payment>("SELECT id, payment_id, status, is_paid FROM hitpay_payments WHERE order_id = ? ORDER BY id DESC LIMIT 1", [orderId]))[0];
const sameAmount = (a: string | number, b: string | number) => Math.round(Number(a) * 100) === Math.round(Number(b) * 100);
const mageUrl = (route: string, increment: string) => `${storefrontUrl}hitpay/payment/${route}/order_id/${increment}/`;

/** PaymentController::createAction: returns the HitPay checkout URL for the session's order. */
export async function createPayment(increment: string) {
  const current = await order(increment);
  if (!current) return null;
  const name = (await storeConfig(["general/store_information/name"]))["general/store_information/name"] || storefrontUrl;
  const result = await hitpayRequest("POST", "/payment-requests", {
    amount: Number(current.grand_total).toFixed(2), currency: current.order_currency_code,
    reference_number: current.increment_id, webhook: mageUrl("webhook", current.increment_id),
    redirect_url: mageUrl("confirmation", current.increment_id), channel: "api_magento",
    name: `${current.customer_firstname} ${current.customer_lastname}`, email: current.customer_email, purpose: name,
  });
  const previous = await payment(current.entity_id);
  const values = [String(result.id), current.grand_total, current.order_currency_code, String(result.status), current.entity_id, current.increment_id];
  if (previous) {
    await pool.execute("UPDATE hitpay_payments SET payment_id = ?, amount = ?, currency_id = ?, status = ?, order_id = ?, order_increment_id = ? WHERE id = ?", [...values, previous.id]);
  } else {
    await pool.execute(
      `INSERT INTO hitpay_payments (payment_id, amount, currency_id, status, order_id, order_increment_id, quote_id, customer_id, is_paid, is_refunded)
       VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, 0)`, values,
    );
  }
  if (result.status !== "pending") throw new Error(`Status from gateway is ${String(result.status)} .`);
  return String(result.url);
}

async function history(conn: PoolConnection, orderId: number, status: string, comment: string, entity = "order") {
  await conn.execute(
    "INSERT INTO sales_flat_order_status_history (parent_id, is_customer_notified, is_visible_on_front, comment, status, created_at, entity_name) VALUES (?, 0, 0, ?, ?, UTC_TIMESTAMP(), ?)",
    [orderId, comment, status, entity],
  );
}

async function setStatus(conn: PoolConnection, orderId: number, state: string, status: string) {
  await conn.execute("UPDATE sales_flat_order SET state = ?, status = ?, updated_at = UTC_TIMESTAMP() WHERE entity_id = ?", [state, status, orderId]);
  await conn.execute("UPDATE sales_flat_order_grid SET status = ?, updated_at = UTC_TIMESTAMP() WHERE entity_id = ?", [status, orderId]);
}

/** Mage_Sales_Model_Order::registerCancellation (no stock or shipping on a course registration). */
export async function cancelOrder(increment: string, comment: string) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const current = await order(increment, conn);
    if (current && !["canceled", "complete", "closed", "processing"].includes(current.state)) {
      await conn.execute(
        `UPDATE sales_flat_order SET subtotal_canceled = subtotal, base_subtotal_canceled = base_subtotal, tax_canceled = tax_amount,
           base_tax_canceled = base_tax_amount, discount_canceled = discount_amount, base_discount_canceled = base_discount_amount,
           total_canceled = grand_total, base_total_canceled = base_grand_total WHERE entity_id = ?`, [current.entity_id],
      );
      await conn.execute("UPDATE sales_flat_order_item SET qty_canceled = qty_ordered WHERE order_id = ?", [current.entity_id]);
      await setStatus(conn, current.entity_id, "canceled", "canceled");
      await history(conn, current.entity_id, "canceled", comment);
    }
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

/** PaymentController::createInvoice: an offline-captured invoice for the whole registration. */
async function invoice(conn: PoolConnection, current: Order, transactionId: string) {
  const [[sequence]] = await conn.query<RowDataPacket[]>(
    `SELECT s.entity_store_id, s.increment_prefix, s.increment_last_id, e.increment_pad_length FROM eav_entity_store s
       JOIN eav_entity_type e USING (entity_type_id) WHERE e.entity_type_code = 'invoice' AND s.store_id = ? FOR UPDATE`, [current.store_id],
  );
  const prefix = sequence.increment_prefix ?? "";
  const number = prefix + String(BigInt(String(sequence.increment_last_id ?? prefix).slice(prefix.length) || "0") + 1n).padStart(sequence.increment_pad_length, "0");
  await conn.execute("UPDATE eav_entity_store SET increment_last_id = ? WHERE entity_store_id = ?", [number, sequence.entity_store_id]);
  const [result] = await conn.execute<ResultSetHeader>(
    `INSERT INTO sales_flat_invoice (store_id, order_id, increment_id, state, transaction_id, is_used_for_refund, can_void_flag, email_sent,
       base_grand_total, grand_total, base_subtotal, subtotal, base_tax_amount, tax_amount, base_discount_amount, discount_amount,
       base_subtotal_incl_tax, subtotal_incl_tax, shipping_amount, base_shipping_amount, total_qty, billing_address_id,
       base_currency_code, global_currency_code, store_currency_code, order_currency_code, base_to_global_rate, base_to_order_rate,
       store_to_base_rate, store_to_order_rate, created_at, updated_at)
     SELECT store_id, entity_id, ?, 2, ?, 0, 0, 0, base_grand_total, grand_total, base_subtotal, subtotal, base_tax_amount, tax_amount,
       base_discount_amount, discount_amount, base_subtotal_incl_tax, subtotal_incl_tax, 0, 0, total_qty_ordered, billing_address_id,
       base_currency_code, global_currency_code, store_currency_code, order_currency_code, base_to_global_rate, base_to_order_rate,
       store_to_base_rate, store_to_order_rate, UTC_TIMESTAMP(), UTC_TIMESTAMP()
     FROM sales_flat_order WHERE entity_id = ?`, [number, transactionId, current.entity_id],
  );
  await conn.execute(
    `INSERT INTO sales_flat_invoice_item (parent_id, order_item_id, product_id, sku, name, qty, price, base_price, row_total, base_row_total,
       tax_amount, base_tax_amount, discount_amount, base_discount_amount, price_incl_tax, base_price_incl_tax, row_total_incl_tax, base_row_total_incl_tax)
     SELECT ?, item_id, product_id, sku, name, qty_ordered, price, base_price, row_total, base_row_total, tax_amount, base_tax_amount,
       discount_amount, base_discount_amount, price_incl_tax, base_price_incl_tax, row_total_incl_tax, base_row_total_incl_tax
     FROM sales_flat_order_item WHERE order_id = ? AND parent_item_id IS NULL`, [result.insertId, current.entity_id],
  );
  await conn.execute(
    `INSERT INTO sales_flat_invoice_grid (entity_id, store_id, base_grand_total, grand_total, order_id, state, store_currency_code,
       order_currency_code, base_currency_code, global_currency_code, increment_id, order_increment_id, created_at, order_created_at, billing_name)
     SELECT i.entity_id, i.store_id, i.base_grand_total, i.grand_total, o.entity_id, i.state, o.store_currency_code, o.order_currency_code,
       o.base_currency_code, o.global_currency_code, i.increment_id, o.increment_id, i.created_at, o.created_at, g.billing_name
     FROM sales_flat_invoice i JOIN sales_flat_order o ON o.entity_id = i.order_id LEFT JOIN sales_flat_order_grid g ON g.entity_id = o.entity_id
     WHERE i.entity_id = ?`, [result.insertId],
  );
  await conn.execute(
    `UPDATE sales_flat_order SET total_invoiced = grand_total, base_total_invoiced = base_grand_total, total_paid = grand_total,
       base_total_paid = base_grand_total, subtotal_invoiced = subtotal, base_subtotal_invoiced = base_subtotal, tax_invoiced = tax_amount,
       base_tax_invoiced = base_tax_amount, discount_invoiced = discount_amount, base_discount_invoiced = base_discount_amount,
       total_due = 0, base_total_due = 0 WHERE entity_id = ?`, [current.entity_id],
  );
  await conn.execute(
    `UPDATE sales_flat_order_item SET qty_invoiced = qty_ordered, row_invoiced = row_total, base_row_invoiced = base_row_total,
       tax_invoiced = tax_amount, base_tax_invoiced = base_tax_amount, discount_invoiced = discount_amount,
       base_discount_invoiced = base_discount_amount WHERE order_id = ?`, [current.entity_id],
  );
  await conn.execute(
    "UPDATE sales_flat_order_payment SET amount_paid = amount_ordered, base_amount_paid = base_amount_ordered, last_trans_id = ? WHERE parent_id = ?",
    [transactionId, current.entity_id],
  );
}

type Settlement = { status: string; paymentId: string; requestId?: string; amount: string; currency: string; reference: string };

/** The status branches of PaymentController::webhookAction. Runs once per order (hitpay_webhook_order). */
async function settle(increment: string, result: Settlement) {
  const conn = await pool.getConnection();
  let notify = false;
  try {
    await conn.beginTransaction();
    const current = await order(increment, conn);
    if (!current) { await conn.commit(); return; }
    const [seen] = await conn.query<RowDataPacket[]>("SELECT 1 FROM hitpay_webhook_order WHERE order_id = ? LIMIT 1", [current.entity_id]);
    const saved = await payment(current.entity_id);
    if (seen.length || !saved || saved.is_paid) { await conn.commit(); return; }
    await conn.execute("INSERT INTO hitpay_webhook_order (order_id) VALUES (?)", [current.entity_id]);
    let status = result.status;
    let paid = 0;
    if (status === "completed" && sameAmount(current.grand_total, result.amount) && increment === result.reference && current.order_currency_code === result.currency) {
      const configured = (await storeConfig(["payment/hitpay/new_order_status"]))["payment/hitpay/new_order_status"] || "processing";
      const [[stateRow]] = await conn.query<RowDataPacket[]>("SELECT state FROM sales_order_status_state WHERE status = ?", [configured]);
      await setStatus(conn, current.entity_id, stateRow?.state ?? "processing", configured);
      await history(conn, current.entity_id, configured, `Hitpay payment successful. Transaction ID: ${result.paymentId}`);
      await invoice(conn, current, result.paymentId);
      paid = 1;
      notify = true;
    } else if (status === "pending") {
      await setStatus(conn, current.entity_id, "new", "pending");
      await history(conn, current.entity_id, "pending", `Hitpay payment is pending. Transaction ID: ${result.paymentId}`);
      status = "completed"; // as the PHP module records it
      notify = true;
    } else {
      const comment = status === "failed" ? `Payment Failed. Transaction Id: ${result.paymentId}` : `Payment returned unknown status. Transaction Id: ${result.paymentId}`;
      status = "failed";
      await conn.execute("UPDATE sales_flat_order_item SET qty_canceled = qty_ordered WHERE order_id = ?", [current.entity_id]);
      await setStatus(conn, current.entity_id, "canceled", "canceled");
      await history(conn, current.entity_id, "canceled", comment);
    }
    await conn.execute(
      "UPDATE hitpay_payments SET transaction_id = ?, payment_request_id = COALESCE(?, payment_request_id), is_paid = ?, currency_id = ?, amount = ?, status = ?, updated_at = NOW() WHERE id = ?",
      [result.paymentId, result.requestId ?? null, paid, result.currency, result.amount, status, saved.id],
    );
    if (notify) await conn.execute("UPDATE sales_flat_order SET email_sent = 1 WHERE entity_id = ?", [current.entity_id]);
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
  if (notify) await sendOrderEmail(increment);
}

/** HitPay webhook: form fields signed with the salt (Client::generateSignatureArray). */
export async function webhook(increment: string, fields: Record<string, string>) {
  const { hmac, ...data } = fields;
  if (!hmac || !salt) return;
  const source = Object.keys(data).sort().map((key) => key + data[key]).join("");
  const expected = Buffer.from(createHmac("sha256", salt).update(source).digest("hex"));
  const given = Buffer.from(hmac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    await cancelOrder(increment, "Payment failed. Error: HitPay: hmac is not the same like generated");
    return;
  }
  await settle(increment, {
    status: String(data.status ?? "").replace(/<[^>]*>/g, "").trim(), paymentId: data.payment_id ?? "", requestId: data.payment_request_id,
    amount: data.amount ?? "", currency: data.currency ?? "", reference: data.reference_number ?? "",
  });
}

/** PaymentController::confirmationAction: the learner returns from HitPay. */
export async function confirmation(increment: string, params: { status?: string; reference?: string }) {
  const current = await order(increment);
  if (!current) return { canceled: "No relation found with this transaction in the store." };
  if (["processing", "complete", "closed"].includes(current.state)) return {};
  if (params.status === "canceled") return { canceled: "Transaction canceled by customer/gateway. " };
  if ((await payment(current.entity_id))?.payment_id !== params.reference) return { canceled: "Transaction references check failed. " };
  return {};
}

/** PaymentController::statusAction, polled by the awaiting page. */
export async function paymentStatus(increment: string, paymentId: string) {
  const current = await order(increment);
  if (!current) return { status: "error", redirect: "", message: "This order is not found." };
  let saved = await payment(current.entity_id);
  if (!saved || saved.payment_id !== paymentId) return { status: "error", redirect: "", message: "Transaction references check failed. " };
  if (saved.status === "pending" && !saved.is_paid) {
    const request = await hitpayRequest("GET", `/payment-requests/${encodeURIComponent(paymentId)}`);
    const paid = (request.payments as { id: string; status: string; amount: string; currency: string }[] | undefined)?.find((p) => p.status === "succeeded");
    if (request.status === "completed" && paid) {
      await settle(increment, { status: "completed", paymentId: paid.id, requestId: paymentId, amount: paid.amount, currency: paid.currency.toUpperCase(), reference: String(request.reference_number) });
    } else if (request.status === "failed" || request.status === "expired") {
      await settle(increment, { status: "failed", paymentId: "", amount: current.grand_total, currency: current.order_currency_code, reference: increment });
    }
    saved = await payment(current.entity_id);
  }
  if (saved?.status === "completed") return { status: "completed", redirect: "/checkout/onepage/success/", message: "" };
  if (saved?.status === "failed") return { status: "failed", redirect: "/checkout/onepage/", message: "" };
  return { status: "wait", redirect: "", message: "" };
}

export async function awaitingParams(increment: string) {
  const current = await order(increment);
  const saved = current && await payment(current.entity_id);
  return saved ? { order_id: current.entity_id, payment_id: saved.payment_id, increment } : null;
}
