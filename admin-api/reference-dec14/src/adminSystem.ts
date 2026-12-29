// System and logs lists in the admin, read-only: Index Management, Reindex Logs, OAuth Consumers, URL Rewrites
// and the Email Log. Each matches the stock or MMD grid the PHP admin renders (index_process, mmd_reindex_log,
// oauth_consumer, core_url_rewrite, smtppro_email_log). Write actions are not built.

import { esc, listPage, pageOf, dateTime } from "./adminSales.js";
import { q } from "./db.js";

const pageSize = 20;
type Row = Record<string, any>;

/** Index label and description as the PHP Index Management grid shows them (fallback: the indexer code). */
const indexInfo: Record<string, [string, string]> = {
  catalog_product_attribute: ["Product Attributes", "Index product attributes for layered navigation building"],
  catalog_product_price: ["Product Prices", "Index product prices"],
  catalog_url: ["Catalog URL Rewrites", "Index product and categories URL rewrites"],
  catalog_product_flat: ["Product Flat Data", "Reorganize EAV product structure to flat structure"],
  catalog_category_flat: ["Category Flat Data", "Reorganize EAV category structure to flat structure"],
  catalog_category_product: ["Category Products", "Indexed category/products association"],
  catalogsearch_fulltext: ["Catalog Search Index", "Rebuild Catalog product fulltext search index"],
  cataloginventory_stock: ["Stock Status", "Index Product Stock Status"],
  tag_summary: ["Funding Tag Aggregation Data", "Rebuild Funding Tag aggregation data"],
};

/** System > Index Management (index_process). Update Required only for a stale status; PHP shows pending rows as Ready. */
export async function indexProcessPageHtml() {
  const rows = await q<Row>("SELECT indexer_code, mode, status, DATE_FORMAT(ended_at, '%Y-%m-%d %H:%i:%s') ended_at FROM index_process ORDER BY process_id");
  const body = rows.map((r) => {
    const [label, description] = indexInfo[r.indexer_code] ?? [r.indexer_code, ""];
    const stale = r.status === "require_reindex" || r.status === "invalid";
    return `<tr class="rm-row"><td>${esc(label)}</td><td>${esc(description)}</td>
      <td>${r.mode === "real_time" ? "Update on Save" : "Manual Update"}</td><td>${stale ? "Reindex Required" : "Ready"}</td>
      <td>${stale ? "Yes" : "No"}</td><td>${esc(dateTime(r.ended_at))}</td><td><span class="rm-badge">Reindex Data</span></td></tr>`;
  }).join("\n");
  return listPage("Index Management", "/adminlogin/process/list/", new URLSearchParams(),
    ["Index", "Description", "Mode", "Status", "Update Required", "Updated At", "Action"], body, rows.length, 1, 1);
}

/** System > Reindex Logs (mmd_reindex_log). */
export async function reindexLogPageHtml(params: { page?: string }) {
  const [{ n: total }] = await q<{ n: number }>("SELECT COUNT(*) n FROM mmd_reindex_log");
  const { page, pages } = pageOf(params.page, Number(total));
  const rows = await q<Row>(`SELECT log_id, DATE_FORMAT(started_at, '%Y-%m-%d %H:%i:%s') started_at, source, status, ok_count, fail_count,
      duration_seconds, summary FROM mmd_reindex_log ORDER BY log_id DESC LIMIT ? OFFSET ?`, [pageSize, (page - 1) * pageSize]);
  const body = rows.map((r) => {
    let indexes = 0;
    try { indexes = Object.keys(JSON.parse(r.summary ?? "{}")).length; } catch { indexes = 0; }
    return `<tr class="rm-row"><td>${Number(r.log_id)}</td><td>${esc(dateTime(r.started_at))}</td><td>${esc(r.source)}</td>
      <td>${esc(r.status)}</td><td>${Number(r.ok_count)}</td><td>${Number(r.fail_count)}</td><td>${esc(Number(r.duration_seconds).toFixed(1))}</td>
      <td>${indexes}</td></tr>`;
  }).join("\n");
  return listPage("Reindex Logs", "/adminlogin/reindexlog/", new URLSearchParams(),
    ["ID", "Run At", "Trigger", "Status", "OK", "Failed", "Duration (s)", "Indexes"], body, Number(total), page, pages);
}

/** System > OAuth Consumers (oauth_consumer). */
export async function oauthConsumersPageHtml(params: { page?: string }) {
  const [{ n: total }] = await q<{ n: number }>("SELECT COUNT(*) n FROM oauth_consumer");
  const { page, pages } = pageOf(params.page, Number(total));
  const rows = await q<Row>(`SELECT entity_id, name, DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') created_at
    FROM oauth_consumer ORDER BY entity_id LIMIT ? OFFSET ?`, [pageSize, (page - 1) * pageSize]);
  const body = rows.map((r) => `<tr class="rm-row"><td>${Number(r.entity_id)}</td><td>${esc(r.name)}</td>
    <td>${esc(dateTime(r.created_at))}</td><td><span class="rm-badge">Edit</span></td></tr>`).join("\n");
  return listPage("OAuth Consumers", "/adminlogin/oauth_consumer/", new URLSearchParams(),
    ["ID", "Consumer Name", "Created At", "Actions"], body, Number(total), page, pages);
}

/** Marketing > URL Rewrite Management (core_url_rewrite). Type is System for is_system rows, else Custom. */
export async function urlRewritesPageHtml(params: { q?: string; page?: string }) {
  const search = (params.q ?? "").trim();
  const where = search ? "WHERE (request_path LIKE ? OR target_path LIKE ?)" : "";
  const args = search ? [`%${search}%`, `%${search}%`] : [];
  const [{ n: total }] = await q<{ n: number }>(`SELECT COUNT(*) n FROM core_url_rewrite ${where}`, args);
  const { page, pages } = pageOf(params.page, Number(total));
  const rows = await q<Row>(`SELECT url_rewrite_id, is_system, id_path, request_path, target_path, options
    FROM core_url_rewrite ${where} ORDER BY url_rewrite_id DESC LIMIT ? OFFSET ?`, [...args, pageSize, (page - 1) * pageSize]);
  const body = rows.map((r) => `<tr class="rm-row"><td>${Number(r.url_rewrite_id)}</td><td>${Number(r.is_system) ? "System" : "Custom"}</td>
    <td>${esc(r.id_path)}</td><td>${esc(r.request_path)}</td><td>${esc(r.target_path)}</td><td>${esc(r.options)}</td>
    <td><span class="rm-badge">Edit</span></td></tr>`).join("\n");
  return listPage("URL Rewrite Management", "/adminlogin/urlrewrite/index/", new URLSearchParams(search ? { q: search } : {}),
    ["ID", "Type", "ID Path", "Request Path", "Target Path", "Options", "Actions"], body, Number(total), page, pages, search);
}

/** System > Email Log (smtppro_email_log). */
export async function emailLogPageHtml(params: { page?: string }) {
  const [{ n: total }] = await q<{ n: number }>("SELECT COUNT(*) n FROM smtppro_email_log");
  const { page, pages } = pageOf(params.page, Number(total));
  const rows = await q<Row>(`SELECT email_id, DATE_FORMAT(log_at, '%Y-%m-%d %H:%i:%s') log_at, subject, email_to
    FROM smtppro_email_log ORDER BY email_id DESC LIMIT ? OFFSET ?`, [pageSize, (page - 1) * pageSize]);
  const body = rows.map((r) => `<tr class="rm-row"><td>${Number(r.email_id)}</td><td>${esc(dateTime(r.log_at))}</td>
    <td>${esc(r.subject)}</td><td>${esc(r.email_to)}</td></tr>`).join("\n");
  return listPage("Email Log", "/adminlogin/smtp_log/", new URLSearchParams(),
    ["Id", "Sent", "Subject", "To"], body, Number(total), page, pages);
}

/** System > Cache Management: the cache types with their description and tags. A type is enabled when its
 *  core_cache_option row is 1; a type with no row (the MMD Full Page Cache starts disabled) shows as Disabled. */
export async function cacheTypesPageHtml() {
  const types: [string, string, string, string][] = [
    ["config", "Configuration", "System (config.xml, local.xml) and modules configuration files (config.xml, system.xml).", "CONFIG"],
    ["layout", "Layouts", "Layout building instructions.", "LAYOUT_GENERAL_CACHE_TAG"],
    ["block_html", "Blocks HTML output", "Page blocks HTML.", "BLOCK_HTML"],
    ["translate", "Translations", "Translation files.", "TRANSLATE"],
    ["collections", "Collections Data", "Collection data files.", "COLLECTION_DATA"],
    ["config_api", "Web Services Configuration", "Web Services definition files (api.xml).", "CONFIG_API"],
    ["eav", "EAV types and attributes", "Entity types declaration cache.", "EAV"],
    ["config_api2", "Web Services Configuration", "Web Services definition files (api2.xml).", "CONFIG_API2"],
    ["MMD_FPC", "Full Page Cache (MMD)", "Whole public pages for anonymous visitors (site speed Step 5).", "MMD_FPC"],
  ];
  const options = new Map((await q<Row>("SELECT code, value FROM core_cache_option")).map((r) => [String(r.code), Number(r.value)]));
  const body = types.map(([code, label, description, tags]) => {
    const enabled = options.get(code) === 1;
    return `<tr class="rm-row"><td>${esc(label)}</td><td>${esc(description)}</td><td>${esc(tags)}</td><td>${enabled ? "Enabled" : "Disabled"}</td></tr>`;
  }).join("\n");
  return listPage("Cache Management", "/adminlogin/cache/", new URLSearchParams(),
    ["Cache Type", "Description", "Associated Tags", "Status"], body, types.length, 1, 1);
}

/** System > API2 Roles (api2_acl_role). User Type repeats the role name, as the PHP grid shows it. */
export async function api2RolesPageHtml(params: { page?: string }) {
  const [{ n: total }] = await q<{ n: number }>("SELECT COUNT(*) n FROM api2_acl_role");
  const { page, pages } = pageOf(params.page, Number(total));
  const rows = await q<Row>(`SELECT entity_id, role_name, DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') created_at
    FROM api2_acl_role ORDER BY entity_id DESC LIMIT ? OFFSET ?`, [pageSize, (page - 1) * pageSize]);
  const body = rows.map((r) => `<tr class="rm-row"><td>${Number(r.entity_id)}</td><td>${esc(r.role_name)}</td><td>${esc(r.role_name)}</td>
    <td>${esc(dateTime(r.created_at))}</td><td><span class="rm-badge">Edit</span></td></tr>`).join("\n");
  return listPage("REST Roles", "/adminlogin/api2_role/", new URLSearchParams(),
    ["ID", "Role Name", "User Type", "Created At", "Actions"], body, Number(total), page, pages);
}

/** System > Import / Export > Profiles (dataflow_profile). Direction and entity type are shown capitalised. */
export async function convertProfilesPageHtml(params: { page?: string }) {
  const [{ n: total }] = await q<{ n: number }>("SELECT COUNT(*) n FROM dataflow_profile");
  const { page, pages } = pageOf(params.page, Number(total));
  const rows = await q<Row>(`SELECT profile_id, name, direction, entity_type,
      DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') created_at, DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') updated_at
    FROM dataflow_profile ORDER BY profile_id DESC LIMIT ? OFFSET ?`, [pageSize, (page - 1) * pageSize]);
  const cap = (v: string) => (v ? v.charAt(0).toUpperCase() + v.slice(1) : "");
  const body = rows.map((r) => `<tr class="rm-row"><td>${Number(r.profile_id)}</td><td>${esc(r.name)}</td><td>${esc(cap(r.direction))}</td>
    <td>${esc(cap(r.entity_type) + (String(r.entity_type).endsWith("s") ? "" : "s"))}</td><td>${esc(dateTime(r.created_at))}</td>
    <td>${esc(dateTime(r.updated_at))}</td><td><span class="rm-badge">Edit</span></td></tr>`).join("\n");
  return listPage("Profiles", "/adminlogin/system_convert_gui/", new URLSearchParams(),
    ["ID", "Profile Name", "Profile Direction", "Entity Type", "Created At", "Updated At", "Actions"], body, Number(total), page, pages);
}

/** Empty-state lists (their tables are empty in this copy; not yet wired to live rows). */
export function emptyListPageHtml(title: string, base: string, heads: string[]) {
  return listPage(title, base, new URLSearchParams(), heads, "", 0, 1, 1);
}
