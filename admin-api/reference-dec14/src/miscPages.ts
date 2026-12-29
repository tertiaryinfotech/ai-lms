// Remaining storefront pages, ported to the markup their SG templates render:
//   catalogsearch/result.phtml (+ list/toolbar/layer), contacts/form.phtml, checkout/cart/noItems.phtml,
//   customer/form/login.phtml, cms "no-route" page, catalog/seo/sitemap (category + product).
// Contact, the empty cart, and login reuse the markup in snippets/pages.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { q, STORE_ID } from "./db.js";
import { cmsBlock } from "./cms.js";
import { turnstileHtml } from "./turnstile.js";
import { search } from "./catalog.js";
import { cmsContentHtml, layoutHtml } from "./cmsPage.js";
import { attributeFilters, breadcrumbsHtml, filterBlock, listItemHtml, paginate, toolbarHtml, urlWith } from "./categoryPage.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const page = (f: string) => readFileSync(path.join(here, "snippets/pages", f), "utf8");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");

/** Search results page (only reached when no course-code / stored / matched redirect applies). */
export async function searchMainHtml(params: Record<string, string | undefined>) {
  const term = (params.q ?? "").trim();
  const res = await search(term);
  if (res.redirect) return { redirect: res.redirect };
  const base = "/catalogsearch/result/";
  let courses = res.courses;
  const attrs = await attributeFilters(courses.map((c) => c.id));
  for (const a of attrs) {
    const v = params[a.attribute_code];
    const o = v ? a.options.find((x) => String(x.id) === v) : undefined;
    if (o) courses = courses.filter((c) => o.ids.has(c.id));
  }
  const crumbs = breadcrumbsHtml([
    { name: "Home", url: "/", cls: "home" },
    { name: `Search results for: '${term}'`, url: null, cls: "search" },
  ]);
  let body: string;
  let sidebar = "";
  if (!courses.length) {
    body = `<p class="note-msg">\n    Your search returns no results.    </p>`;
  } else {
    const list = paginate(courses, params);
    const toolbar = toolbarHtml(base, params, list);
    body = `<div class="category-products">
    ${toolbar}
    <ul class="products-list hover-effect" id="products-list">
        ${list.items.map(listItemHtml).join("\n        ")}
    </ul>
    <script type="text/javascript">decorateList('products-list', 'none-recursive')</script>
        <div class="toolbar-bottom">
            ${toolbar}
        </div>
</div>`;
    const shown = (await attributeFilters(courses.map((c) => c.id))).filter((a) => !params[a.attribute_code] && a.options.length);
    if (shown.length) {
      sidebar = `<div id="layered-nav-marker"></div>
<div class="block block-layered-nav block-layered-nav--no-filters">
    <div class="block-title">
        <strong><span>Filter Courses By</span></strong>
    </div>
    <div class="block-content toggle-content">
            <p class="block-subtitle block-subtitle--filter">Filter</p>
            <dl id="narrow-by-list">
${shown.map((a) => filterBlock(a.label, a.options.map((o) => ({ url: urlWith(base, params, { [a.attribute_code]: String(o.id), p: null }), label: esc(o.label), count: o.count })))).join("\n")}
            </dl>
            <script type="text/javascript">decorateDataList('narrow-by-list')</script>
    </div>
</div>`;
    }
  }
  const inner = `                        <div class="page-title">
    <h1>Search results for '${esc(term)}'</h1>
</div>
${body}`;
  return { html: await layoutHtml("col2-left-layout", inner, crumbs, sidebar) };
}

const storeCode = async () => (await q<{ code: string }>("SELECT code FROM core_store WHERE store_id = ?", [STORE_ID]))[0]?.code;

export async function contactMainHtml(sent = false) {
  const inner = page("contact.html").replace("{{CONTACTS_BLOCK}}", await cmsBlock("contacts"))
    .replace("{{TURNSTILE}}", turnstileHtml(""))
    // MMD_MagentoCaptcha_IndexController::postAction success message (getMessagesBlock()->getGroupedHtml()).
    .replace("{{CONTACT_RESULT}}", sent ? `<ul class="messages"><li class="success-msg"><ul><li><span>${await storeCode() === "malaysia"
      ? "Thank you for your submission. We will respond within 1 business day. If you do not receive any response from us, please call our office hotline +603 7931 9658 for further assistance."
      : "Thank you for your submission. We will respond in 7 working days. If you do not receive any response from us, please call our office hotline +65 6100 0613 for further assistance."}</span></li></ul></li></ul>` : "");
  return layoutHtml("col1-layout", inner, "");
}

export const cartMainHtml = () => layoutHtml("col1-layout", page("cart.html"), "");

/** cms "no-route" page in its own layout (two_columns_right on SG). */
export async function notFoundMainHtml() {
  const [p] = await q<any>(
    `SELECT p.content_heading, p.content, p.root_template FROM cms_page p JOIN cms_page_store s ON s.page_id = p.page_id
      WHERE p.identifier = 'no-route' AND p.is_active = 1 AND s.store_id IN (0, ?) ORDER BY s.store_id DESC LIMIT 1`,
    [STORE_ID],
  );
  const layout = ({ one_column: "col1-layout", two_columns_left: "col2-left-layout", two_columns_right: "col2-right-layout" } as Record<string, string>)[p?.root_template] ?? "col2-right-layout";
  const inner = `${p?.content_heading ? `<div class="page-title"><h1>${esc(p.content_heading)}</h1></div>` : ""}<div class="std">${p ? await cmsContentHtml(p.content) : ""}</div>`;
  return layoutHtml(layout, inner, "");
}

/** catalog/seo/sitemap.phtml (category tree / product list). */
export async function sitemapMainHtml(type: "category" | "product") {
  const [store] = await q<any>("SELECT g.root_category_id FROM core_store s JOIN core_store_group g ON g.group_id = s.group_id WHERE s.store_id = ?", [STORE_ID]);
  const attr = async (t: number, c: string) => (await q<any>("SELECT attribute_id FROM eav_attribute WHERE entity_type_id = ? AND attribute_code = ?", [t, c]))[0].attribute_id;
  let items: string[] = [];
  let count = 0;
  if (type === "category") {
    const [nameA, keyA, actA] = [await attr(3, "name"), await attr(3, "url_key"), await attr(3, "is_active")];
    const rows = await q<any>(
      `SELECT e.entity_id, e.level, e.path,
              (SELECT value FROM catalog_category_entity_varchar v WHERE v.entity_id = e.entity_id AND v.attribute_id = ? AND v.store_id IN (0, ?) ORDER BY v.store_id DESC LIMIT 1) name,
              (SELECT value FROM catalog_category_entity_varchar v WHERE v.entity_id = e.entity_id AND v.attribute_id = ? AND v.store_id IN (0, ?) ORDER BY v.store_id DESC LIMIT 1) url_key,
              (SELECT value FROM catalog_category_entity_int v WHERE v.entity_id = e.entity_id AND v.attribute_id = ? AND v.store_id IN (0, ?) ORDER BY v.store_id DESC LIMIT 1) active
         FROM catalog_category_entity e WHERE e.path LIKE ? ORDER BY e.path`,
      [nameA, STORE_ID, keyA, STORE_ID, actA, STORE_ID, `1/${store.root_category_id}/%`],
    );
    // A category is listed only when it and all its ancestors are active.
    const active = new Map(rows.map((r) => [r.entity_id, Number(r.active) === 1]));
    const visible = rows.filter((r) => String(r.path).split("/").slice(2).every((id: string) => active.get(Number(id))));
    count = visible.filter((r) => r.level === 2).length;
    items = visible.map((r) => {
      const lvl = r.level - 2;
      return `                    <li class="level-${lvl}" ${lvl ? `style="padding-left:${lvl * 20}px;"` : ""}><a href="/${r.url_key}.html">${esc(String(r.name ?? ""))}</a></li>`;
    });
  } else {
    const [nameA, keyA, stA, visA] = [await attr(4, "name"), await attr(4, "url_key"), await attr(4, "status"), await attr(4, "visibility")];
    const rows = await q<any>(
      `SELECT n.value name, k.value url_key FROM catalog_product_entity e
         JOIN catalog_product_entity_varchar n ON n.entity_id = e.entity_id AND n.attribute_id = ? AND n.store_id = 0
         JOIN catalog_product_entity_varchar k ON k.entity_id = e.entity_id AND k.attribute_id = ? AND k.store_id = 0
         JOIN catalog_product_entity_int s ON s.entity_id = e.entity_id AND s.attribute_id = ? AND s.store_id = 0 AND s.value = 1
         JOIN catalog_product_entity_int v ON v.entity_id = e.entity_id AND v.attribute_id = ? AND v.store_id = 0 AND v.value IN (2, 4)
        ORDER BY n.value`,
      [nameA, keyA, stA, visA],
    );
    count = rows.length;
    items = rows.map((r) => `                    <li><a href="/${r.url_key}.html">${esc(String(r.name))}</a></li>`);
  }
  const other = type === "category"
    ? `<li class="first last" ><a href="/catalog/seo_sitemap/product/" title="Products Sitemap" >Products Sitemap</a></li>`
    : `<li class="first last" ><a href="/catalog/seo_sitemap/category/" title="Categories Sitemap" >Categories Sitemap</a></li>`;
  const pager = `        <div class="pager">
        <p class="amount">
                    <strong>${count} Item(s)</strong>
            </p>
        </div>`;
  const inner = `                        <div class="page-sitemap">
    <div class="page-title">
        <h1>${type === "category" ? "Categories" : "Products"}</h1>
    </div>
    <div id="sitemap_top_links">
        <ul class="links">
                        ${other}
            </ul>
    </div>
${pager}
        <ul class="sitemap">
${items.join("\n")}
        </ul>
    <ul class="links">
                        ${other}
            </ul>
${pager}
</div>`;
  return layoutHtml("col1-layout", inner, "");
}
