import { registrationProduct } from "./catalog.js";
import { couponRule } from "./cartCoupons.js";
import { currentCurrency, convert, formatRaw } from "./currency.js";
import { q, STORE_ID } from "./db.js";
import type { CartItem } from "./storefrontState.js";

export class FormError extends Error {}
export type Fields = Record<string, string | string[] | undefined>;

export function field(fields: Fields, key: string, limit: number, label?: string) {
  const raw = fields[key];
  const value = typeof raw === "string" ? raw.trim() : "";
  if (value.length > limit || (label && !value)) throw new FormError(`Enter a valid ${label ?? key} (up to ${limit} characters).`);
  return value;
}

export function emailAddress(fields: Fields) {
  const value = field(fields, "email", 254, "email address");
  if (!/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(value)) {
    throw new FormError("Enter a valid email address.");
  }
  return value;
}

export function qtyValue(value: string) {
  const qty = Number(value || "1");
  if (!Number.isInteger(qty) || qty < 1 || qty > 20) throw new FormError("Choose between 1 and 20 participants.");
  return qty;
}

export function optionFields(fields: Fields, name: "options" | "ratings") {
  const out: Record<string, string[]> = {};
  for (const [key, input] of Object.entries(fields)) {
    const m = key.match(new RegExp("^" + name + "\\[(\\d+)\\](?:\\[\\])?$"));
    if (m && input !== undefined) {
      const values = (Array.isArray(input) ? input : [input]).map((value) => value.trim()).filter(Boolean);
      if (values.length) out[m[1]] = [...new Set([...(out[m[1]] ?? []), ...values])];
    }
  }
  return out;
}

export async function storeConfig(paths: string[]) {
  const rows = await q<{ path: string; value: string }>(
    `SELECT c.path, c.value FROM core_config_data c JOIN core_store s ON s.store_id = ?
     WHERE c.path IN (?) AND ((c.scope = 'default' AND c.scope_id = 0)
       OR (c.scope = 'websites' AND c.scope_id = s.website_id)
       OR (c.scope = 'stores' AND c.scope_id = s.store_id))
     ORDER BY FIELD(c.scope, 'default', 'websites', 'stores')`, [STORE_ID, paths],
  );
  return Object.fromEntries(rows.map((row) => [row.path, row.value]));
}

const funding = {
  "singaporean above 40 yrs old": "above_40",
  "singaporean below 40 yrs old": "below_40",
  "singapore pr": "pr",
  "non singaporean": "non_sg",
  "sme (singaporean/pr direct hire)": "sme",
} as Record<string, string>;
const fundingPrefix = "mmd_company/sg_funding/";
const gstPath = "mmd_company/gst/rate";
export const toCents = (amount: number) => Math.round((amount + Number.EPSILON) * 100);

export function fundingPercent(config: Record<string, string>, label: string) {
  const suffix = funding[label.trim().toLowerCase().replace(/\s+/g, " ")];
  return suffix ? Math.max(0, Math.min(100, Number(config[fundingPrefix + suffix]) || 0)) : 0;
}

export async function registrationConfig() {
  const [store] = await q<{ code: string; name: string; website: string; store_group: string }>(
    "SELECT s.code, s.name, w.name website, g.name store_group FROM core_store s JOIN core_website w USING (website_id) JOIN core_store_group g USING (group_id) WHERE s.store_id = ?", [STORE_ID],
  );
  if (store?.code !== "singapore") throw new FormError("Local checkout is available for the Singapore store snapshot.");
  const config = await storeConfig([gstPath, "currency/options/base", "currency/options/default", ...Object.values(funding).map((name) => fundingPrefix + name)]);
  const raw = config[gstPath] ? Number(config[gstPath].replace(/[% ]/g, "")) : 0.09;
  return {
    config, storeCode: store.code, taxRate: raw > 1 ? raw / 100 : raw, baseCurrency: config["currency/options/base"] || "SGD",
    storeCurrency: config["currency/options/default"] || "SGD",
    storeName: [store.website, store.store_group, store.name].join("\n"),
  };
}

export async function priceItem(item: CartItem, settings: Awaited<ReturnType<typeof registrationConfig>>) {
  const product = await registrationProduct(item.product);
  if (!product) throw new FormError("This course is no longer available for registration.");
  if (Object.keys(item.options).some((id) => !product.options.some((option) => String(option.id) === id))) {
    throw new FormError("The course options have changed. Please select them again.");
  }
  const dates = product.options.find((option) => option.title === "Course Date");
  const times = product.options.find((option) => option.title === "Course Time");
  const date = dates?.values.find((value) => item.options[dates.id]?.includes(String(value.id)));
  if (date && times) {
    const matching = times.values.filter((value) => date.dependentIds.includes(value.groupId));
    if (matching.length && item.options[times.id]?.some((id) => !matching.some((value) => String(value.id) === id))) {
      throw new FormError("Choose a Course Time available on the selected Course Date.");
    }
  }
  let additions = 0;
  let discount = 0;
  const details = [];
  const optionAmount = (price: number, type: string | null) => type === "percent" ? product.price * price / 100 : price;
  for (const option of product.options) {
    const selected = item.options[option.id] ?? [];
    if (!selected.length) {
      if (option.required) throw new FormError(`Select or enter ${option.title}.`);
      continue;
    }
    const multiple = option.type === "checkbox" || option.type === "multiple";
    if (!multiple && selected.length !== 1) throw new FormError(`Choose one value for ${option.title}.`);
    let value: string;
    if (option.type === "field" || option.type === "area") {
      value = selected[0];
      if (value.length > (option.maxLength || 2000)) throw new FormError(`${option.title} is too long.`);
      additions += optionAmount(option.price, option.priceType);
    } else {
      const labels = [];
      for (const id of selected) {
        const v = option.values.find((candidate) => String(candidate.id) === id);
        if (!v) throw new FormError(`Choose a valid value for ${option.title}.`);
        labels.push(v.title);
        additions += optionAmount(v.price, v.priceType);
        discount = Math.max(discount, fundingPercent(settings.config, v.title));
      }
      value = labels.join(", ");
    }
    details.push({ label: option.title, value, print_value: value, option_id: String(option.id), option_type: option.type, option_value: selected.join(",") });
  }
  const unit = toCents(Math.max(0, discount ? product.price * (1 - discount / 100) : product.price + additions));
  const tax = toCents(product.price * settings.taxRate * item.qty);
  return { ...item, ...product, key: item.key, options: item.options, details, unit, subtotal: unit * item.qty, tax, funded: discount > 0 || product.sku.startsWith("TGS-") };
}

export async function priceCart(items: CartItem[], code = "") {
  const settings = await registrationConfig();
  const coupon = await couponRule(code);
  const lines = await Promise.all(items.map((item) => priceItem(item, settings).catch((error) => {
    if (!(error instanceof FormError)) throw error;
    return { ...item, error: error.message };
  })));
  const rate = convert(1);
  const displayCents = (cents: number) => Math.round(cents * rate);
  const available = lines.flatMap((line) => {
    if ("error" in line) return [];
    const discount = coupon && !line.funded && (!coupon.sku || coupon.sku === line.sku) ? Math.round(line.subtotal * coupon.percent / 100) : 0;
    return [{
      ...line, discount, displayUnit: displayCents(line.unit), displayDiscount: displayCents(discount),
      displaySubtotal: displayCents(line.subtotal), displayTax: displayCents(line.tax),
    }];
  });
  const subtotal = available.reduce((sum, line) => sum + line.subtotal, 0);
  const tax = available.reduce((sum, line) => sum + line.tax, 0);
  const displaySubtotal = available.reduce((sum, line) => sum + line.displaySubtotal, 0);
  const displayTax = available.reduce((sum, line) => sum + line.displayTax, 0);
  const discount = available.reduce((sum, line) => sum + line.discount, 0);
  const displayDiscount = available.reduce((sum, line) => sum + line.displayDiscount, 0);
  return {
    settings, lines, available, rate, currency: currentCurrency(), coupon: discount > 0 ? coupon : null,
    subtotal, tax, discount, total: subtotal + tax - discount,
    displaySubtotal, displayTax, displayDiscount, displayTotal: displaySubtotal + displayTax - displayDiscount,
  };
}

export const showCents = (cents: number) => formatRaw(cents / 100);
