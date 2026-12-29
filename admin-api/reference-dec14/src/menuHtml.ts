// Port of Infortis_UltraMegamenu_Block_Navigation (x0b / renderCategoriesMenuHtml / renderMe) and the
// templates infortis/ultramegamenu/mainmenu.phtml + categories.phtml. Produces the same HTML string.

import { q, STORE_ID } from "./db.js";
import { processHtml } from "./cms.js";

const NONE = 0, MEGA = 1, CLASSIC = 2, SIMPLE = 3;
const DD_NAME: Record<number, string> = { [MEGA]: "mega", [CLASSIC]: "classic", [SIMPLE]: "simple" };

type Cat = {
  id: number;
  parentId: number;
  level: number;
  path: string;
  name: string;
  urlKey: string;
  active: boolean;
  inMenu: boolean;
  a: Record<string, string>;
  children: Cat[];
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");

let cache: { at: number; byId: Map<number, Cat> } | null = null;

async function tree() {
  if (cache && Date.now() - cache.at < 60_000) return cache.byId;
  const codes = ["name", "url_key", "is_active", "include_in_menu", "umm_dd_type", "umm_dd_blocks", "umm_dd_proportions", "umm_dd_columns", "umm_dd_width", "umm_cat_label", "umm_cat_target"];
  const attrs = await q<any>("SELECT attribute_id, attribute_code, backend_type FROM eav_attribute WHERE entity_type_id = 3 AND attribute_code IN (?)", [codes]);
  const rows = await q<any>("SELECT entity_id, parent_id, level, path, position FROM catalog_category_entity ORDER BY level, position, entity_id");
  const byId = new Map<number, Cat>();
  for (const r of rows) byId.set(r.entity_id, { id: r.entity_id, parentId: r.parent_id, level: r.level, path: r.path, name: "", urlKey: "", active: false, inMenu: false, a: {}, children: [] });
  for (const at of attrs) {
    const vals = await q<any>(
      `SELECT entity_id, value FROM catalog_category_entity_${at.backend_type} WHERE attribute_id = ? AND store_id IN (0, ?) ORDER BY store_id`,
      [at.attribute_id, STORE_ID],
    );
    for (const v of vals) {
      const c = byId.get(v.entity_id);
      if (c) c.a[at.attribute_code] = v.value == null ? "" : String(v.value);
    }
  }
  for (const c of byId.values()) {
    c.name = c.a.name ?? "";
    c.urlKey = c.a.url_key ?? "";
    c.active = c.a.is_active === "1";
    c.inMenu = c.a.include_in_menu === "1";
    byId.get(c.parentId)?.children.push(c);
  }
  cache = { at: Date.now(), byId };
  return byId;
}

const url = (c: Cat) => `/${c.urlKey}.html`;

type Ctx = {
  sidebar: boolean; // p0c
  positions: number[]; // Mage_Catalog_Block_Navigation::_itemLevelPositions
  activeIds: Set<number>;
  currentId: number | null;
  labels: Record<string, string>;
  depthLeft?: number; // renderMe recursion limit (sidebar)
};

/** Mage_Catalog_Block_Navigation::_getItemPosition */
function itemPosition(ctx: Ctx, level: number) {
  const p = ctx.positions;
  if (level === 0) {
    const zero = p[0] !== undefined ? p[0] + 1 : 1;
    p.length = 0;
    p[0] = zero;
  } else if (p[level] !== undefined) p[level]++;
  else p[level] = 1;
  const out: number[] = [];
  for (let i = 0; i <= level; i++) if (p[i] !== undefined) out.push(p[i]);
  return out.join("-");
}

async function renderItem(c: Cat, level: number, isLast: boolean, isFirst: boolean, outermost: boolean, outermostClass: string, parentDd: number, ctx: Ctx, depth: number): Promise<string> {
  if (!c.active) return "";
  const kids = depth > 0 ? c.children.filter((k) => k.active && k.inMenu) : [];
  const hasKids = kids.length > 0;

  let dd = parseInt(c.a.umm_dd_type || "0", 10) || 0;
  if (dd === NONE) { if (parentDd !== MEGA) dd = CLASSIC; }
  else if (dd === MEGA) { if (parentDd === MEGA) dd = NONE; }
  else if (dd === SIMPLE) { if (parentDd === MEGA) dd = NONE; else if (level === 0) dd = CLASSIC; }

  let blocks: string[] = [];
  if (!ctx.sidebar && (dd === MEGA || parentDd === MEGA)) {
    const raw = (c.a.umm_dd_blocks || "").trim();
    if (raw) blocks = (await processHtml(raw)).split("#@#");
  }
  let open = "", close = "", hasBlocks = false;
  if (!ctx.sidebar && dd === MEGA) {
    let [l, m, r] = (c.a.umm_dd_proportions || "").split(";").map((n) => parseInt(n, 10));
    if (!c.a.umm_dd_proportions) l = m = r = 4;
    let lc = `grid12-${l}`, mc = `grid12-${m}`, rc = `grid12-${r}`;
    if (!blocks[1] && !blocks[2]) { lc = ""; mc = "grid12-12"; rc = ""; }
    else if (!blocks[1]) { lc = ""; mc = `grid12-${l + m}`; }
    else if (!blocks[2]) { mc = `grid12-${m + r}`; rc = ""; }
    else if (!hasKids) { lc = `grid12-${l + m}`; mc = ""; rc = `grid12-${r}`; }
    if (blocks[0]) { hasBlocks = true; open += `<div class="nav-block nav-block--top std grid-full">${blocks[0]}</div>`; }
    if (blocks[1]) { hasBlocks = true; open += `<div class="nav-block nav-block--left std ${lc}">${blocks[1]}</div>`; }
    if (hasKids) { open += `<div class="nav-block--center ${mc}">`; close += "</div>"; }
    if (blocks[2]) { hasBlocks = true; close += `<div class="nav-block nav-block--right std ${rc}">${blocks[2]}</div>`; }
    if (blocks[3]) { hasBlocks = true; close += `<div class="nav-block nav-block--bottom std grid-full">${blocks[3]}</div>`; }
  }
  const hasDropdown = hasKids || hasBlocks;

  const li = ["nav-item", `level${level}`, `nav-${itemPosition(ctx, level)}`];
  const aCls: string[] = [];
  const panel: string[] = [];
  const ul = ["nav-submenu"];
  let panelStyle = "", ulStyle = "", caret = "";
  if (ctx.activeIds.has(c.id)) {
    li.push("active");
    if (c.id === ctx.currentId) li.push("current");
  }
  if (outermost && outermostClass) { li.push(outermostClass); aCls.push(outermostClass); }
  if (isFirst) li.push("first");
  if (isLast) li.push("last");
  if (!ctx.sidebar) {
    if (dd === CLASSIC) {
      if (hasDropdown) { li.push("nav-item--parent"); ul.push("nav-panel--dropdown"); }
      li.push("classic");
      ul.push("nav-panel");
    } else if (dd === MEGA) {
      if (hasDropdown) { li.push("nav-item--parent"); panel.push("nav-panel--dropdown"); }
      li.push("mega");
      panel.push("nav-panel");
      ul.push("nav-submenu--mega");
      const cols = parseInt(c.a.umm_dd_columns || "0", 10) || 4;
      ul.push(`dd-itemgrid dd-itemgrid-${cols}col`);
    } else if (dd === SIMPLE) {
      li.push("simple");
      ul.push("nav-panel");
    } else {
      ul.push("nav-panel");
    }
    const w = c.a.umm_dd_width;
    if (w) {
      let style = "", grid = "";
      if (w.indexOf("px") > 0 || w.indexOf("%") > 0) style = ` style="width:${w};"`;
      else { const n = parseInt(w, 10); if (n > 0 && n <= 12) grid = `no-gutter grid12-${n}`; }
      if (dd === CLASSIC) ulStyle = style;
      else if (dd === MEGA) { panelStyle = style; if (grid) panel.push(grid); }
    } else if (dd === MEGA) panel.push("full-width");
    if (hasBlocks) { if (!hasKids) li.push("nav-item--only-blocks"); }
    else if (hasKids) li.push("nav-item--only-subcategories");
  }
  if (hasDropdown) {
    li.push("parent");
    if (!ctx.sidebar) caret = '<span class="caret">&nbsp;</span>';
  }

  let label = "";
  const lk = c.a.umm_cat_label;
  if (lk && ctx.labels[lk]) label = level === 0 ? `<span class="cat-label cat-label-${lk} pin-bottom">${ctx.labels[lk]}</span>` : `<span class="cat-label cat-label-${lk}">${ctx.labels[lk]}</span>`;

  let href = url(c);
  const target = c.a.umm_cat_target;
  if (target) {
    if (target === "#") { href = "#"; aCls.push("no-click"); }
    else if (target.trim()) href = target.trim().startsWith("http") ? target.trim() : "/" + target.trim();
  }

  let h = `<li class="${li.join(" ")}">`;
  if (!ctx.sidebar && parentDd === MEGA && blocks[0]) h += `<div class="nav-block nav-block--top std">${blocks[0]}</div>`;
  h += `<a href="${href}"${aCls.length ? ` class="${aCls.join(" ")}"` : ""}>`;
  h += `<span>${esc(c.name)}${label}</span>${caret}</a>`;

  let inner = "";
  for (let i = 0; i < kids.length; i++) {
    inner += await renderItem(kids[i], level + 1, i === kids.length - 1, i === 0, false, outermostClass, dd, ctx, depth - 1);
  }
  if (inner || hasBlocks) {
    h += '<span class="opener"></span>';
    if (panel.length) h += `<div class="${panel.join(" ")}"${panelStyle}><div class="nav-panel-inner">`;
    h += open;
    if (inner) h += `<ul class="level${level} ${ul.join(" ")}"${ulStyle}>${inner}</ul>`;
    h += close;
    if (panel.length) h += "</div></div>";
  }
  if (!ctx.sidebar && parentDd === MEGA && blocks[3]) h += `<div class="nav-block nav-block--bottom std">${blocks[3]}</div>`;
  return h + "</li>";
}

async function labels() {
  const rows = await q<any>("SELECT path, value FROM core_config_data WHERE path LIKE 'ultramegamenu/category_labels/%' AND scope_id IN (0, ?) ORDER BY scope_id", [STORE_ID]);
  const out: Record<string, string> = {};
  for (const r of rows) out[r.path.split("/").pop()] = String(r.value ?? "").trim();
  return out;
}

async function activeSet(currentId: number | null) {
  const byId = await tree();
  const ids = new Set<number>();
  if (currentId && byId.has(currentId)) byId.get(currentId)!.path.split("/").forEach((p) => ids.add(Number(p)));
  return ids;
}

/** mainmenu.phtml <ul id="nav"> contents: home icon, categories, custom links (block_nav_links). */
export async function mainMenuHtml(currentId: number | null, isHome: boolean, navLinksHtml: string) {
  const byId = await tree();
  const [store] = await q<any>("SELECT g.root_category_id FROM core_store s JOIN core_store_group g ON g.group_id = s.group_id WHERE s.store_id = ?", [STORE_ID]);
  const root = byId.get(store.root_category_id)!;
  const ctx: Ctx = { sidebar: false, positions: [], activeIds: await activeSet(currentId), currentId, labels: await labels() };
  let h = `<li class="nav-item nav-item--home level0 level-top${isHome ? " active" : ""} nav-item--homeicon">
				<a class="level-top" href="/"><span class="ic ic-home"></span></a>
			</li>`;
  const tops = root.children.filter((c) => c.active && c.inMenu);
  for (let i = 0; i < tops.length; i++) {
    h += await renderItem(tops[i], 0, i === tops.length - 1, i === 0, true, "level-top", NONE, ctx, 99);
  }
  return h + navLinksHtml;
}

/** categories.phtml: the "Course Categories" sidebar (AI Courses branch, depth-1 levels below it). */
export async function sidebarHtml(currentId: number | null) {
  const byId = await tree();
  const [store] = await q<any>("SELECT g.root_category_id FROM core_store s JOIN core_store_group g ON g.group_id = s.group_id WHERE s.store_id = ?", [STORE_ID]);
  const root = byId.get(store.root_category_id)!;
  const ai = root.children.find((c) => c.active && c.name === "AI Courses");
  if (!ai) return "";
  const [cfg] = await q<any>("SELECT value FROM core_config_data WHERE path = 'ultramegamenu/sidemenu/depth' AND scope_id IN (0, ?) ORDER BY scope_id DESC LIMIT 1", [STORE_ID]);
  const depth = Math.max(1, (parseInt(cfg?.value ?? "3", 10) || 3) - 1);
  const ctx: Ctx = { sidebar: true, positions: [], activeIds: await activeSet(currentId), currentId, labels: await labels() };
  // renderMe(): Mage getCategories(parent, depth) returns active categories down to `depth` levels.
  const kids = ai.children.filter((c) => c.active && c.inMenu);
  let inner = "";
  for (let i = 0; i < kids.length; i++) inner += await renderItem(kids[i], 0, i === kids.length - 1, i === 0, true, "", NONE, ctx, depth - 1);
  const aiLi =
    `<li class="nav-item level0 nav-ai${inner ? " parent" : ""}"><a href="${url(ai)}"><span>${esc(ai.name)}</span></a>` +
    (inner ? `<span class="opener"></span><ul class="level0 nav-submenu">${inner}</ul>` : "") +
    "</li>";
  return aiLi;
}
