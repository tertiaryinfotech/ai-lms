import { createHash, randomBytes } from "node:crypto";
import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool, q, STORE_ID } from "./db.js";
import { emailAddress, field, FormError, priceCart, storeConfig, type Fields } from "./registrationPricing.js";
import type { Cart } from "./storefrontState.js";
import { provisionLearner } from "./learnerAccounts.js";
import { hitpayConfigured } from "./hitpay.js";
import { identity, sendMail } from "./mail.js";
import { sendOrderEmail } from "./orderEmail.js";

const paymentLabels = {
  hitpay: "HitPay Payment Gateway",
  bankpayment: "Bank Transfer",
  cash: "Cash",
  cheque: "WSQ/CASL/SFC (Only for SWDA funded courses)",
  citrep: "IBF-STS Funding (only for IBF-STS courses)",
  sfec: "SFEC (Only for company sponsored)",
  invoicing: "Company Invoicing",
  purchaseorder: "Purchase Order",
  free: "No Payment Required",
} as const;
type Method = keyof typeof paymentLabels;
type PriceCart = Awaited<ReturnType<typeof priceCart>>;
const fundedMethods = ["cheque", "sfec", "citrep"] as const;
const isFundedMethod = (code: Method) => fundedMethods.some((funded) => funded === code);

// Match MMD_FundedPayment: a single TGS- SKU enables the funded methods in a mixed Singapore cart.
export async function paymentMethods(cart: PriceCart) {
  if (cart.total === 0) return [{ code: "free" as const, label: paymentLabels.free }];
  const codes: Method[] = ["bankpayment", "cash", "invoicing", "purchaseorder"];
  if (hitpayConfigured()) codes.unshift("hitpay");
  if (cart.settings.storeCode !== "singapore" || cart.available.some((line) => /^TGS-/i.test(line.sku))) {
    codes.push(...fundedMethods);
  }
  const paths = codes.flatMap((code) => ["active", "title", "sort_order"].map((key) => `payment/${code}/${key}`));
  paths.push("payment/hitpay/paymentlogos");
  paths.push(...fundedMethods.filter((code) => codes.includes(code)).map((code) => `payment/${code}/customtext`));
  const config = await storeConfig(paths);
  return codes.filter((code) => config[`payment/${code}/active`] === "1")
    .sort((a, b) => Math.trunc(Number(config[`payment/${a}/sort_order`] || 0)) - Math.trunc(Number(config[`payment/${b}/sort_order`] || 0)))
    .map((code) => ({
      code,
      label: config[`payment/${code}/title`]?.trim() || paymentLabels[code],
      instructions: config[`payment/${code}/customtext`]?.trim() || undefined,
      // Hitpay_Pay_Block_Form: card logos after the method title.
      logos: code === "hitpay" ? (config["payment/hitpay/paymentlogos"] ?? "").split(",").filter(Boolean) : undefined,
    }));
}

export async function countries() {
  return q<{ code: string }>("SELECT country_id code FROM directory_country ORDER BY country_id");
}

async function billing(fields: Fields) {
  const country = field(fields, "country", 2, "country");
  if (!(await countries()).some(({ code }) => code === country)) throw new FormError("Choose a valid country.");
  const street = [field(fields, "street", 240, "street address"), field(fields, "street2", 240)].filter(Boolean).join("\n");
  if (street.length > 240) throw new FormError("Street address is too long.");
  return {
    firstname: field(fields, "firstname", 100, "first name"),
    lastname: field(fields, "lastname", 100, "last name"),
    email: emailAddress(fields),
    telephone: field(fields, "telephone", 50, "telephone"),
    company: field(fields, "company", 120),
    street,
    city: field(fields, "city", 100, "city"),
    region: field(fields, "region", 100),
    postcode: field(fields, "postcode", 30, "postal code"),
    country_id: country,
  };
}

// Magento 1 stores order-item options as PHP serialized arrays, including byte lengths for UTF-8.
type PhpValue = string | number | PhpValue[] | { [key: string]: PhpValue };
const escapeOption = (value: string) => value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[char]!));
export function phpSerialize(value: PhpValue): string {
  if (typeof value === "string") return `s:${Buffer.byteLength(value)}:"${value}";`;
  if (typeof value === "number") return `i:${value};`;
  const entries = Object.entries(value);
  return `a:${entries.length}:{${entries.map(([key, v]) => phpSerialize(/^\d+$/.test(key) ? Number(key) : key) + phpSerialize(v)).join("")}}`;
}

type DbValue = string | number | null;
async function insert(conn: PoolConnection, table: string, values: Record<string, DbValue>) {
  const [result] = await conn.query<ResultSetHeader>("INSERT INTO ?? SET ?", [table, values]);
  return result.insertId;
}

type Billing = Awaited<ReturnType<typeof billing>>;
type Receipt = { number: string; email: string; name: string; total: string; currency: string; method: Method };
const amount = (cents: number) => (cents / 100).toFixed(2);

async function existingOrder(conn: PoolConnection, key: string) {
  const [rows] = await conn.execute<(Receipt & RowDataPacket)[]>(
    `SELECT o.increment_id number, o.customer_email email, CONCAT(o.customer_firstname, ' ', o.customer_lastname) name,
            o.grand_total total, o.order_currency_code currency, p.method
       FROM sales_flat_order o JOIN sales_flat_order_payment p ON p.parent_id = o.entity_id
      WHERE o.store_id = ? AND o.ext_order_id = ? LIMIT 1`, [STORE_ID, key],
  );
  return rows[0];
}

async function writeOrder(conn: PoolConnection, key: string, cart: PriceCart, address: Billing, method: Method, poNumber: string, configuredStatus?: string): Promise<Receipt> {
  const [sequences] = await conn.execute<RowDataPacket[]>(
    `SELECT s.entity_store_id, s.increment_prefix, s.increment_last_id, e.increment_pad_length
       FROM eav_entity_store s JOIN eav_entity_type e USING (entity_type_id)
      WHERE e.entity_type_code = 'order' AND s.store_id = ? FOR UPDATE`, [STORE_ID],
  );
  const sequence = sequences[0];
  if (!sequence) throw new Error("Magento order increment sequence is missing.");
  const earlier = await existingOrder(conn, key);
  if (earlier) return earlier;
  await provisionLearner(conn, address);
  if (cart.coupon) {
    const [usage] = await conn.execute<ResultSetHeader>(
      "UPDATE salesrule_coupon SET times_used = times_used + 1 WHERE coupon_id = ? AND (usage_limit IS NULL OR usage_limit = 0 OR times_used < usage_limit)",
      [cart.coupon.id],
    );
    if (usage.affectedRows !== 1) throw new FormError("This discount code is no longer available.");
    await conn.execute("UPDATE salesrule SET times_used = times_used + 1 WHERE rule_id = ?", [cart.coupon.ruleId]);
  }
  const prefix = sequence.increment_prefix ?? "";
  const previous = String(sequence.increment_last_id ?? "");
  if (!previous.startsWith(prefix) || !/^\d*$/.test(previous.slice(prefix.length))) throw new Error("Invalid Magento order increment sequence.");
  const number = prefix + String(BigInt(previous.slice(prefix.length) || "0") + 1n).padStart(sequence.increment_pad_length, "0");
  await conn.execute("UPDATE eav_entity_store SET increment_last_id = ? WHERE entity_store_id = ?", [number, sequence.entity_store_id]);
  const now = new Date().toISOString().slice(0, 19).replace("T", " ");
  const state = method === "hitpay" ? "pending_payment" : "new";
  let status = method === "hitpay" ? "pending_payment" : "pending";
  if (configuredStatus) {
    // Magento uses the configured status if it is assigned to any order state.
    const [assigned] = await conn.execute<RowDataPacket[]>(
      "SELECT 1 FROM sales_order_status_state WHERE status = ? LIMIT 1", [configuredStatus],
    );
    if (assigned.length) status = configuredStatus;
  }
  const name = `${address.firstname} ${address.lastname}`;
  const totals = {
    base_subtotal: amount(cart.subtotal), subtotal: amount(cart.displaySubtotal),
    base_tax_amount: amount(cart.tax), tax_amount: amount(cart.displayTax),
    base_grand_total: amount(cart.total), grand_total: amount(cart.displayTotal),
  };
  const orderId = await insert(conn, "sales_flat_order", {
    state, status, increment_id: number, ext_order_id: key, store_id: STORE_ID, store_name: cart.settings.storeName,
    protect_code: randomBytes(3).toString("hex"), is_virtual: 1, customer_is_guest: 1, customer_group_id: 0,
    customer_firstname: address.firstname, customer_lastname: address.lastname, customer_email: address.email,
    base_currency_code: cart.settings.baseCurrency, global_currency_code: cart.settings.baseCurrency,
    store_currency_code: cart.settings.storeCurrency, order_currency_code: cart.currency,
    base_to_global_rate: 1, store_to_base_rate: 1, base_to_order_rate: cart.rate, store_to_order_rate: cart.rate,
    shipping_amount: 0, base_shipping_amount: 0, shipping_tax_amount: 0, base_shipping_tax_amount: 0,
    base_subtotal_incl_tax: amount(cart.subtotal + cart.tax), subtotal_incl_tax: amount(cart.displaySubtotal + cart.displayTax),
    base_total_due: totals.base_grand_total, total_due: totals.grand_total,
    discount_amount: amount(-cart.displayDiscount), base_discount_amount: amount(-cart.discount),
    coupon_code: cart.coupon?.code ?? null, applied_rule_ids: cart.coupon ? String(cart.coupon.ruleId) : null,
    total_item_count: cart.available.length, total_qty_ordered: cart.available.reduce((sum, line) => sum + line.qty, 0),
    created_at: now, updated_at: now, ...totals,
  });
  const billingId = await insert(conn, "sales_flat_order_address", { parent_id: orderId, address_type: "billing", ...address });
  await conn.execute("UPDATE sales_flat_order SET billing_address_id = ? WHERE entity_id = ?", [billingId, orderId]);
  const taxPercent = cart.settings.taxRate * 100;
  const taxId = cart.tax ? await insert(conn, "sales_order_tax", {
    order_id: orderId, code: "SG-GST", title: `GST@${taxPercent}%`, percent: taxPercent,
    amount: totals.tax_amount, base_amount: totals.base_tax_amount, base_real_amount: totals.base_tax_amount,
    priority: 0, position: 0, process: 0, hidden: 0,
  }) : null;
  for (const line of cart.available) {
    const itemId = await insert(conn, "sales_flat_order_item", {
      order_id: orderId, store_id: STORE_ID, product_id: line.product, product_type: "virtual", is_virtual: 1,
      name: line.name, sku: line.sku, qty_ordered: line.qty,
      product_options: phpSerialize({
        info_buyRequest: { product: String(line.product), qty: line.qty, options: Object.fromEntries(Object.entries(line.options).map(([id, values]) => [id, values.length === 1 ? values[0] : values])) },
        options: line.details.map((option) => option.option_type === "field" || option.option_type === "area"
          ? { ...option, value: escapeOption(option.value), print_value: escapeOption(option.print_value) }
          : option),
      }),
      base_price: amount(line.unit), price: amount(line.displayUnit), base_original_price: line.price,
      original_price: amount(Math.round(line.price * cart.rate * 100)), tax_percent: taxPercent,
      base_tax_amount: amount(line.tax), tax_amount: amount(line.displayTax),
      base_discount_amount: amount(line.discount), discount_amount: amount(line.displayDiscount),
      applied_rule_ids: line.discount && cart.coupon ? String(cart.coupon.ruleId) : null,
      base_row_total: amount(line.subtotal), row_total: amount(line.displaySubtotal),
      base_row_total_incl_tax: amount(line.subtotal + line.tax), row_total_incl_tax: amount(line.displaySubtotal + line.displayTax),
      base_price_incl_tax: amount(Math.round((line.subtotal + line.tax) / line.qty)), price_incl_tax: amount(Math.round((line.displaySubtotal + line.displayTax) / line.qty)),
      created_at: now, updated_at: now,
    });
    if (taxId && line.tax) await insert(conn, "sales_order_tax_item", { tax_id: taxId, item_id: itemId, tax_percent: taxPercent });
  }
  await insert(conn, "sales_flat_order_payment", {
    parent_id: orderId, method, amount_ordered: totals.grand_total, base_amount_ordered: totals.base_grand_total,
    po_number: poNumber || null,
  });
  await insert(conn, "sales_flat_order_grid", {
    entity_id: orderId, status, store_id: STORE_ID, store_name: cart.settings.storeName, increment_id: number,
    billing_name: name, grand_total: totals.grand_total, base_grand_total: totals.base_grand_total,
    base_currency_code: cart.settings.baseCurrency, order_currency_code: cart.currency, created_at: now, updated_at: now,
  });
  return { number, email: address.email, name, total: totals.grand_total, currency: cart.currency, method };
}

/** A plain-text storefront email from the store's general contact identity. */
export async function captureMail(id: string, to: string, subject: string, body: string, replyTo?: string) {
  await sendMail({ id, from: await identity("general"), to: [to], replyTo, subject, text: body });
}

export async function register(cart: Cart, fields: Fields) {
  const key = "react-local-" + createHash("sha256").update(`${cart.id}:${cart.revision}`).digest("hex");
  const conn = await pool.getConnection();
  let receipt: Receipt;
  try {
    const previous = await existingOrder(conn, key);
    if (previous) {
      receipt = previous;
    } else {
      const priced = await priceCart(cart.items, cart.coupon);
      if (!priced.lines.length || priced.available.length !== priced.lines.length) throw new FormError("Update your cart before placing this registration.");
      if (cart.coupon && !priced.coupon) throw new FormError("This discount code is no longer available. Update your cart to continue.");
      if (field(fields, "quote", 100) !== checkoutQuote(priced)) throw new FormError("The price or currency changed. Reload checkout to review the new total.");
      const address = await billing(fields);
      const code = field(fields, "payment", 30);
      const method = (await paymentMethods(priced)).find((candidate) => candidate.code === code)?.code;
      if (!method) throw new FormError("Choose an available payment method.");
      const poNumber = method === "purchaseorder" ? field(fields, "po_number", 100, "purchase order number") : "";
      const statusPath = `payment/${method}/order_status`;
      const configuredStatus = isFundedMethod(method) ? (await storeConfig([statusPath]))[statusPath] : undefined;
      await conn.beginTransaction();
      try {
        receipt = await writeOrder(conn, key, priced, address, method, poNumber, configuredStatus);
        await conn.commit();
      } catch (error) {
        await conn.rollback();
        throw error;
      }
    }
  } finally {
    conn.release();
  }
  // Magento emails offline registrations at once; HitPay registrations after the payment is confirmed.
  if (receipt.method === "hitpay") return { number: receipt.number, redirect: "/hitpay/payment/create/" };
  await sendOrderEmail(receipt.number);
  await pool.execute("UPDATE sales_flat_order SET email_sent = 1 WHERE increment_id = ?", [receipt.number]);
  return { number: receipt.number, redirect: "/checkout/onepage/success/" };
}

export function checkoutQuote(cart: PriceCart) {
  return createHash("sha256").update(JSON.stringify([
    cart.currency, cart.rate, cart.coupon?.id, cart.available.map((line) => [line.key, line.qty, line.unit, line.tax, line.discount, line.details, line.displaySubtotal, line.displayTax]),
  ])).digest("hex");
}
