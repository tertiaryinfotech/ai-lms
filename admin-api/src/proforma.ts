// Sales → Pro Forma Invoice, lookup (read only). Port of ProformaController::indexAction: every order with the given
// increment ID (exact match, newest first) with its customer, date, total and course names. The PDF (printAction) is
// not ported yet.

import { q } from "./db.js";
import { phpUnserialize } from "./phpSerialize.js";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The order's date in the store's timezone (Singapore), formatted like PHP's 'medium' date: "28 Dec 2026". */
export function storeDate(createdUtc: string): string {
  const d = new Date(createdUtc.replace(" ", "T") + "Z");
  const [y, m, day] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(d).split("-").map(Number);
  return `${day} ${MON[m - 1]} ${y}`;
}

export type ProformaOrder = {
  orderId: number; increment: string; created: string; customer: string; grand: string; courses: string[];
  /** Only self-sponsored registrations get a pro forma (MMD_Proforma_Helper_Data::isOrderSelfSponsored). */
  selfSponsored: boolean;
};

type Obj = Record<string, unknown>;
const optionValues = (v: unknown): unknown[] => (Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v as Obj) : []);

/** The "Sponsorship" custom-option value of one order item ('' when it has none), read from its serialized options. */
export function sponsorshipOf(options: Obj | null): string {
  for (const opt of optionValues(options?.options) as Obj[]) {
    if (opt && typeof opt.label === "string" && opt.label.toLowerCase().includes("sponsorship")) {
      return opt.value === undefined || opt.value === null ? "" : String(opt.value).trim();
    }
  }
  return "";
}

/**
 * Self-sponsored only, as the PHP helper: no item may be employer / company sponsored, and at least one item must be
 * self-sponsored. An order with no Sponsorship option (for example a non-WSQ purchase) is not self-sponsored.
 */
export function selfSponsored(sponsorships: string[]): boolean {
  let sawSelf = false;
  for (const v of sponsorships) {
    if (v === "") continue;
    const s = v.toLowerCase();
    if (s.includes("employer") || s.includes("company")) return false;
    if (s.includes("self")) sawSelf = true;
  }
  return sawSelf;
}

export async function proformaByOrderNo(orderNo: string): Promise<ProformaOrder[]> {
  const term = orderNo.trim();
  if (term === "") return [];
  const orders = await q<{ entity_id: number; increment_id: string; created_at: string; customer_firstname: string | null;
    customer_lastname: string | null; order_currency_code: string | null; grand_total: string }>(
    `SELECT entity_id, increment_id, DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at, customer_firstname, customer_lastname,
            order_currency_code, grand_total
       FROM sales_flat_order WHERE increment_id = ? ORDER BY entity_id DESC`, [term]);
  const out: ProformaOrder[] = [];
  for (const o of orders) {
    const items = await q<{ name: string | null; product_options: string | null }>(
      `SELECT i.name, i.product_options FROM sales_flat_order_item i WHERE i.order_id = ? AND i.parent_item_id IS NULL ORDER BY i.item_id`, [o.entity_id]);
    out.push({
      orderId: Number(o.entity_id),
      increment: o.increment_id,
      created: storeDate(o.created_at),
      customer: `${o.customer_firstname ?? ""} ${o.customer_lastname ?? ""}`.trim(),
      // Plain text, two decimals, as the PHP page prints it.
      grand: `${o.order_currency_code ?? ""} ${Number(o.grand_total).toFixed(2)}`.trim(),
      courses: items.map((i) => i.name ?? "").filter((n) => n !== ""),
      selfSponsored: selfSponsored(items.map((i) => sponsorshipOf(i.product_options ? phpUnserialize(i.product_options) as Obj | null : null))),
    });
  }
  return out;
}
