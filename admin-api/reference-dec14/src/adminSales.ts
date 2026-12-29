// Sales and customer lists in the admin, read-only: Invoices, Transactions, Order Statuses, Customer Groups,
// Customers Online and the Customers grid. Matches the stock Magento grids the PHP admin renders
// (sales_invoice, sales_transactions, sales_order_status, customer_group, customer_online, customer).
//
// Scope: the Singapore store (store 1) where the PHP grid shows one. Write actions (new, edit, delete, export,
// mass actions) are not built.

import { escapeHtml } from "./emailTemplate.js";
import { q } from "./db.js";

const pageSize = 20;
const storeZone = "Asia/Singapore";
export const esc = (value: unknown) => (value == null || value === "" ? "" : escapeHtml(String(value)));
type Row = Record<string, any>;

export const dateTime = (utc: string | null) => {
  if (!utc) return "";
  const at = new Date(`${utc.replace(" ", "T")}Z`);
  const day = at.toLocaleDateString("en-US", { timeZone: storeZone, month: "short", day: "numeric", year: "numeric" });
  const time = at.toLocaleTimeString("en-US", { timeZone: storeZone, hour: "numeric", minute: "2-digit", second: "2-digit" });
  return `${day} ${time}`;
};
export const money = (value: unknown) => (value == null || value === "" ? "" : Number(value).toFixed(2));

export const pagerHtml = (base: string, params: URLSearchParams, page: number, pages: number) => {
  if (pages <= 1) return "";
  const link = (p: number) => {
    const u = new URLSearchParams(params);
    if (p > 1) u.set("page", String(p)); else u.delete("page");
    return `${base}?${u}`;
  };
  return [
    `<a href="${link(Math.max(1, page - 1))}" class="rm-pagination-btn${page <= 1 ? " disabled" : ""}">&#8592; Prev</a>`,
    ...Array.from({ length: pages }, (_, i) => i + 1)
      .filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 1)
      .map((n) => `<a href="${link(n)}" class="rm-pagination-btn${n === page ? " active" : ""}">${n}</a>`),
    `<a href="${link(Math.min(pages, page + 1))}" class="rm-pagination-btn${page >= pages ? " disabled" : ""}">Next &#8594;</a>`,
  ].join("");
};

/** Shared list shell: title, optional search, a table, and the summary / pager row. */
export function listPage(title: string, base: string, params: URLSearchParams, heads: string[], body: string, total: number, page: number, pages: number, search?: string) {
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const controls = search === undefined ? "" : `<form class="rm-filters" method="get" action="${base}" style="margin:0">
      <div class="rm-search"><input type="search" name="q" value="${escapeHtml(search)}" autocomplete="off" placeholder="Search..." /></div>
    </form>`;
  return `<div class="rm-wrap">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;gap:12px;flex-wrap:wrap;">
      <h2 class="rm-title" style="margin:0">${escapeHtml(title)}</h2>${controls}
    </div>
    <div style="overflow-x:auto;"><table class="rm-table" id="rm-table"><thead><tr>${heads.map((h) => `<th>${h}</th>`).join("")}</tr></thead>
    <tbody>${body || `<tr><td colspan="${heads.length}" style="text-align:center;color:var(--t5, #64748b);padding:24px;">No records found.</td></tr>`}</tbody></table></div>
    <div class="rm-pagination" style="display:flex;justify-content:space-between;align-items:center;margin-top:16px;gap:12px;flex-wrap:wrap;">
      <span class="rm-pagination-summary">Showing <b>${from}-${to}</b> of <b>${total.toLocaleString("en-US")}</b> records</span>
      <div class="rm-pagination-buttons" style="display:flex;gap:6px;align-items:center;">${pagerHtml(base, params, page, pages)}</div>
    </div>
  </div>`;
}

export function pageOf(requested: string | undefined, total: number) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return { pages, page: Math.min(Math.max(1, Number(requested) || 1), pages) };
}

/** Sales > Invoices (sales_flat_invoice_grid). */
export async function invoicesPageHtml(params: { q?: string; page?: string }) {
  const search = (params.q ?? "").trim();
  const where = search ? "WHERE (increment_id LIKE ? OR order_increment_id LIKE ? OR billing_name LIKE ?)" : "";
  const args = search ? [`%${search}%`, `%${search}%`, `%${search}%`] : [];
  const [{ n: total }] = await q<{ n: number }>(`SELECT COUNT(*) n FROM sales_flat_invoice_grid ${where}`, args);
  const { page, pages } = pageOf(params.page, Number(total));
  const rows = await q<Row>(`SELECT increment_id, DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') created_at, order_increment_id, DATE_FORMAT(order_created_at, '%Y-%m-%d %H:%i:%s') order_created_at, billing_name, state, grand_total
    FROM sales_flat_invoice_grid ${where} ORDER BY created_at DESC, entity_id DESC LIMIT ? OFFSET ?`, [...args, pageSize, (page - 1) * pageSize]);
  const invoiceState: Record<number, string> = { 1: "Pending", 2: "Paid", 3: "Canceled" };
  const body = rows.map((r) => `<tr class="rm-row"><td>${esc(r.increment_id)}</td><td>${esc(dateTime(r.created_at))}</td>
    <td>${esc(r.order_increment_id)}</td><td>${esc(dateTime(r.order_created_at))}</td><td>${esc(r.billing_name)}</td>
    <td>${esc(invoiceState[Number(r.state)] ?? r.state)}</td><td>${esc(money(r.grand_total))}</td><td><span class="rm-badge">View</span></td></tr>`).join("\n");
  return listPage("Invoices", "/adminlogin/sales_invoice/", new URLSearchParams(search ? { q: search } : {}),
    ["Invoice #", "Invoice Date", "Order #", "Order Date", "Bill to Name", "Status", "Amount", "Actions"], body, Number(total), page, pages, search);
}

/** Sales > Transactions (sales_payment_transaction). */
export async function transactionsPageHtml(params: { q?: string; page?: string }) {
  const search = (params.q ?? "").trim();
  const where = search ? "WHERE (t.txn_id LIKE ? OR t.parent_txn_id LIKE ? OR CAST(t.order_id AS CHAR) LIKE ?)" : "";
  const args = search ? [`%${search}%`, `%${search}%`, `%${search}%`] : [];
  const [{ n: total }] = await q<{ n: number }>(`SELECT COUNT(*) n FROM sales_payment_transaction t JOIN sales_flat_order o ON o.entity_id = t.order_id ${where}`, args);
  const { page, pages } = pageOf(params.page, Number(total));
  const rows = await q<Row>(`SELECT t.transaction_id, t.order_id, t.txn_id, t.parent_txn_id, p.method, t.txn_type, t.is_closed, DATE_FORMAT(t.created_at, '%Y-%m-%d %H:%i:%s') created_at
    FROM sales_payment_transaction t JOIN sales_flat_order o ON o.entity_id = t.order_id LEFT JOIN sales_flat_order_payment p ON p.entity_id = t.payment_id
    ${where} ORDER BY t.created_at DESC, t.transaction_id DESC LIMIT ? OFFSET ?`, [...args, pageSize, (page - 1) * pageSize]);
  const body = rows.map((r) => `<tr class="rm-row"><td>${Number(r.transaction_id)}</td><td>${Number(r.order_id)}</td><td>${esc(r.txn_id)}</td>
    <td>${esc(r.parent_txn_id)}</td><td>${esc(r.method)}</td><td>${esc(r.txn_type)}</td><td>${Number(r.is_closed) ? "Yes" : "No"}</td>
    <td>${esc(dateTime(r.created_at))}</td><td><span class="rm-badge">View</span></td></tr>`).join("\n");
  return listPage("Transactions", "/adminlogin/sales_transactions/", new URLSearchParams(search ? { q: search } : {}),
    ["ID #", "Order ID", "Transaction ID", "Parent Transaction ID", "Payment Method Name", "Transaction Type", "Is Closed", "Created At", "Actions"],
    body, Number(total), page, pages, search);
}

/** Sales > Order Statuses (sales_order_status with its state). */
export async function orderStatusesPageHtml() {
  const rows = await q<Row>(`SELECT s.status, s.label, s.status AS code, st.is_default, st.state, sst.label AS state_title
    FROM sales_order_status s LEFT JOIN sales_order_status_state st ON st.status = s.status
    LEFT JOIN sales_order_status_label sst ON sst.status = s.status ORDER BY s.label`);
  const body = rows.map((r) => `<tr class="rm-row"><td>${esc(r.label)}</td><td>${esc(r.code)}</td><td>${Number(r.is_default) ? "Yes" : "No"}</td>
    <td>${esc(r.state)}${r.state_title ? ` [${esc(r.state_title)}]` : ""}</td><td><span class="rm-badge">Edit</span></td></tr>`).join("\n");
  return listPage("Order Statuses", "/adminlogin/sales_order_status/", new URLSearchParams(), ["Status", "Status Code", "Default Status", "State Code [State Title]", "Actions"],
    body, rows.length, 1, 1);
}

/** Customers > Customer Groups (customer_group). */
export async function customerGroupsPageHtml() {
  const rows = await q<Row>("SELECT customer_group_id, customer_group_code, tax_class_id FROM customer_group ORDER BY customer_group_id");
  const body = rows.map((r) => `<tr class="rm-row"><td>${Number(r.customer_group_id)}</td><td>${esc(r.customer_group_code)}</td>
    <td>${Number(r.tax_class_id)}</td><td><span class="rm-badge">Edit</span></td></tr>`).join("\n");
  return listPage("Customer Groups", "/adminlogin/customer_group/", new URLSearchParams(), ["ID", "Group Name", "Tax Class", "Actions"],
    body, rows.length, 1, 1);
}

/** Customers > Customers Online (customer_visitor / log tables). Empty when nobody is signed in. */
export async function customersOnlinePageHtml() {
  return listPage("Customers Online", "/adminlogin/customer_online/", new URLSearchParams(),
    ["ID", "First Name", "Middle Name", "Last Name", "Email", "IP Address", "Session Start Time", "Last Activity", "Type", "Last URL"], "", 0, 1, 1);
}

/** Customers > Customers grid (customer_entity): name, email, group, telephone, ZIP, country, state, since. */
export async function customersPageHtml(params: { q?: string; page?: string }) {
  const search = (params.q ?? "").trim();
  const where = search ? "WHERE (ce.email LIKE ? OR CONCAT_WS(' ', fn.value, ln.value) LIKE ?)" : "";
  const args = search ? [`%${search}%`, `%${search}%`] : [];
  const attrs = `LEFT JOIN customer_entity_varchar fn ON fn.entity_id = ce.entity_id AND fn.attribute_id = (SELECT attribute_id FROM eav_attribute WHERE attribute_code='firstname' AND entity_type_id=1 LIMIT 1)
    LEFT JOIN customer_entity_varchar ln ON ln.entity_id = ce.entity_id AND ln.attribute_id = (SELECT attribute_id FROM eav_attribute WHERE attribute_code='lastname' AND entity_type_id=1 LIMIT 1)`;
  const [{ n: total }] = await q<{ n: number }>(`SELECT COUNT(*) n FROM customer_entity ce ${attrs} ${where}`, args);
  const { page, pages } = pageOf(params.page, Number(total));
  const rows = await q<Row>(`SELECT ce.entity_id, CONCAT_WS(' ', fn.value, ln.value) name, ce.email, ce.group_id, DATE_FORMAT(ce.created_at, '%Y-%m-%d %H:%i:%s') created_at
    FROM customer_entity ce ${attrs} ${where} ORDER BY ce.created_at DESC, ce.entity_id DESC LIMIT ? OFFSET ?`, [...args, pageSize, (page - 1) * pageSize]);
  // Address fields (telephone, postcode, country, region) of each customer's first address.
  const ids = rows.map((r) => Number(r.entity_id));
  const address = new Map<number, Record<string, string>>();
  if (ids.length) {
    const addr = await q<Row>(`SELECT a.parent_id, attr.attribute_code, v.value FROM customer_address_entity a
      JOIN customer_address_entity_varchar v ON v.entity_id = a.entity_id
      JOIN eav_attribute attr ON attr.attribute_id = v.attribute_id AND attr.entity_type_id = 2
        AND attr.attribute_code IN ('telephone','postcode','country_id','region')
      WHERE a.parent_id IN (?) ORDER BY a.entity_id`, [ids]);
    for (const r of addr) {
      const pid = Number(r.parent_id);
      const m = address.get(pid) ?? {};
      if (m[r.attribute_code] === undefined) m[r.attribute_code] = r.value;
      address.set(pid, m);
    }
  }
  const groups = new Map((await q<Row>("SELECT customer_group_id, customer_group_code FROM customer_group")).map((g) => [Number(g.customer_group_id), g.customer_group_code]));
  const body = rows.map((r) => {
    const a = address.get(Number(r.entity_id)) ?? {};
    return `<tr class="rm-row"><td>${Number(r.entity_id)}</td><td>${esc(r.name)}</td><td>${esc(r.email)}</td>
    <td>${esc(groups.get(Number(r.group_id)))}</td><td>${esc(a.telephone)}</td><td>${esc(a.postcode)}</td><td>${esc(a.country_id)}</td><td>${esc(a.region)}</td>
    <td>${esc(dateTime(r.created_at))}</td><td><span class="rm-badge">Edit</span></td></tr>`;
  }).join("\n");
  return listPage("Customers", "/adminlogin/customer/", new URLSearchParams(search ? { q: search } : {}),
    ["ID", "Name", "Email", "Group", "Telephone", "ZIP", "Country", "State/Province", "Customer Since", "Actions"], body, Number(total), page, pages, search);
}
