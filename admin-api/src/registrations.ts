// Registrations: the order list and order status (PHP Magento sales_order grid, Enhancedsalesgrid Order/Grid.php,
// and the sales order view). An order is a learner's registration (CLAUDE.md axiom 4); nothing here adds a table.
// Rules kept from PHP:
//  - the list shows Reg #, Reg Date, Learner, Email, Course, Course Date (from the item's 'Course Date' option),
//    Branch, Total, Payment method and Status; search by Reg #, email or learner name; filter by status; newest first
//  - an item's Course Date / Course Time are the option values Magento stored (PHP-serialized product_options)
//  - the learner rows of a multi-learner order are the item option 'mmd_learners' ({name, email})
//  - a status change writes a status history line and moves the state with it (pending -> new, processing -> processing)
// Not in this step: cancel, refund, complete, hold and the 'enrolled' status. Their PHP side effects (LMS cancel push,
// refunds, emails) are not ported yet, so Node only moves an order between Pending and Processing.
// Order items are never updated here (CLAUDE.md: order item created_at = created_at on raw updates).

import type { PoolConnection } from "mysql2/promise";
import { pool, q } from "./db.js";
import { UserError } from "./users.js";

export const PAGE_SIZE = 50;
export const CHANGEABLE: Record<string, { label: string; state: string }> = {
  pending: { label: "Pending", state: "new" },
  processing: { label: "Processing", state: "processing" },
};
export const FALLBACK_LABELS: Record<string, string> = {
  pending: "Pending", processing: "Processing", complete: "Complete", closed: "Closed",
  canceled: "Canceled", holded: "On Hold", enrolled: "Enrolled",
};

// ---------------------------------------------------------------------------
// PHP serialize, the subset Magento writes for product_options (strings, ints, floats, bools, null, arrays).
// ---------------------------------------------------------------------------

function parseAt(buf: Buffer, pos: number): [unknown, number] {
  const type = String.fromCharCode(buf[pos]);
  if (type === "N") return [null, pos + 2];
  if (buf[pos + 1] !== 0x3a) throw new Error("bad serialized value");
  if (type === "b" || type === "i" || type === "d") {
    const end = buf.indexOf(0x3b, pos + 2);
    const raw = buf.toString("utf8", pos + 2, end);
    return [type === "b" ? raw === "1" : Number(raw), end + 1];
  }
  if (type === "s") {
    const colon = buf.indexOf(0x3a, pos + 2);
    const len = Number(buf.toString("utf8", pos + 2, colon));
    const start = colon + 2; // skip :"
    return [buf.toString("utf8", start, start + len), start + len + 2]; // skip ";
  }
  if (type === "a") {
    const colon = buf.indexOf(0x3a, pos + 2);
    const count = Number(buf.toString("utf8", pos + 2, colon));
    let p = colon + 2; // first element, after :{
    const out: Record<string, unknown> = {};
    for (let i = 0; i < count; i++) {
      const [key, afterKey] = parseAt(buf, p);
      const [value, afterValue] = parseAt(buf, afterKey);
      out[String(key)] = value;
      p = afterValue;
    }
    return [out, p + 1]; // skip }
  }
  throw new Error(`unsupported serialized type ${type}`);
}

/** Unserialize Magento's product_options. Anything it cannot read is an empty object. */
export function unserializeOptions(text: unknown): Record<string, any> {
  if (typeof text !== "string" || text === "") return {};
  try {
    const [value] = parseAt(Buffer.from(text, "utf8"), 0);
    return value && typeof value === "object" ? (value as Record<string, any>) : {};
  } catch {
    return {};
  }
}

type Option = { label: string; value: string };
type LearnerRow = { name: string; email: string };

/** The custom options of an item as label / value pairs, in stored order. */
export function itemOptions(productOptions: unknown): Option[] {
  const opts = unserializeOptions(productOptions).options;
  if (!opts || typeof opts !== "object") return [];
  return Object.values(opts as Record<string, any>)
    .filter((o) => o && typeof o === "object")
    .map((o: any) => ({ label: String(o.label ?? ""), value: String(o.value ?? o.print_value ?? "") }));
}

export function itemLearners(productOptions: unknown): LearnerRow[] {
  const rows = unserializeOptions(productOptions).mmd_learners;
  if (!rows || typeof rows !== "object") return [];
  return Object.values(rows as Record<string, any>)
    .filter((r) => r && typeof r === "object" && String(r.email ?? "").trim() !== "")
    .map((r: any) => ({ name: String(r.name ?? "").trim(), email: String(r.email).trim().toLowerCase() }));
}

export const optionValue = (options: Option[], label: string) =>
  options.find((o) => o.label.trim().toLowerCase() === label.toLowerCase())?.value ?? "";

export const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

// A timestamp shown in Singapore time (UTC+8, no daylight saving).
export const day = (value: Date | string | null) => (value ? new Date(new Date(value).getTime() + 8 * 3600 * 1000).toISOString().slice(0, 19).replace("T", " ") : "");

// ---------------------------------------------------------------------------
// Status labels: the store's own status table when it has one, else the default labels.
// ---------------------------------------------------------------------------

export async function statusLabels(): Promise<Map<string, string>> {
  const rows = await q<{ status: string; label: string }>("SELECT status, label FROM sales_order_status");
  const map = new Map<string, string>(Object.entries(FALLBACK_LABELS));
  for (const r of rows) map.set(r.status, r.label);
  return map;
}

// ---------------------------------------------------------------------------
// List
// ---------------------------------------------------------------------------

export type RegistrationRow = {
  id: number; regNo: string; regDate: string; learner: string; email: string; course: string;
  courseDate: string; courseTime: string; store: string; total: number; paymentMethod: string;
  status: string; statusLabel: string;
};
export type RegistrationList = { page: number; pages: number; total: number; rows: RegistrationRow[] };

export async function listRegistrations(opts: { q?: string; status?: string; page?: number }): Promise<RegistrationList> {
  const term = (opts.q ?? "").trim();
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (term) {
    const like = `%${escapeLike(term)}%`;
    where.push("(o.increment_id LIKE ? OR o.customer_email LIKE ? OR TRIM(CONCAT(COALESCE(a.firstname,''),' ',COALESCE(a.lastname,''))) LIKE ?)");
    params.push(like, like, like);
  }
  if (opts.status && opts.status.trim() !== "") {
    where.push("o.status = ?");
    params.push(opts.status.trim());
  }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const FROM = `FROM sales_flat_order o
    LEFT JOIN sales_flat_order_address a ON a.entity_id = o.billing_address_id
    LEFT JOIN core_store s ON s.store_id = o.store_id`;

  const [count] = await q<{ n: number }>(`SELECT COUNT(*) AS n ${FROM} ${whereSql}`, params);
  const total = Number(count?.n ?? 0);
  const pages = total > 0 ? Math.ceil(total / PAGE_SIZE) : 1;
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1) || 1), pages);

  const orders = await q<any>(
    `SELECT o.entity_id, o.increment_id, o.created_at, o.status, o.customer_email, o.grand_total,
            s.name AS store_name,
            TRIM(CONCAT(COALESCE(a.firstname,''),' ',COALESCE(a.lastname,''))) AS learner,
            (SELECT p.method FROM sales_flat_order_payment p WHERE p.parent_id = o.entity_id LIMIT 1) AS payment_method
       ${FROM} ${whereSql}
      ORDER BY o.created_at DESC, o.entity_id DESC
      LIMIT ? OFFSET ?`,
    [...params, PAGE_SIZE, (page - 1) * PAGE_SIZE],
  );

  const items = orders.length
    ? await q<any>(
        `SELECT order_id, name, product_options FROM sales_flat_order_item
          WHERE order_id IN (?) AND parent_item_id IS NULL ORDER BY item_id`,
        [orders.map((o) => o.entity_id)],
      )
    : [];
  const firstItem = new Map<number, any>();
  for (const it of items) if (!firstItem.has(Number(it.order_id))) firstItem.set(Number(it.order_id), it);
  const labels = await statusLabels();

  return {
    page, pages, total,
    rows: orders.map((o) => {
      const item = firstItem.get(Number(o.entity_id));
      const options = item ? itemOptions(item.product_options) : [];
      const count = items.filter((i) => Number(i.order_id) === Number(o.entity_id)).length;
      return {
        id: Number(o.entity_id),
        regNo: o.increment_id,
        regDate: day(o.created_at),
        learner: o.learner,
        email: o.customer_email ?? "",
        course: item ? String(item.name ?? "") + (count > 1 ? ` (+${count - 1} more)` : "") : "",
        courseDate: optionValue(options, "Course Date"),
        courseTime: optionValue(options, "Course Time"),
        store: String(o.store_name ?? "").replace(/\s*Store View\s*$/i, ""),
        total: Number(o.grand_total ?? 0),
        paymentMethod: o.payment_method ?? "",
        status: o.status,
        statusLabel: labels.get(o.status) ?? o.status,
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// Detail
// ---------------------------------------------------------------------------

export type RegistrationDetail = RegistrationRow & {
  createdAt: string;
  billing: { name: string; email: string; telephone: string; company: string };
  items: { id: number; name: string; sku: string; qty: number; price: number; rowTotal: number; options: Option[]; learners: LearnerRow[] }[];
  history: { at: string; status: string; comment: string }[];
  changeable: { code: string; label: string }[];
};

export async function registrationDetail(id: number): Promise<RegistrationDetail | null> {
  const [o] = await q<any>(
    `SELECT o.entity_id, o.increment_id, o.created_at, o.status, o.customer_email, o.grand_total,
            o.billing_address_id, s.name AS store_name,
            TRIM(CONCAT(COALESCE(a.firstname,''),' ',COALESCE(a.lastname,''))) AS learner,
            a.telephone AS billing_phone, a.company AS billing_company,
            (SELECT p.method FROM sales_flat_order_payment p WHERE p.parent_id = o.entity_id LIMIT 1) AS payment_method
       FROM sales_flat_order o
       LEFT JOIN sales_flat_order_address a ON a.entity_id = o.billing_address_id
       LEFT JOIN core_store s ON s.store_id = o.store_id
      WHERE o.entity_id = ?`,
    [id],
  );
  if (!o) return null;
  const items = await q<any>(
    `SELECT item_id, name, sku, qty_ordered, price, row_total, product_options
       FROM sales_flat_order_item WHERE order_id = ? AND parent_item_id IS NULL ORDER BY item_id`,
    [id],
  );
  const history = await q<any>(
    `SELECT created_at, status, comment FROM sales_flat_order_status_history
      WHERE parent_id = ? ORDER BY created_at DESC, entity_id DESC LIMIT 20`,
    [id],
  );
  const labels = await statusLabels();
  const first = items[0] ? itemOptions(items[0].product_options) : [];
  return {
    id: Number(o.entity_id),
    regNo: o.increment_id,
    regDate: day(o.created_at),
    createdAt: day(o.created_at),
    learner: o.learner,
    email: o.customer_email ?? "",
    course: items[0] ? String(items[0].name ?? "") : "",
    courseDate: optionValue(first, "Course Date"),
    courseTime: optionValue(first, "Course Time"),
    store: String(o.store_name ?? "").replace(/\s*Store View\s*$/i, ""),
    total: Number(o.grand_total ?? 0),
    paymentMethod: o.payment_method ?? "",
    status: o.status,
    statusLabel: labels.get(o.status) ?? o.status,
    billing: { name: o.learner, email: o.customer_email ?? "", telephone: o.billing_phone ?? "", company: o.billing_company ?? "" },
    items: items.map((i) => ({
      id: Number(i.item_id),
      name: String(i.name ?? ""),
      sku: String(i.sku ?? ""),
      qty: Number(i.qty_ordered ?? 0),
      price: Number(i.price ?? 0),
      rowTotal: Number(i.row_total ?? 0),
      options: itemOptions(i.product_options),
      learners: itemLearners(i.product_options),
    })),
    history: history.map((h) => ({ at: day(h.created_at), status: h.status ?? "", comment: String(h.comment ?? "") })),
    changeable: Object.entries(CHANGEABLE).map(([code, v]) => ({ code, label: labels.get(code) ?? v.label })),
  };
}

// ---------------------------------------------------------------------------
// Status change
// ---------------------------------------------------------------------------

export async function changeRegistrationStatus(id: number, target: unknown, actorName: string): Promise<void> {
  const code = String(target ?? "");
  const change = CHANGEABLE[code];
  if (!change) throw new UserError(422, "This order status cannot be set here.");
  const conn: PoolConnection = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query<any[]>("SELECT status FROM sales_flat_order WHERE entity_id = ? FOR UPDATE", [id]);
    if (!rows.length) throw new UserError(404, "Registration not found.");
    const current = String(rows[0].status);
    if (!Object.hasOwn(CHANGEABLE, current)) throw new UserError(422, "Only a Pending or Processing registration can be changed here.");
    if (current === code) throw new UserError(400, "The registration already has this status.");
    const labels = await statusLabels();
    const label = labels.get(code) ?? change.label;
    await conn.query("UPDATE sales_flat_order SET status = ?, state = ?, updated_at = NOW() WHERE entity_id = ?", [code, change.state, id]);
    await conn.query(
      `INSERT INTO sales_flat_order_status_history (parent_id, is_customer_notified, is_visible_on_front, comment, status, created_at, entity_name)
       VALUES (?, 0, 0, ?, ?, NOW(), 'order')`,
      [id, `Status changed to ${label} by ${actorName || "staff"}.`, code],
    );
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
