// PostgreSQL port of the Registrations read paths (src/registrations.ts: statusLabels, listRegistrations,
// registrationDetail). The status change stays on MySQL until it is ported with its transaction.
// SQL differences: LIKE -> ILIKE, `IN (?)` with an array -> `= ANY(?)`. Parsing and formatting helpers are
// shared with the MySQL module.

import { pq } from "../pgdb.js";
import {
  CHANGEABLE, FALLBACK_LABELS, PAGE_SIZE, day, escapeLike, itemLearners, itemOptions, optionValue,
  type RegistrationDetail, type RegistrationList, type RegistrationRow,
} from "../registrations.js";

export async function statusLabels(): Promise<Map<string, string>> {
  const rows = await pq<{ status: string; label: string }>("SELECT status, label FROM sales_order_status");
  const map = new Map<string, string>(Object.entries(FALLBACK_LABELS));
  for (const r of rows) map.set(r.status, r.label);
  return map;
}

export async function listRegistrations(opts: { q?: string; status?: string; page?: number }): Promise<RegistrationList> {
  const term = (opts.q ?? "").trim();
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (term) {
    const like = `%${escapeLike(term)}%`;
    where.push("(o.increment_id ILIKE ? OR o.customer_email ILIKE ? OR TRIM(CONCAT(COALESCE(a.firstname,''),' ',COALESCE(a.lastname,''))) ILIKE ?)");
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

  const [count] = await pq<{ n: number }>(`SELECT COUNT(*) AS n ${FROM} ${whereSql}`, params);
  const total = Number(count?.n ?? 0);
  const pages = total > 0 ? Math.ceil(total / PAGE_SIZE) : 1;
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1) || 1), pages);

  const orders = await pq<any>(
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
    ? await pq<any>(
        `SELECT order_id, name, product_options FROM sales_flat_order_item
          WHERE order_id = ANY(?) AND parent_item_id IS NULL ORDER BY item_id`,
        [orders.map((o) => Number(o.entity_id))],
      )
    : [];
  const firstItem = new Map<number, any>();
  for (const it of items) if (!firstItem.has(Number(it.order_id))) firstItem.set(Number(it.order_id), it);
  const labels = await statusLabels();

  return {
    page, pages, total,
    rows: orders.map((o): RegistrationRow => {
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

export async function registrationDetail(id: number): Promise<RegistrationDetail | null> {
  const [o] = await pq<any>(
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
  const items = await pq<any>(
    `SELECT item_id, name, sku, qty_ordered, price, row_total, product_options
       FROM sales_flat_order_item WHERE order_id = ? AND parent_item_id IS NULL ORDER BY item_id`,
    [id],
  );
  const history = await pq<any>(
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
