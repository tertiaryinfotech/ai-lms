// Setup lists in the admin, read-only: Tax classes (product and customer), Tax rates, Tax rules,
// Email templates, Variables, Sitemap, Currency rates and Store setup. Each matches the stock Magento grid
// the PHP admin renders. Write actions (new, edit, delete, import, generate) are not built.

import { esc, listPage, pageOf, dateTime } from "./adminSales.js";
import { q } from "./db.js";

const pageSize = 20;
type Row = Record<string, any>;

/** System > Tax: classes split by type (PRODUCT or CUSTOMER). */
export async function taxClassesPageHtml(type: "PRODUCT" | "CUSTOMER", params: { page?: string }) {
  const [{ n: total }] = await q<{ n: number }>("SELECT COUNT(*) n FROM tax_class WHERE class_type = ?", [type]);
  const { page, pages } = pageOf(params.page, Number(total));
  const rows = await q<Row>("SELECT class_id, class_name FROM tax_class WHERE class_type = ? ORDER BY class_id LIMIT ? OFFSET ?",
    [type, pageSize, (page - 1) * pageSize]);
  const body = rows.map((r) => `<tr class="rm-row"><td>${esc(r.class_name)}</td><td><span class="rm-badge">Edit</span></td></tr>`).join("\n");
  const base = type === "PRODUCT" ? "/adminlogin/tax_class_product/" : "/adminlogin/tax_class_customer/";
  return listPage(type === "PRODUCT" ? "Product Tax Classes" : "Customer Tax Classes", base, new URLSearchParams(),
    ["Class Name", "Actions"], body, Number(total), page, pages);
}

/** System > Tax > Tax Zones and Rates (tax_calculation_rate). */
export async function taxRatesPageHtml(params: { page?: string }) {
  const [{ n: total }] = await q<{ n: number }>("SELECT COUNT(*) n FROM tax_calculation_rate");
  const { page, pages } = pageOf(params.page, Number(total));
  const rows = await q<Row>("SELECT code, tax_country_id, tax_region_id, tax_postcode, rate FROM tax_calculation_rate ORDER BY tax_calculation_rate_id LIMIT ? OFFSET ?",
    [pageSize, (page - 1) * pageSize]);
  const body = rows.map((r) => `<tr class="rm-row"><td>${esc(r.code)}</td><td>${esc(r.tax_country_id)}</td>
    <td>${Number(r.tax_region_id) ? esc(r.tax_region_id) : "*"}</td><td>${esc(r.tax_postcode)}</td><td>${esc(Number(r.rate).toFixed(4))}</td>
    <td><span class="rm-badge">Edit</span></td></tr>`).join("\n");
  return listPage("Tax Zones and Rates", "/adminlogin/tax_rate/", new URLSearchParams(),
    ["Tax Identifier", "Country", "State/Region", "Zip/Post Code", "Rate", "Actions"], body, Number(total), page, pages);
}

/** System > Tax > Tax Rules (tax_calculation_rule grouped with its classes and rates). */
export async function taxRulesPageHtml(params: { page?: string }) {
  const [{ n: total }] = await q<{ n: number }>("SELECT COUNT(*) n FROM tax_calculation_rule");
  const { page, pages } = pageOf(params.page, Number(total));
  const rows = await q<Row>(`SELECT r.code, r.calculate_subtotal, r.priority, r.position,
      (SELECT GROUP_CONCAT(DISTINCT cc.class_name ORDER BY cc.class_name SEPARATOR ', ') FROM tax_calculation t
         JOIN tax_class cc ON cc.class_id = t.customer_tax_class_id WHERE t.tax_calculation_rule_id = r.tax_calculation_rule_id) customer_classes,
      (SELECT GROUP_CONCAT(DISTINCT pc.class_name ORDER BY pc.class_name SEPARATOR ', ') FROM tax_calculation t
         JOIN tax_class pc ON pc.class_id = t.product_tax_class_id WHERE t.tax_calculation_rule_id = r.tax_calculation_rule_id) product_classes,
      (SELECT GROUP_CONCAT(DISTINCT rt.code ORDER BY rt.code SEPARATOR ', ') FROM tax_calculation t
         JOIN tax_calculation_rate rt ON rt.tax_calculation_rate_id = t.tax_calculation_rate_id WHERE t.tax_calculation_rule_id = r.tax_calculation_rule_id) rates
    FROM tax_calculation_rule r ORDER BY r.priority, r.tax_calculation_rule_id LIMIT ? OFFSET ?`, [pageSize, (page - 1) * pageSize]);
  const body = rows.map((r) => `<tr class="rm-row"><td>${esc(r.code)}</td><td>${esc(r.customer_classes)}</td><td>${esc(r.product_classes)}</td>
    <td>${esc(r.rates)}</td><td>${Number(r.priority)}</td><td>${Number(r.calculate_subtotal) ? "Yes" : "No"}</td><td>${Number(r.position)}</td><td><span class="rm-badge">Edit</span></td></tr>`).join("\n");
  return listPage("Tax Rules", "/adminlogin/tax_rule/", new URLSearchParams(),
    ["Name", "Customer Tax Class", "Product Tax Class", "Tax Rate", "Priority", "Subtotal only", "Sort Order", "Actions"], body, Number(total), page, pages);
}

/** System > Transactional Emails (core_email_template). */
export async function emailTemplatesPageHtml(params: { page?: string }) {
  const [{ n: total }] = await q<{ n: number }>("SELECT COUNT(*) n FROM core_email_template");
  const { page, pages } = pageOf(params.page, Number(total));
  const rows = await q<Row>(`SELECT template_id, template_code, DATE_FORMAT(added_at, '%Y-%m-%d %H:%i:%s') added_at,
      DATE_FORMAT(modified_at, '%Y-%m-%d %H:%i:%s') modified_at, template_subject, template_type
    FROM core_email_template ORDER BY template_id LIMIT ? OFFSET ?`, [pageSize, (page - 1) * pageSize]);
  const body = rows.map((r) => `<tr class="rm-row"><td>${Number(r.template_id)}</td><td>${esc(r.template_code)}</td>
    <td>${esc(dateTime(r.added_at))}</td><td>${esc(dateTime(r.modified_at))}</td><td>${esc(r.template_subject)}</td>
    <td>${Number(r.template_type) === 2 ? "HTML" : "Text"}</td><td><span class="rm-badge">Edit</span></td></tr>`).join("\n");
  return listPage("Transactional Emails", "/adminlogin/system_email_template/", new URLSearchParams(),
    ["ID", "Template Name", "Date Added", "Date Updated", "Subject", "Template Type", "Actions"], body, Number(total), page, pages);
}

/** System > Custom Variables (core_variable). */
export async function variablesPageHtml(params: { page?: string }) {
  const [{ n: total }] = await q<{ n: number }>("SELECT COUNT(*) n FROM core_variable");
  const { page, pages } = pageOf(params.page, Number(total));
  const rows = await q<Row>("SELECT variable_id, code, name FROM core_variable ORDER BY variable_id LIMIT ? OFFSET ?", [pageSize, (page - 1) * pageSize]);
  const body = rows.map((r) => `<tr class="rm-row"><td>${Number(r.variable_id)}</td><td>${esc(r.code)}</td><td>${esc(r.name)}</td>
    <td><span class="rm-badge">Edit</span></td></tr>`).join("\n");
  return listPage("Custom Variables", "/adminlogin/system_variable/", new URLSearchParams(),
    ["Variable ID", "Variable Code", "Name", "Actions"], body, Number(total), page, pages);
}

/** Marketing > Google Sitemap (sitemap). The link uses the store's unsecure base URL. */
export async function sitemapPageHtml(params: { page?: string }) {
  const [{ n: total }] = await q<{ n: number }>("SELECT COUNT(*) n FROM sitemap");
  const { page, pages } = pageOf(params.page, Number(total));
  const [base] = await q<Row>("SELECT value FROM core_config_data WHERE path = 'web/unsecure/base_url' ORDER BY scope_id LIMIT 1");
  const root = String(base?.value ?? "").replace(/\/$/, "");
  const rows = await q<Row>(`SELECT sitemap_id, sitemap_filename, sitemap_path, DATE_FORMAT(sitemap_time, '%Y-%m-%d %H:%i:%s') sitemap_time
    FROM sitemap ORDER BY sitemap_id LIMIT ? OFFSET ?`, [pageSize, (page - 1) * pageSize]);
  const body = rows.map((r) => `<tr class="rm-row"><td>${Number(r.sitemap_id)}</td><td>${esc(r.sitemap_filename)}</td><td>${esc(r.sitemap_path)}</td>
    <td>${esc(`${root}${r.sitemap_path}${r.sitemap_filename}`)}</td><td>${esc(dateTime(r.sitemap_time))}</td><td><span class="rm-badge">Edit</span></td></tr>`).join("\n");
  return listPage("Google Sitemap", "/adminlogin/sitemap/", new URLSearchParams(),
    ["ID", "Filename", "Path", "Link for Google", "Last Time Generated", "Actions"], body, Number(total), page, pages);
}

/** System > Currency Rates (directory_currency_rate). PHP lists every pair on one page. */
export async function currencyRatesPageHtml() {
  const rows = await q<Row>("SELECT currency_from, currency_to, rate FROM directory_currency_rate ORDER BY currency_from, currency_to");
  const body = rows.map((r) => `<tr class="rm-row"><td>${esc(r.currency_from)}</td><td>${esc(r.currency_to)}</td>
    <td>${esc(Number(r.rate).toFixed(4))}</td></tr>`).join("\n");
  return listPage("Currency Rates", "/adminlogin/system_currency/", new URLSearchParams(), ["From", "To", "Rate"], body, rows.length, 1, 1);
}

/** System > Manage Stores: each website, store group and store view. */
export async function storeSetupPageHtml() {
  const rows = await q<Row>(`SELECT w.name website, g.name store_group, s.name store_view
    FROM core_store s JOIN core_store_group g ON g.group_id = s.group_id JOIN core_website w ON w.website_id = s.website_id
    WHERE s.store_id <> 0 ORDER BY w.sort_order, g.name, s.sort_order`);
  const body = rows.map((r) => `<tr class="rm-row"><td>${esc(r.website)}</td><td>${esc(r.store_group)}</td><td>${esc(r.store_view)}</td></tr>`).join("\n");
  return listPage("Manage Stores", "/adminlogin/system_store/", new URLSearchParams(), ["Website Name", "Store Name", "Store View Name"],
    body, rows.length, 1, 1);
}
