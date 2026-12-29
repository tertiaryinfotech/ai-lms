// The "New Course Registration" email (Mage_Sales_Model_Order::sendNewOrderEmail). The body is the
// store's core_email_template (sales_email/order/guest_template); the item table, totals and payment
// block are ports of email/order/items.phtml, email/order/items/order/default.phtml, the Ultimo
// sales/order/totals.phtml (with the SG subsidy rows), tax/order/tax.phtml and each payment method's
// info template, so the message matches what the PHP site sends.

import { formatCurrency } from "./currency.js";
import { q } from "./db.js";
import { emailTemplate, escapeHtml, filterTemplate } from "./emailTemplate.js";
import { addressList, identity, sendMail, storefrontUrl } from "./mail.js";
import { phpUnserialize, type PhpData } from "./phpUnserialize.js";
import { storeConfig } from "./registrationPricing.js";

type OrderRow = {
  entity_id: number; increment_id: string; store_id: number; created_at: string; protect_code: string;
  customer_firstname: string | null; customer_lastname: string | null; customer_email: string;
  customer_note: string | null; customer_note_notify: number | null;
  order_currency_code: string; base_currency_code: string; subtotal: string; discount_amount: string;
  discount_description: string | null; tax_amount: string; grand_total: string; base_grand_total: string;
  method: string; po_number: string | null;
};
type ItemRow = { product_id: number; name: string; sku: string; qty_ordered: string; row_total: string; product_options: string | null };
type AddressRow = Record<"firstname" | "middlename" | "lastname" | "prefix" | "suffix" | "company" | "street" | "city" | "region" | "postcode" | "country_id" | "telephone" | "fax" | "vat_id", string | null>;

const nl2br = (value: string) => value.replace(/(\r\n|\n|\r)/g, "<br />$1");
const countryName = (code: string) => new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;

/** Mage_Core_Helper_Data::formatDate(..., 'long', true) for en_US: "December 2, 2026 9:37:22 AM +08". */
function longDate(utc: string, timeZone: string) {
  const date = new Date(utc.replace(" ", "T") + "Z");
  const day = new Intl.DateTimeFormat("en-US", { timeZone, month: "long", day: "numeric", year: "numeric" }).format(date);
  const time = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true }).format(date);
  const offset = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" }).format(date).split("GMT")[1] ?? "";
  const zone = offset ? offset.replace(/^([+-]\d\d):00$/, "$1").replace(":", "") : "GMT";
  return `${day} ${time} ${zone}`;
}

/** customer/address_templates/html through Mage_Customer_Block_Address_Renderer_Default. */
async function formatAddress(address: AddressRow) {
  const path = "customer/address_templates/html";
  const format = (await storeConfig([path]))[path] ?? "";
  const street = (address.street ?? "").split("\n");
  const data: Record<string, string> = {};
  for (const [key, value] of Object.entries(address)) if (key !== "country_id") data[key] = escapeHtml(value ?? "");
  street.forEach((line, i) => { data[`street${i + 1}`] = escapeHtml(line); });
  data.country = escapeHtml(countryName(address.country_id ?? ""));
  return filterTemplate(format, data).replace(/<br\/>/g, "<br />");
}

async function paymentHtml(order: OrderRow) {
  const base = `payment/${order.method}`;
  const config = await storeConfig([`${base}/title`, `${base}/customtext`, "payment/bankpayment/bank_accounts"]);
  const title = (config[`${base}/title`] ?? "").trim();
  const customText = config[`${base}/customtext`] ? nl2br(config[`${base}/customtext`]) : "";
  if (order.method === "purchaseorder") {
    return `<p>${escapeHtml(title)}</p>\n<p><strong>Cost Center:</strong> <span class="nobr">${escapeHtml(order.po_number ?? "")}</span></p>\n`;
  }
  if (["cash", "invoicing", "cheque", "citrep", "sfec"].includes(order.method)) {
    return `    ${title}  \n${customText ? `    <p>    ${customText}</p>\n` : ""}`;
  }
  if (order.method === "bankpayment") {
    const stored = config["payment/bankpayment/bank_accounts"];
    const columns = (stored ? phpUnserialize(stored) : {}) as Record<string, PhpData[]>;
    const fields = Object.keys(columns);
    const accounts = fields.length ? columns[fields[0]].map((_, i) => Object.fromEntries(fields.map((f) => [f, String(columns[f][i] ?? "")]))).filter((a) => a[fields[0]]) : [];
    const row = (label: string, value: string) => value ? `<tr>\n<td class="bankcol1"><label>${label}</label>: </td>\n<td class="bankcol2">${value}</td>\n</tr>\n` : "";
    return `<p>\n${title} - <span style="font-style:italic;">Account info</span><br />\n${accounts.map((a) =>
      `<br />\n<table class="bankpayment_info">\n<tbody>\n${row("Account Holder", a.account_holder)}${row("Account Number", a.account_number)}${row("Bank Name", a.bank_name)}${row("Bank Code", a.sort_code)}${row("Branch Code", a.branch_code)}</tbody>\n</table>\n${a.iban && a.bic
        ? `<div style="font-style:italic;padding-top:5px;">International</div>\n<table class="bankpayment_info_int">\n<tbody>\n${row("IBAN", a.iban)}${row("BIC", a.bic)}</tbody>\n</table>\n` : ""}`).join("")}${customText ? `<br />\n${customText}<br />\n` : ""}</p>\n`;
  }
  // payment/info/default.phtml; HitPay's title falls back as in Hitpay_Pay_Model_Pay::getTitle.
  return `<p><strong>${escapeHtml(title || (order.method === "hitpay" ? "HitPay Payment Gateway" : ""))}</strong></p>\n\n`;
}

type ItemOption = { label: string; value: string };
const itemOptions = (stored: string | null): ItemOption[] => {
  if (!stored) return [];
  const data = phpUnserialize(stored) as Record<string, PhpData>;
  return ["options", "additional_options", "attributes_info"].flatMap((key) => (Array.isArray(data?.[key]) ? data[key] as PhpData[] : []))
    .map((option) => option as Record<string, PhpData>)
    .map((option) => ({ label: String(option.label ?? ""), value: String(option.value ?? "") }));
};

async function itemsHtml(order: OrderRow, items: ItemRow[], money: (n: number) => string) {
  const rows = await Promise.all(items.map(async (item, i) => {
    const [tag] = await q<{ name: string }>("SELECT name FROM tag t LEFT JOIN tag_relation tg ON (t.tag_id=tg.tag_id) WHERE product_id = ? LIMIT 1", [item.product_id]);
    const options = itemOptions(item.product_options);
    return `<tbody${i % 2 === 0 ? ' bgcolor="#F6F6F6"' : ""}>
<tr>
<td align="left" valign="top" style="font-size:11px; padding:3px 9px; border-bottom:1px dotted #CCCCCC;">
<strong style="font-size:11px;">${escapeHtml(item.name)}</strong>
${options.length ? `<dl style="margin:0; padding:0;">\n${options.map((o) => `<dt><strong><em>${o.label}</em></strong></dt>\n<dd style="margin:0; padding:0 0 0 9px;">\n${nl2br(o.value)}</dd>\n`).join("")}</dl>\n` : ""}${tag ? `<dl style="margin:0; padding:0;">\n<dt><strong><em>Funding Type</em></strong></dt>\n<dd style="margin:0; padding:0 0 0 9px;">${tag.name}</dd>\n</dl>\n` : ""}</td>
<td align="left" valign="top" style="font-size:11px; padding:3px 9px; border-bottom:1px dotted #CCCCCC;">${escapeHtml(item.sku)}</td>
<td align="center" valign="top" style="font-size:11px; padding:3px 9px; border-bottom:1px dotted #CCCCCC;">${Number(item.qty_ordered)}</td>
<td align="right" valign="top" style="font-size:11px; padding:3px 9px; border-bottom:1px dotted #CCCCCC;">
<span class="price">${money(Number(item.row_total))}</span>
</td>
</tr>
</tbody>
`;
  }));

  const cell = 'colspan="3" align="right" style="padding:3px 9px"';
  const value = 'align="right" style="padding:3px 9px"';
  const total = (code: string, label: string, amount: string, strong = false) =>
    `<tr class="${code}">\n<td ${cell}>\n${strong ? `<strong>${escapeHtml(label)}</strong>` : escapeHtml(label)}\n</td>\n<td ${value}>\n${strong ? `<strong>${amount}</strong>` : amount}\n</td>\n</tr>\n`;
  const price = (n: number) => `<span class="price">${money(n)}</span>`;
  const subtotal = Number(order.subtotal), tax = Number(order.tax_amount), grand = Number(order.grand_total), discount = Number(order.discount_amount);

  let subsidy = "";
  if (order.store_id === 1) { // MMD_SingaporePrice_Helper_Data::isActive (Singapore store only)
    const gstPath = "mmd_company/gst/rate";
    const raw = String((await storeConfig([gstPath]))[gstPath] ?? "").replace(/[% ]/g, "");
    const gst = raw === "" ? 0.09 : Number(raw) > 1 ? Number(raw) / 100 : Number(raw);
    if (gst > 0 && tax > 0) {
      const catalogTotal = Math.round(tax / gst * 100) / 100;
      const subsidyAmount = Math.round((catalogTotal - subtotal) * 100) / 100;
      if (subsidyAmount > 0.005) {
        subsidy = `<tr class="total-fee">\n<td ${cell}><strong>Total</strong></td>\n<td ${value}><strong>${price(catalogTotal)}</strong></td>\n</tr>\n<tr class="total-subsidy">\n<td ${cell}>Subsidy</td>\n<td ${value}>${price(subsidyAmount)}</td>\n</tr>\n`;
      }
    }
  }
  const taxRow = `<tr>\n<td ${cell}>\nGST\n</td>\n<td ${value}>${price(tax)}</td>\n</tr>\n`;
  const discountRow = discount !== 0 ? total("discount", order.discount_description ? `Discount (${order.discount_description})` : "Discount", price(discount)) : "";
  const totals = grand
    // Mage_Tax_Block_Sales_Order_Tax::_initGrandTotal (tax/sales_display/grandtotal = 1)
    ? total("grand_total", "Grand Total (Excl.Tax)", price(Math.max(grand - tax, 0)), true) + taxRow + total("grand_total_incl", "Grand Total (Incl.Tax)", price(grand), true)
    : taxRow + total("grand_total", "Grand Total", price(grand), true);
  const charged = order.order_currency_code !== order.base_currency_code
    ? total("base_grandtotal", "Grand Total to be Charged", `<span class="price">${formatCurrency(order.base_currency_code, Number(order.base_grand_total))}</span>`) : "";

  return `<table cellspacing="0" cellpadding="0" border="0" width="650" style="border:1px solid #EAEAEA;">
<thead>
<tr>
<th align="left" bgcolor="#EAEAEA" style="font-size:13px; padding:3px 9px">Item</th>
<th align="left" bgcolor="#EAEAEA" style="font-size:13px; padding:3px 9px">Course Code</th>
<th align="center" bgcolor="#EAEAEA" style="font-size:13px; padding:3px 9px">Pax</th>
<th align="right" bgcolor="#EAEAEA" style="font-size:13px; padding:3px 9px">Subtotal</th>
</tr>
</thead>
${rows.join("")}
<tbody>
${subsidy}${total("subtotal", "Subtotal", price(subtotal))}${discountRow}${totals}${charged}</tbody>
</table>
`;
}

/** Item options of a Sponsorship custom option (MMD_Proforma_Helper_Data::isOrderSelfSponsored). */
function selfSponsored(items: ItemRow[]) {
  let self = false;
  for (const item of items) {
    const sponsorship = itemOptions(item.product_options).find((o) => /sponsorship/i.test(o.label))?.value.trim() ?? "";
    if (/employer|company/i.test(sponsorship)) return false;
    if (/self/i.test(sponsorship)) self = true;
  }
  return self;
}

export async function renderOrderEmail(incrementId: string) {
  const [order] = await q<OrderRow>(
    `SELECT o.*, DATE_FORMAT(o.created_at, "%Y-%m-%d %H:%i:%s") created_at, p.method, p.po_number FROM sales_flat_order o JOIN sales_flat_order_payment p ON p.parent_id = o.entity_id
      WHERE o.increment_id = ?`, [incrementId],
  );
  if (!order) throw new Error(`Order ${incrementId} is missing.`);
  const items = await q<ItemRow>(
    "SELECT product_id, name, sku, qty_ordered, row_total, product_options FROM sales_flat_order_item WHERE order_id = ? AND parent_item_id IS NULL ORDER BY item_id", [order.entity_id],
  );
  const [billing] = await q<AddressRow>(
    "SELECT firstname, middlename, lastname, prefix, suffix, company, street, city, region, postcode, country_id, telephone, fax, vat_id FROM sales_flat_order_address WHERE parent_id = ? AND address_type = 'billing'", [order.entity_id],
  );
  const config = await storeConfig([
    "sales_email/order/guest_template", "general/locale/timezone", "general/store_information/name", "design/email/logo", "design/email/logo_alt",
  ]);
  const template = await emailTemplate(config["sales_email/order/guest_template"]);
  const money = (n: number) => formatCurrency(order.order_currency_code, n);
  const items_html = await itemsHtml(order, items, money);
  const vars = {
    "logo_url": storefrontUrl + "media/email/logo/" + (config["design/email/logo"] ?? ""),
    "logo_alt": config["design/email/logo_alt"] ?? "",
    "order.getCustomerName()": order.customer_firstname ? `${order.customer_firstname} ${order.customer_lastname ?? ""}` : "Guest",
    "order.increment_id": order.increment_id,
    "order.protect_code": order.protect_code,
    "order.getCreatedAtFormated('long')": longDate(order.created_at, config["general/locale/timezone"] ?? "Asia/Singapore"),
    "order.getBillingAddress().format('html')": billing ? await formatAddress(billing) : "",
    "order.getIsNotVirtual()": "",
    "order.getEmailCustomerNote()": order.customer_note_notify ? order.customer_note ?? "" : "",
    "order.getIsSelfSponsored()": selfSponsored(items) ? "1" : "",
    "store.getFrontendName()": config["general/store_information/name"] ?? "",
    "payment_html": await paymentHtml(order),
  };
  return {
    to: order.customer_email,
    name: vars["order.getCustomerName()"],
    subject: filterTemplate(template.subject, vars),
    html: filterTemplate(template.text, vars, () => items_html),
  };
}

/** Send the registration email with the store's sales identity and BCC copies (sales_email/order/*). */
export async function sendOrderEmail(incrementId: string) {
  const config = await storeConfig(["sales_email/order/enabled", "sales_email/order/identity", "sales_email/order/copy_to", "sales_email/order/copy_method"]);
  if (config["sales_email/order/enabled"] === "0") return;
  const email = await renderOrderEmail(incrementId);
  const copies = addressList(config["sales_email/order/copy_to"]);
  const bcc = config["sales_email/order/copy_method"] !== "copy";
  await sendMail({
    id: `order-${incrementId}`, from: await identity(config["sales_email/order/identity"] || "sales"),
    to: [email.to], bcc: bcc ? copies : [], subject: email.subject, html: email.html,
  });
  // copy_method "copy" sends the same message separately to each copy address.
  for (const address of bcc ? [] : copies) {
    await sendMail({ id: `order-${incrementId}-copy-${address}`, from: await identity(config["sales_email/order/identity"] || "sales"), to: [address], subject: email.subject, html: email.html });
  }
}
