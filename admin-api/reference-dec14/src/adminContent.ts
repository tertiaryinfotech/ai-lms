// Content and catalog-setup lists in the admin, read-only: CMS pages, CMS blocks, product attribute sets and
// cart price rules. Each matches the stock Magento grid the PHP admin renders (cms_page, cms_block,
// catalog_product_set, promo_quote). Write actions (new, edit, delete, duplicate, mass actions) are not built.

import { esc, listPage, pageOf, dateTime } from "./adminSales.js";
import { q } from "./db.js";

const pageSize = 20;
type Row = Record<string, any>;

const enabled = (v: unknown) => (Number(v) === 1 ? "Enabled" : "Disabled");

/** Content > Pages (cms_page). */
export async function cmsPagesPageHtml(params: { q?: string; page?: string }) {
  const search = (params.q ?? "").trim();
  const where = search ? "WHERE (title LIKE ? OR identifier LIKE ?)" : "";
  const args = search ? [`%${search}%`, `%${search}%`] : [];
  const [{ n: total }] = await q<{ n: number }>(`SELECT COUNT(*) n FROM cms_page ${where}`, args);
  const { page, pages } = pageOf(params.page, Number(total));
  const rows = await q<Row>(`SELECT title, identifier, root_template, is_active,
      DATE_FORMAT(creation_time, '%Y-%m-%d %H:%i:%s') creation_time, DATE_FORMAT(update_time, '%Y-%m-%d %H:%i:%s') update_time
    FROM cms_page ${where} ORDER BY page_id DESC LIMIT ? OFFSET ?`, [...args, pageSize, (page - 1) * pageSize]);
  const body = rows.map((r) => `<tr class="rm-row"><td>${esc(r.title)}</td><td>${esc(r.identifier)}</td><td>${esc(r.root_template)}</td>
    <td>${enabled(r.is_active)}</td><td>${esc(dateTime(r.creation_time))}</td><td>${esc(dateTime(r.update_time))}</td><td><span class="rm-badge">Edit</span></td></tr>`).join("\n");
  return listPage("Pages", "/adminlogin/cms_page/", new URLSearchParams(search ? { q: search } : {}),
    ["Title", "URL Key", "Layout", "Status", "Date Created", "Last Modified", "Actions"], body, Number(total), page, pages, search);
}

/** Content > Static Blocks (cms_block). */
export async function cmsBlocksPageHtml(params: { q?: string; page?: string }) {
  const search = (params.q ?? "").trim();
  const where = search ? "WHERE (title LIKE ? OR identifier LIKE ?)" : "";
  const args = search ? [`%${search}%`, `%${search}%`] : [];
  const [{ n: total }] = await q<{ n: number }>(`SELECT COUNT(*) n FROM cms_block ${where}`, args);
  const { page, pages } = pageOf(params.page, Number(total));
  const rows = await q<Row>(`SELECT block_id, title, identifier, is_active,
      DATE_FORMAT(creation_time, '%Y-%m-%d %H:%i:%s') creation_time, DATE_FORMAT(update_time, '%Y-%m-%d %H:%i:%s') update_time
    FROM cms_block ${where} ORDER BY block_id DESC LIMIT ? OFFSET ?`, [...args, pageSize, (page - 1) * pageSize]);
  const body = rows.map((r) => `<tr class="rm-row"><td>${esc(r.title)}</td><td>${esc(r.identifier)}</td><td>${enabled(r.is_active)}</td>
    <td>${esc(dateTime(r.creation_time))}</td><td>${esc(dateTime(r.update_time))}</td><td><span class="rm-badge">Edit</span></td></tr>`).join("\n");
  return listPage("Static Blocks", "/adminlogin/cms_block/", new URLSearchParams(search ? { q: search } : {}),
    ["Title", "Identifier", "Status", "Date Created", "Last Modified", "Actions"], body, Number(total), page, pages, search);
}

/** Catalog > Attribute Sets (eav_attribute_set for courses, entity type 4). */
export async function attributeSetsPageHtml(params: { page?: string }) {
  const [{ n: total }] = await q<{ n: number }>("SELECT COUNT(*) n FROM eav_attribute_set WHERE entity_type_id = 4");
  const { page, pages } = pageOf(params.page, Number(total));
  const rows = await q<Row>("SELECT attribute_set_id, attribute_set_name FROM eav_attribute_set WHERE entity_type_id = 4 ORDER BY attribute_set_name LIMIT ? OFFSET ?",
    [pageSize, (page - 1) * pageSize]);
  const body = rows.map((r) => `<tr class="rm-row"><td>${esc(r.attribute_set_name)}</td><td><span class="rm-badge">Edit</span></td></tr>`).join("\n");
  return listPage("Attribute Sets", "/adminlogin/catalog_product_set/", new URLSearchParams(),
    ["Set Name", "Actions"], body, Number(total), page, pages);
}

/** Marketing > Cart Price Rules (salesrule). The coupon column is the specific coupon when the rule has one. */
export async function cartRulesPageHtml(params: { q?: string; page?: string }) {
  const search = (params.q ?? "").trim();
  const where = search ? "WHERE r.name LIKE ?" : "";
  const args = search ? [`%${search}%`] : [];
  const [{ n: total }] = await q<{ n: number }>(`SELECT COUNT(*) n FROM salesrule r ${where}`, args);
  const { page, pages } = pageOf(params.page, Number(total));
  const rows = await q<Row>(`SELECT r.rule_id, r.name, r.from_date, r.to_date, r.is_active, r.coupon_type, r.times_used, r.sort_order,
      (SELECT c.code FROM salesrule_coupon c WHERE c.rule_id = r.rule_id AND c.is_primary = 1 LIMIT 1) coupon_code
    FROM salesrule r ${where} ORDER BY r.rule_id DESC LIMIT ? OFFSET ?`, [...args, pageSize, (page - 1) * pageSize]);
  const body = rows.map((r) => `<tr class="rm-row"><td>${Number(r.rule_id)}</td><td>${esc(r.name)}</td><td>${esc(r.coupon_code)}</td>
    <td>${esc(r.from_date)}</td><td>${esc(r.to_date)}</td><td>${Number(r.is_active) === 1 ? "Active" : "Inactive"}</td><td>${Number(r.times_used)}</td><td>${Number(r.sort_order)}</td>
    <td><span class="rm-badge">Edit</span></td></tr>`).join("\n");
  return listPage("Cart Price Rules", "/adminlogin/promo_quote/", new URLSearchParams(search ? { q: search } : {}),
    ["ID", "Rule Name", "Coupon Code", "Date Start", "Date Expire", "Status", "Times used", "Priority", "Actions"], body, Number(total), page, pages, search);
}

/** Catalog > Attributes (product attributes with a front-end input and a visible flag, as the PHP grid lists them). */
export async function attributesPageHtml(params: { q?: string; page?: string }) {
  const search = (params.q ?? "").trim();
  const where = `WHERE a.entity_type_id = 4 AND a.frontend_input IS NOT NULL AND a.frontend_input <> '' AND c.is_visible = 1${search ? " AND (a.frontend_label LIKE ? OR a.attribute_code LIKE ?)" : ""}`;
  const args = search ? [`%${search}%`, `%${search}%`] : [];
  const from = "FROM eav_attribute a JOIN catalog_eav_attribute c ON c.attribute_id = a.attribute_id";
  const [{ n: total }] = await q<{ n: number }>(`SELECT COUNT(*) n ${from} ${where}`, args);
  const { page, pages } = pageOf(params.page, Number(total));
  const rows = await q<Row>(`SELECT a.attribute_id, a.frontend_label, a.attribute_code, a.is_user_defined, a.is_required,
      c.is_visible, c.is_global, c.is_searchable, c.is_filterable, c.is_comparable ${from} ${where}
    ORDER BY a.frontend_label, a.attribute_id LIMIT ? OFFSET ?`, [...args, pageSize, (page - 1) * pageSize]);
  const yn = (v: unknown) => (Number(v) === 1 ? "Yes" : "No");
  const scope: Record<number, string> = { 0: "Store View", 1: "Global", 2: "Website" };
  const body = rows.map((r) => `<tr class="rm-row"><td>${esc(r.frontend_label)}</td><td>${esc(r.attribute_code)}</td>
    <td>${yn(r.is_required)}</td><td>${Number(r.is_user_defined) === 0 ? "Yes" : "No"}</td><td>${yn(r.is_visible)}</td>
    <td>${esc(scope[Number(r.is_global)] ?? "")}</td><td>${yn(r.is_searchable)}</td><td>${yn(r.is_filterable)}</td><td>${yn(r.is_comparable)}</td>
    <td><span class="rm-badge">Edit</span></td></tr>`).join("\n");
  return listPage("Product Attributes", "/adminlogin/catalog_product_attribute/", new URLSearchParams(search ? { q: search } : {}),
    ["Attribute Label", "Attribute Code", "Required", "System", "Visible", "Scope", "Searchable", "Use in Layered Navigation", "Comparable", "Actions"],
    body, Number(total), page, pages, search);
}
