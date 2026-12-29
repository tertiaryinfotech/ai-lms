// Category page <main>, ported from the SG templates: page/html/breadcrumbs.phtml, catalog/category/view.phtml,
// catalog/product/list.phtml (list mode), catalog/product/list/toolbar.phtml, page/html/pager.phtml,
// catalog/layer/view.phtml + state.phtml + filter.phtml.

import { q, STORE_ID } from "./db.js";
import { category } from "./catalog.js";
import { cmsBlock } from "./cms.js";
import { priceBoxHtml, ratingsShortHtml } from "./home.js";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type Params = Record<string, string | undefined>;
type Cat = NonNullable<Awaited<ReturnType<typeof category>>>;
type Card = Cat["courses"][number];

/** Magento URL with merged query params (null removes; keys sorted, like Mage::getUrl). */
export function urlWith(base: string, params: Params, changes: Record<string, string | null>) {
  const p: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) if (v != null && v !== "") p[k] = v;
  for (const [k, v] of Object.entries(changes)) {
    if (v === null) delete p[k];
    else p[k] = v;
  }
  const qs = Object.keys(p).sort().map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(p[k])}`).join("&amp;");
  return qs ? `${base}?${qs}` : base;
}

/** page/html/breadcrumbs.phtml (with the theme's schema.org markup). */
export function breadcrumbsHtml(crumbs: { name: string; url: string | null; cls: string }[]) {
  const items = crumbs
    .map((c, i) => {
      const last = i === crumbs.length - 1;
      const pos = `<meta itemprop="position" content="${i + 1}" />`;
      if (last) {
        return `                                                <li class="${c.cls}" itemprop="itemListElement" itemscope      itemtype="http://schema.org/ListItem">${pos}
                    <span itemprop="name" class="last-crumb">${esc(c.name)}</span>
                </li>`;
      }
      return `                                                <li class="${c.cls}" itemprop="itemListElement" itemscope      itemtype="http://schema.org/ListItem">					${pos}
                    <a itemprop="item" href="${c.url}" title="${c.cls === "home" ? "Go to Home Page" : ""}" itemprop="url"><span itemprop="name">${esc(c.name)}</span></a>
                                                <span class="sep"></span>
                </li>`;
    })
    .join("\n");
  return `<div class="breadcrumbs">
    <ul itemscope itemtype="http://schema.org/BreadcrumbList">
${items}
            </ul>
</div>`;
}

/** catalog/product/list.phtml, list mode item. */
export function listItemHtml(c: Card) {
  const img = c.image
    ? `<img width="1600" height="900" style="height:auto" id="product-collection-image-${c.id}"
                        src="${esc(c.image)}"
                        alt="${esc(c.name)}"
                        loading="lazy" decoding="async" />`
    : `<img id="product-collection-image-${c.id}"
                        src="/skin/frontend/ultimo/default/images/catalog/product/placeholder/small_image.jpg"
                        alt="${esc(c.name)}"
                        loading="lazy" decoding="async" />`;
  const ribbon = c.popular
    ? `\n                        <span class="course-popular-ribbon course-popular-ribbon--card"><span class="course-popular-ribbon__flames" aria-hidden="true">&#x1F525;&#x1F525;&#x1F525;</span>Most Popular</span>`
    : "";
  const LABEL: Record<string, string> = { "SkillsFuture Credit": "SFC" };
  const CSS: Record<string, string> = { WSQ: "wsq", CASL: "casl", "SkillsFuture Credit": "sfc", PSEA: "psea", UTAP: "utap", IBF: "ibf", HRDF: "hrdf", SFEC: "sfec", "Absentee Payroll": "ap", MCES: "mces", "Free AI Subscription": "aitools" };
  const badges = c.badges.length
    ? `                                                                <ul class="course-badges" aria-label="Funding eligibility">
${c.badges.map((b) => `                                                            <li class="course-badge course-badge--${CSS[b] ?? "default"}" title="${esc(b)}">${esc(LABEL[b] ?? b)}</li>`).join("\n")}
                                                    </ul>\n`
    : "";
  return `<li class="item">
            <div class="product-image-wrapper grid12-4 mobile-grid-half">
                <a href="${c.url}" title="${esc(c.name)}" class="product-image" style="max-width:295px;">
                    ${img}${ribbon}
                </a>
            </div> <!-- end: product-image-wrapper -->
            <div class="product-shop grid12-5 mobile-grid-half">
                <div class="product-shop-inner">
                    <h2 class="product-name"><a href="${c.url}" title="${esc(c.name)}">${esc(c.name)}</a></h2>
${badges}${c.rating ? ratingsShortHtml(c.rating) : ""}                    <div class="desc std">
                        ${c.excerpt}
                    </div>
                </div>
            </div>
            <div class="right-column grid12-3 mobile-grid-half course-price-column">
${priceBoxHtml(c, "")}
                <p class="price-note"><em>before funding and GST</em></p>
<p><button type="button" title="Register Now" class="button btn-cart" onclick="setLocation('${c.url}')"><span><span>Register Now</span></span></button></p>
            </div>
        </li>`;
}

const SORTS: [string, string][] = [["position", "Position"], ["name", "Name"], ["sku", "Course Code"]];
const LIMITS = ["20", "40", "60", "80", "all"];

/** Sort + paginate like the Magento toolbar (position = category index order). */
export function paginate<T extends { name: string; sku: string }>(items: T[], p: Params) {
  const order = SORTS.some(([k]) => k === p.order) ? p.order! : "position";
  const dir = p.dir === "desc" ? "desc" : "asc";
  const limit = LIMITS.includes(p.limit ?? "") ? p.limit! : "20";
  const sorted = [...items];
  if (order === "name") sorted.sort((a, b) => a.name.localeCompare(b.name));
  if (order === "sku") sorted.sort((a, b) => a.sku.localeCompare(b.sku));
  if (dir === "desc") sorted.reverse();
  const per = limit === "all" ? Math.max(sorted.length, 1) : Number(limit);
  const last = Math.max(1, Math.ceil(sorted.length / per));
  const page = Math.min(last, Math.max(1, Number(p.p) || 1));
  return { items: sorted.slice((page - 1) * per, page * per), order, dir, limit, page, last, total: sorted.length, per };
}

/** page/html/pager.phtml (frame of 5, no jumps — design/pagination config). */
function pagerHtml(base: string, params: Params, page: number, last: number) {
  if (last <= 1) return "";
  const frame = 5;
  let start = 1, end = last;
  if (last > frame) {
    const half = Math.ceil(frame / 2);
    if (page >= half && page <= last - half) { start = page - half + 1; end = start + frame - 1; }
    else if (page < half) { start = 1; end = frame; }
    else { start = last - frame + 1; end = last; }
  }
  const url = (n: number) => urlWith(base, params, { p: n === 1 ? null : String(n) });
  let li = "";
  if (page > 1) li += `\n            <li class="previous">\n                <a class="previous ic ic-left" href="${url(page - 1)}" title="Previous"></a>\n            </li>`;
  for (let n = start; n <= end; n++) {
    li += n === page ? `\n                                    <li class="current">${n}</li>` : `\n                                                <li><a href="${url(n)}">${n}</a></li>`;
  }
  if (page < last) li += `\n                    <li class="next">\n                <a class="next ic ic-right" href="${url(page + 1)}" title="Next"></a>\n            </li>`;
  return `<div class="pages">
        <strong>Page:</strong>
        <ol>${li}
                </ol>
    </div>`;
}

/** catalog/product/list/toolbar.phtml */
export function toolbarHtml(base: string, params: Params, l: ReturnType<typeof paginate>) {
  if (!l.total) return "";
  const amount = l.last > 1 ? `Items ${(l.page - 1) * l.per + 1} to ${Math.min(l.total, l.page * l.per)} of ${l.total} total` : `<strong>${l.total} Item(s)</strong>`;
  const orders = SORTS.map(
    ([k, label]) => `							<option value="${urlWith(base, params, { order: k, dir: "asc", p: null })}"${k === l.order ? ' selected="selected"' : ""}>\n					${label}				</option>`,
  ).join("\n");
  const dirLink =
    l.dir === "desc"
      ? `<a class="category-desc ic ic-arrow-up" href="${urlWith(base, params, { order: l.order, dir: "asc", p: null })}" title="Set Ascending Direction"></a>`
      : `<a class="category-asc ic ic-arrow-down" href="${urlWith(base, params, { order: l.order, dir: "desc", p: null })}" title="Set Descending Direction"></a>`;
  const limits = LIMITS.map(
    (k) => `							<option value="${urlWith(base, params, { limit: k, p: null })}"${k === l.limit ? ' selected="selected"' : ""}>\n					${k === "all" ? "All" : k}				</option>`,
  ).join("\n");
  const pager = pagerHtml(base, params, l.page, l.last);
  return `<div class="toolbar">
		<div class="sorter">
		<p class="amount">
							${amount}					</p>
		<div class="sort-by">
			<label>Sort By</label>
			<select onchange="setLocation(this.value)">
${orders}
						</select>
							${dirLink}
					</div>
		<div class="limiter">
			<label>Show</label>
			<select onchange="setLocation(this.value)">
${limits}
						</select><span class="per-page"> per page</span>
		</div>
				<p class="view-mode">
								</p>
	</div> <!-- end: sorter -->
${pager ? `	<div class="pager">\n		${pager}\n	</div>\n` : ""}</div>`;
}

/** Filterable attributes (catalog_eav_attribute.is_filterable), store labels, option labels in sort order. */
type FilterOption = { id: number; label: string; count: number; ids: Set<number> };
type AttrFilter = { attribute_id: number; attribute_code: string; label: string; options: FilterOption[] };

export async function attributeFilters(ids: number[]): Promise<AttrFilter[]> {
  const attrs = await q<any>(
    `SELECT a.attribute_id, a.attribute_code, COALESCE(l.value, a.frontend_label) label, c.position
       FROM catalog_eav_attribute c JOIN eav_attribute a ON a.attribute_id = c.attribute_id
  LEFT JOIN eav_attribute_label l ON l.attribute_id = a.attribute_id AND l.store_id = ?
      WHERE a.entity_type_id = 4 AND c.is_filterable > 0 ORDER BY c.position, a.attribute_id`,
    [STORE_ID],
  );
  if (!ids.length) return attrs.map((a) => ({ ...a, options: [] as { id: number; label: string; count: number; ids: Set<number> }[] }));
  const idx = await q<any>(
    "SELECT entity_id, attribute_id, value FROM catalog_product_index_eav WHERE store_id = ? AND entity_id IN (?)",
    [STORE_ID, ids],
  );
  const opts = await q<any>(
    `SELECT o.option_id, o.attribute_id, o.sort_order, COALESCE(s.value, d.value) label FROM eav_attribute_option o
       JOIN eav_attribute_option_value d ON d.option_id = o.option_id AND d.store_id = 0
  LEFT JOIN eav_attribute_option_value s ON s.option_id = o.option_id AND s.store_id = ?
      WHERE o.attribute_id IN (?) ORDER BY o.sort_order, d.value`,
    [STORE_ID, attrs.length ? attrs.map((a) => a.attribute_id) : [0]],
  );
  return attrs.map((a) => ({
    ...a,
    options: opts
      .filter((o) => o.attribute_id === a.attribute_id)
      .map((o) => {
        const set = new Set<number>(idx.filter((x) => x.attribute_id === a.attribute_id && x.value === o.option_id).map((x) => x.entity_id));
        return { id: o.option_id as number, label: String(o.label), count: set.size, ids: set };
      })
      .filter((o) => o.count > 0),
  }));
}

export async function categoryMainHtml(id: number, params: Params) {
  const c = await category(id);
  if (!c) return null;
  const base = c.url;

  // Layered navigation: category children (cat=) + filterable attributes (?<code>=<option>).
  let courses = c.courses;
  const active: { label: string; value: string; remove: string }[] = [];
  const catFilter = c.filters.categories;
  if (params.cat) {
    const f = catFilter.find((x) => String(x.id) === params.cat);
    if (f) {
      const sub = await category(f.id);
      const keep = new Set((sub?.courses ?? []).map((x) => x.id));
      courses = courses.filter((x) => keep.has(x.id));
      active.push({ label: "Category", value: f.name, remove: urlWith(base, params, { cat: null, p: null }) });
    }
  }
  const attrs = await attributeFilters(courses.map((x) => x.id));
  for (const a of attrs) {
    const v = params[a.attribute_code];
    if (!v) continue;
    const o = a.options.find((x) => String(x.id) === v);
    if (o) {
      courses = courses.filter((x) => o.ids.has(x.id));
      active.push({ label: a.label, value: o.label, remove: urlWith(base, params, { [a.attribute_code]: null, p: null }) });
    }
  }
  // Counts shown for the remaining filters are computed on the filtered set, like Magento's layer.
  const shownAttrs = (await attributeFilters(courses.map((x) => x.id))).filter((a) => !params[a.attribute_code]);
  let catItems: { id: number; name: string; count: number }[] = [];
  if (!params.cat) {
    const ids = new Set(courses.map((x) => x.id));
    for (const k of catFilter) {
      const sub = await category(k.id);
      const n = (sub?.courses ?? []).filter((x) => ids.has(x.id)).length;
      if (n) catItems.push({ id: k.id, name: k.name, count: n });
    }
  }

  const list = paginate(courses, params);
  const toolbar = toolbarHtml(base, params, list);
  const crumbs = [{ name: "Home", url: "/", cls: "home" }, ...c.breadcrumbs.map((b, i) => ({ name: b.name, url: b.url, cls: `category${c.breadcrumbIds[i]}` }))];

  const dl: string[] = [];
  if (catItems.length) dl.push(filterBlock("Category", catItems.map((x) => ({ url: urlWith(base, params, { cat: String(x.id), p: null }), label: esc(x.name), count: x.count }))));
  for (const a of shownAttrs) {
    if (!a.options.length) continue;
    dl.push(filterBlock(a.label, a.options.map((o) => ({ url: urlWith(base, params, { [a.attribute_code]: String(o.id), p: null }), label: esc(o.label), count: o.count }))));
  }
  const state = active.length
    ? `<div class="currently">
    <p class="block-subtitle">Current Selection:</p>
    <ol>
${active.map((f) => `        <li>
            <span class="label">${esc(f.label)}:</span> <span class="value">${esc(f.value)}</span>
                <a  class="btn-remove" href="${f.remove}" title="Remove This Item">Remove This Item</a>
        </li>`).join("\n")}
    </ol>
</div>
            <div class="actions"><a href="${base}">Clear All</a></div>`
    : "";
  const layered = `<div id="layered-nav-marker"></div>
<div class="block block-layered-nav${active.length ? "" : " block-layered-nav--no-filters"}">
    <div class="block-title">
        <strong><span>Filter Courses By</span></strong>
    </div>
    <div class="block-content toggle-content">
        ${state}
${dl.length ? `            <p class="block-subtitle block-subtitle--filter">Filter</p>
            <dl id="narrow-by-list">
${dl.join("\n")}
            </dl>
            <script type="text/javascript">decorateDataList('narrow-by-list')</script>` : ""}
    </div>
</div>`;

  const showProducts = c.displayMode !== "PAGE";
  const imgHtml = c.image ? `<p class="category-image"><img fetchpriority="high" src="${esc(c.image)}" alt="${esc(c.name)}" title="${esc(c.name)}" /></p>` : "";
  let desc = c.description;
  if (!c.image) desc = desc.replace(/<img\b(?![^>]*\bfetchpriority=)/i, '<img fetchpriority="high"');
  const productsHtml = list.total
    ? `<div class="category-products">
    ${toolbar}
    <ul class="products-list hover-effect" id="products-list">
        ${list.items.map(listItemHtml).join("\n        ")}
    </ul>
    <script type="text/javascript">decorateList('products-list', 'none-recursive')</script>
        <div class="toolbar-bottom">
            ${toolbar}
        </div>
</div>`
    : `<p class="note-msg empty-catalog">There are no products matching the selection.</p>`;

  return `<main class="main-container col2-left-layout" role="main">
            <div class="main-before-top-container"></div>
            <div class="main container">
                <div class="inner-container">
                    ${breadcrumbsHtml(crumbs)}
                    <div class="preface"></div>
                    <div class="col-main grid12-9 grid-col2-main no-gutter">
                        <div class="page-title category-title">
        <h1>${esc(c.name)}</h1>
</div>
${imgHtml}
${desc ? `    <div class="category-description std">\n        ${desc}    </div>` : ""}
${c.cmsHtml && c.displayMode !== "PRODUCTS" ? c.cmsHtml : ""}
${showProducts ? productsHtml : ""}
                    </div>
                    <div class="col-left sidebar grid12-3 grid-col2-sidebar no-gutter">${showProducts ? layered : ""}</div>
                    <div class="postscript"></div>
                </div>
            </div>
        </main>`;
}

export function filterBlock(title: string, items: { url: string; label: string; count: number }[]) {
  return `                    <dt>${esc(title)}</dt>
                    <dd>
<ol>
${items.map((i) => `    <li>
                    <a href="${i.url}">
                ${i.label}                                <span class="count">(${i.count})</span>
                            </a>
            </li>`).join("\n")}
</ol>
</dd>`;
}

// Re-exported for the search page, which uses the same list markup.
export { cmsBlock };
