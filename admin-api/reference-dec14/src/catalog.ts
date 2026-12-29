import { parse } from "node-html-parser";
import { q, STORE_ID } from "./db.js";
import { courseInfoHtml } from "./funding.js";
import { cmsBlock, processHtml } from "./cms.js";
import { buildCoursePage, promoteTopics, publicOutline, relatedArticles, trainers } from "./coursePage.js";
import { expandSynonyms, loadTerm, recordCourseCodeSearch, saveTerm, searchRedirect } from "./search.js";
import { composeTitle } from "./titles.js";

// Magento EAV entity types: 3 = category, 4 = product.
const CATEGORY = 3;
export const PRODUCT = 4;

type Attr = { id: number; type: string; input: string };
const attrCache = new Map<string, Attr | null>();

/** Attribute metadata, or null when this database doesn't have the attribute (older copies). */
async function attr(entityType: number, code: string): Promise<Attr | null> {
  const key = `${entityType}:${code}`;
  if (!attrCache.has(key)) {
    const [row] = await q<any>(
      "SELECT attribute_id, backend_type, frontend_input FROM eav_attribute WHERE entity_type_id = ? AND attribute_code = ?",
      [entityType, code],
    );
    attrCache.set(key, row ? { id: row.attribute_id, type: row.backend_type, input: row.frontend_input } : null);
  }
  return attrCache.get(key)!;
}

/** Values for several attributes of several entities, store-view value winning over default (store 0). */
export async function values(entityType: number, ids: number[], codes: string[]) {
  const out = new Map<number, Record<string, any>>(ids.map((id) => [id, {}]));
  if (!ids.length) return out;
  const table = entityType === CATEGORY ? "catalog_category_entity" : "catalog_product_entity";
  for (const code of codes) {
    const a = await attr(entityType, code);
    if (!a || a.type === "static") continue;
    const rows = await q<any>(
      `SELECT entity_id, store_id, value FROM ${table}_${a.type}
        WHERE attribute_id = ? AND store_id IN (0, ?) AND entity_id IN (?) ORDER BY store_id`,
      [a.id, STORE_ID, ids],
    );
    for (const r of rows) out.get(r.entity_id)![code] = r.value; // store row sorts last, so it wins
  }
  return out;
}

async function optionLabels(ids: string[]) {
  if (!ids.length) return [];
  const rows = await q<any>(
    "SELECT option_id, value FROM eav_attribute_option_value WHERE option_id IN (?) AND store_id = 0",
    [ids],
  );
  return rows.map((r) => r.value as string);
}

/** Stored HTML made safe to render: no Lesson JSON marker, CMS directives or scripts, balanced tags. */
export function publicHtml(html?: string | null) {
  const clean = (html ?? "").replace(/<!--\s*LSN_DATA:[\s\S]*?-->/g, "").replace(/\{\{[^}]*\}\}/g, "");
  return parse(clean, { comment: false })
    .toString()
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/https?:\/\/(www\.)?tertiarycourses\.com\.sg\//gi, "/")
    .trim();
}

async function rootCategoryId() {
  const [row] = await q<any>(
    "SELECT g.root_category_id FROM core_store s JOIN core_store_group g ON g.group_id = s.group_id WHERE s.store_id = ?",
    [STORE_ID],
  );
  return row.root_category_id as number;
}

// ---------- badges (tag table, same canonical list as MMD_CourseImage_Helper_Data) ----------

const BADGES = ["WSQ", "CASL", "SkillsFuture Credit", "PSEA", "UTAP", "IBF", "HRDF", "SFEC", "Absentee Payroll", "MCES", "Free AI Subscription"];
const HIDDEN_BADGE_SKUS = ["TGS-2020504243", "C167"];
// getApplicableBadgesForWebsite('base'): the SG website never shows HRDF.
const APPLICABLE = BADGES.filter((b) => b !== "HRDF");

async function badges(ids: number[]) {
  const out = new Map<number, string[]>(ids.map((id) => [id, []]));
  if (!ids.length) return out;
  const rows = await q<any>(
    `SELECT DISTINCT r.product_id, t.name FROM tag t JOIN tag_relation r ON r.tag_id = t.tag_id
      WHERE r.product_id IN (?) AND t.status = 1 AND t.name IN (?)`,
    [ids, APPLICABLE],
  );
  for (const r of rows) out.get(r.product_id)!.push(r.name);
  for (const list of out.values()) list.sort((a, b) => BADGES.indexOf(a) - BADGES.indexOf(b));
  return out;
}

/** review_entity_summary for this store: average rating (percent) and review count. */
async function ratingSummaries(ids: number[]) {
  const out = new Map<number, { pct: number; count: number }>();
  if (!ids.length) return out;
  const rows = await q<any>(
    "SELECT entity_pk_value, rating_summary, reviews_count FROM review_entity_summary WHERE entity_type = 1 AND store_id = ? AND entity_pk_value IN (?)",
    [STORE_ID, ids],
  );
  for (const r of rows) if (Number(r.rating_summary) > 0) out.set(r.entity_pk_value, { pct: Number(r.rating_summary), count: Number(r.reviews_count) });
  return out;
}

// ---------- menu ----------

export async function menu() {
  const root = await rootCategoryId();
  const rows = await q<any>(
    "SELECT entity_id, parent_id, level, position FROM catalog_category_entity WHERE path LIKE ? AND level BETWEEN 2 AND 5 ORDER BY level, position",
    [`1/${root}/%`],
  );
  const v = await values(CATEGORY, rows.map((r) => r.entity_id), ["name", "url_key", "is_active", "include_in_menu", "umm_dd_type"]);
  const nodes = new Map<number, any>();
  const top: any[] = [];
  for (const r of rows) {
    const a = v.get(r.entity_id)!;
    if (a.is_active != 1 || a.include_in_menu != 1) continue;
    // UltraMegamenu umm_dd_type: 1 mega, 2 classic, 3 simple, 0/empty = default (mega at the top level).
    const ddType = ({ 1: "mega", 2: "classic", 3: "simple" } as Record<string, string>)[String(a.umm_dd_type)] ?? "default";
    const node = { id: r.entity_id, name: a.name, url: `/${a.url_key}.html`, ddType, children: [] as any[] };
    nodes.set(r.entity_id, node);
    if (r.level === 2) top.push(node);
    else nodes.get(r.parent_id)?.children.push(node);
  }
  return top;
}

// ---------- course lists ----------

const LIST_ATTRS = ["name", "url_key", "price", "special_price", "short_description", "small_image", "course_image_url", "course_popular", "duration", "status", "visibility"];

/** list.phtml: substr(strip_tags(short_description), 0, 420) . '....' */
function listExcerpt(html: string | null) {
  const text = String(html ?? "").replace(/<[^>]*>/g, "");
  return text.trim() ? text.slice(0, 420) + "...." : "";
}

/** Public cloud storage (Cloudflare R2) that the live pages load course covers from. */
export const R2 = /^https:\/\/pub-[a-z0-9]+\.r2\.dev\//i;
export const localCourseCover = /^\/media\/react-course-covers\/[0-9a-f-]{36}\.(?:png|jpg)$/;

/**
 * Course cover, as Infortis_Infortis_Helper_Image::getImg picks it: `course_image_url` wins when set.
 * Only R2 URLs are used here; covers hosted on our own servers, and Magento's catalog/product
 * files (not in this repo), give null so the page shows the placeholder.
 */
function coverUrl(p: Record<string, any>) {
  const url = String(p.course_image_url ?? "").trim();
  return R2.test(url) || localCourseCover.test(url) ? url : null;
}

async function listProducts(ids: number[]) {
  const [skus, v, tags, ratings] = await Promise.all([
    ids.length ? q<any>("SELECT entity_id, sku FROM catalog_product_entity WHERE entity_id IN (?)", [ids]) : [],
    values(PRODUCT, ids, LIST_ATTRS),
    badges(ids),
    ratingSummaries(ids),
  ]);
  const sku = new Map(skus.map((r: any) => [r.entity_id, r.sku]));
  return ids
    .map((id): Record<string, any> => ({ id, sku: sku.get(id) as string, ...v.get(id)! }))
    .filter((p) => p.sku && p.status == 1 && (p.visibility == 2 || p.visibility == 4))
    .map((p) => ({
      id: p.id as number,
      sku: p.sku as string,
      name: p.name as string,
      url: `/${p.url_key}.html`,
      price: p.price != null ? Number(p.price) : null,
      specialPrice: p.special_price != null ? Number(p.special_price) : null,
      excerpt: listExcerpt(p.short_description),
      image: coverUrl(p),
      duration: p.duration as string | null,
      popular: Number(p.course_popular) === 1,
      rating: ratings.get(p.id) ?? null,
      badges: HIDDEN_BADGE_SKUS.includes(p.sku) ? [] : tags.get(p.id)!,
    }));
}

/** Product ids the storefront shows for a category: Magento's category index (includes anchor children). */
async function categoryProductIds(categoryId: number) {
  let rows = await q<any>(
    `SELECT i.product_id FROM catalog_category_product_index i
      LEFT JOIN catalog_category_product c ON c.category_id=i.category_id AND c.product_id=i.product_id
      WHERE i.category_id=? AND i.store_id=? AND i.visibility IN (2, 4)
      ORDER BY COALESCE(c.position,i.position),i.product_id`,
    [categoryId, STORE_ID],
  );
  if (!rows.length) {
    rows = await q<any>(
      "SELECT product_id FROM catalog_category_product WHERE category_id = ? ORDER BY position, product_id",
      [categoryId],
    );
  }
  return rows.map((r) => r.product_id as number);
}

/** Homepage "featured" sliders: courses from one category, optionally shuffled. */
export async function featured(categoryId: number, count: number, random: boolean) {
  let courses = await listProducts(await categoryProductIds(categoryId));
  if (random) courses = courses.sort(() => Math.random() - 0.5);
  return courses.slice(0, count);
}

async function breadcrumbs(path: string) {
  const ids = path.split("/").map(Number).slice(2); // drop Root Catalog + store root
  const v = await values(CATEGORY, ids, ["name", "url_key"]);
  return ids.map((id) => ({ name: v.get(id)!.name as string, url: `/${v.get(id)!.url_key}.html` }));
}

// ---------- categories (with layered navigation) ----------

/** Magento-style automatic price ranges: a power-of-ten step giving at most ~10 ranges. */
function priceRanges(prices: number[]) {
  if (!prices.length) return [];
  const max = Math.max(...prices);
  let step = Math.pow(10, Math.max(1, Math.ceil(Math.log10(max || 1)) - 1));
  if (max / step > 10) step *= 10;
  const buckets = new Map<number, number>();
  for (const p of prices) {
    const b = Math.floor(p / step);
    buckets.set(b, (buckets.get(b) ?? 0) + 1);
  }
  return [...buckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([b, count]) => ({ from: b * step, to: (b + 1) * step, count }));
}

export async function category(id: number, filters: { cat?: number; price?: string } = {}) {
  const v = (await values(CATEGORY, [id], [
    "name", "url_key", "description", "meta_title", "meta_description", "is_active", "image", "display_mode", "landing_page",
  ])).get(id)!;
  if (v.is_active != 1) return null;
  // category/view.phtml display modes: PRODUCTS (default), PAGE (CMS block only), PRODUCTS_AND_PAGE.
  const mode = String(v.display_mode || "PRODUCTS");
  let cmsHtml = "";
  if (mode !== "PRODUCTS" && v.landing_page) {
    const [b] = await q<any>("SELECT identifier FROM cms_block WHERE block_id = ? AND is_active = 1", [v.landing_page]);
    if (b) cmsHtml = await cmsBlock(b.identifier);
  }
  const [entity] = await q<any>("SELECT path FROM catalog_category_entity WHERE entity_id = ?", [id]);
  const crumbs = await breadcrumbs(entity.path);

  let courses = await listProducts(await categoryProductIds(id));

  // "Category" filter: active children with how many of this category's courses they hold.
  const kids = await q<any>("SELECT entity_id FROM catalog_category_entity WHERE parent_id = ? ORDER BY position", [id]);
  const kv = await values(CATEGORY, kids.map((k) => k.entity_id), ["name", "is_active"]);
  const childFilters = [];
  for (const k of kids) {
    if (kv.get(k.entity_id)!.is_active != 1) continue;
    const ids = new Set(await categoryProductIds(k.entity_id));
    const count = courses.filter((c) => ids.has(c.id)).length;
    if (count) childFilters.push({ id: k.entity_id as number, name: kv.get(k.entity_id)!.name as string, count, ids });
  }
  if (filters.cat) {
    const f = childFilters.find((c) => c.id === filters.cat);
    if (f) courses = courses.filter((c) => f.ids.has(c.id));
  }

  const effective = (c: { price: number | null; specialPrice: number | null }) => c.specialPrice ?? c.price ?? 0;
  const ranges = priceRanges(courses.map(effective));
  if (filters.price && /^\d*-\d*$/.test(filters.price)) {
    const [from, to] = filters.price.split("-").map((n) => (n === "" ? null : Number(n)));
    courses = courses.filter((c) => (from == null || effective(c) >= from) && (to == null || effective(c) < to));
  }

  return {
    id,
    breadcrumbs: crumbs,
    breadcrumbIds: String(entity.path).split("/").map(Number).slice(2),
    name: v.name,
    url: `/${v.url_key}.html`,
    image: v.image ? `/media/catalog/category/${v.image}` : null,
    description: publicHtml(await processHtml(v.description)),
    displayMode: mode,
    cmsHtml,
    title: await composeTitle(v.meta_title || [...crumbs].reverse().map((c) => c.name).join(" - ")),
    metaDescription: v.meta_description,
    filters: {
      categories: childFilters.map(({ id, name, count }) => ({ id, name, count })),
      prices: ranges,
    },
    courses,
  };
}

// ---------- courses ----------

const asList = (v: unknown) => (v ? String(v).split(",") : []);

export async function course(id: number) {
  const [base] = await q<any>("SELECT entity_id, sku FROM catalog_product_entity WHERE entity_id = ?", [id]);
  if (!base) return null;
  const sku = base.sku as string;
  const v = (await values(PRODUCT, [id], [
    ...LIST_ATTRS, "description", "image", "whoshouldattend", "prerequisite", "level", "sessions",
    "assessment_duration", "assessment_methods", "meta_title", "meta_description", "meta_keyword",
    "trainerprofile", "video", "artefacts", "atc_partners", "course_series_badge", "additional_note",
    "news_from_date", "news_to_date",
  ])).get(id)!;
  if (v.status != 1) return null;
  const [level] = await optionLabels(asList(v.level));
  const [assessDur] = await optionLabels(asList(v.assessment_duration));
  const tags = HIDDEN_BADGE_SKUS.includes(sku) ? [] : (await badges([id])).get(id)!;
  const options = await customOptions(id);
  const page = await buildCoursePage({
    id,
    sku,
    name: v.name,
    price: v.price != null ? Number(v.price) : null,
    shortDescription: publicHtml(await processHtml(v.short_description)),
    badges: tags,
    attrs: v,
    optionTitles: options.map((o) => o.title),
  });
  // description.phtml: WSQ courses get an Assessment card (default Written Exam + Practical Exam).
  let assessment: string[] = [];
  if (/^TGS-/i.test(sku)) {
    assessment = await optionLabels(asList(v.assessment_methods));
    if (!assessment.length) assessment = ["Written Exam", "Practical Exam"];
  }
  const rating = (await ratingSummaries([id])).get(id) ?? null;

  const info = [];
  if (v.sessions) info.push({ label: "Sessions", value: `${v.sessions} day${Number(v.sessions) === 1 ? "" : "s"}`, icon: "calendar" });
  if (v.duration) info.push({ label: "Duration", value: `${v.duration} hrs`, icon: "clock" });
  if (level) info.push({ label: "Level", value: level, icon: "bar" });
  if (assessDur) info.push({ label: "Assessment", value: assessDur === "NA" ? "NA" : `${assessDur} hr${assessDur === "1" ? "" : "s"}`, icon: "clock" });

  return {
    id,
    sku,
    name: v.name,
    url: `/${v.url_key}.html`,
    price: v.price != null ? Number(v.price) : null,
    specialPrice: v.special_price != null ? Number(v.special_price) : null,
    description: promoteTopics(publicOutline(publicHtml(await processHtml(v.description)))),
    // As the PHP template prints it; description.phtml's own script promotes the topic headings in the browser.
    descriptionRaw: publicOutline(publicHtml(await processHtml(v.description))),
    views: await productViews(id),
    assessment,
    whoShouldAttend: publicHtml(await processHtml(v.whoshouldattend)),
    courseInfo: publicHtml(courseInfoHtml(await processHtml(v.prerequisite), sku, tags)),
    infoCard: info,
    duration: v.duration,
    image: coverUrl(v),
    badges: tags,
    rating,
    trainers: await trainers(id, publicHtml(v.trainerprofile)),
    video: publicHtml(v.video),
    artefacts: publicHtml(v.artefacts),
    options,
    recommended: await linkedProducts(id, 4),
    related: await linkedProducts(id, 1),
    relatedArticles: await relatedArticles(id),
    reviews: await reviews(id),
    page,
    title: await composeTitle(v.meta_title || v.name, { sku, badges: tags }),
    metaDescription: v.meta_description,
    metaKeywords: v.meta_keyword,
  };
}

/** MMD_Courses_Helper_Data::getProductViews: yearly aggregated views, else raw view events. */
async function productViews(productId: number) {
  const [agg] = await q<any>(
    "SELECT SUM(views_num) n FROM report_viewed_product_aggregated_yearly WHERE product_id = ? AND store_id = ?",
    [productId, STORE_ID],
  ).catch(() => [{ n: 0 }]);
  if (Number(agg?.n) > 0) return Number(agg.n);
  const [ev] = await q<any>(
    `SELECT COUNT(*) n FROM report_event e JOIN report_event_types t ON t.event_type_id = e.event_type_id
      WHERE t.event_name = 'catalog_product_view' AND e.object_id = ?`,
    [productId],
  ).catch(() => [{ n: 0 }]);
  return Number(ev?.n) || 0;
}

/** Linked courses in their admin order: link type 4 = up-sell ("Recommended Courses"), 1 = related. */
async function linkedProducts(productId: number, linkType: 1 | 4) {
  const rows = await q<any>(
    `SELECT l.linked_product_id FROM catalog_product_link l
       LEFT JOIN catalog_product_link_attribute_int p ON p.link_id = l.link_id
            AND p.product_link_attribute_id = (SELECT product_link_attribute_id FROM catalog_product_link_attribute
                                               WHERE link_type_id = ? AND product_link_attribute_code = 'position')
      WHERE l.product_id = ? AND l.link_type_id = ? ORDER BY p.value, l.link_id`,
    [linkType, productId, linkType],
  );
  return listProducts(rows.map((r) => r.linked_product_id));
}

/**
 * review/product/view/list.phtml: approved reviews for this store, newest first, each with its
 * rating votes. The reviewer's nickname is NOT exposed (the page prints "Course Participant/Trainee").
 */
async function reviews(productId: number) {
  const rows = await q<any>(
    `SELECT r.review_id, r.created_at, d.title, d.detail FROM review r
       JOIN review_detail d ON d.review_id = r.review_id
       JOIN review_store s ON s.review_id = r.review_id AND s.store_id = ?
      WHERE r.entity_id = 1 AND r.entity_pk_value = ? AND r.status_id = 1
      ORDER BY r.created_at DESC, r.review_id DESC`,
    [STORE_ID, productId],
  );
  const items = rows.slice(0, 50);
  const ids = items.map((r) => r.review_id);
  const votes = ids.length
    ? await q<any>(
        `SELECT v.review_id, r.rating_code, v.percent FROM rating_option_vote v JOIN rating r ON r.rating_id = v.rating_id
          WHERE v.review_id IN (?) ORDER BY r.position, r.rating_id`,
        [ids],
      )
    : [];
  return {
    count: rows.length,
    items: items.map((r) => ({
      id: r.review_id as number,
      title: r.title as string,
      detail: r.detail as string,
      date: r.created_at as string,
      votes: votes.filter((x) => x.review_id === r.review_id).map((x) => ({ code: x.rating_code as string, percent: Number(x.percent) })),
    })),
  };
}

/** Registration options (Mode of Training, Course Date, Course Time, ...) shown in the add-to-cart box. */
export async function registrationProduct(id: number) {
  const [product] = await q<{ sku: string; type_id: string }>(
    "SELECT p.sku, p.type_id FROM catalog_product_entity p JOIN catalog_product_website w ON w.product_id = p.entity_id JOIN core_store s ON s.website_id = w.website_id WHERE p.entity_id = ? AND s.store_id = ?",
    [id, STORE_ID],
  );
  if (!product || product.type_id !== "virtual") return null;
  const data = (await values(PRODUCT, [id], LIST_ATTRS)).get(id);
  if (!data || Number(data.status) !== 1 || Number(data.visibility) === 1 || data.price == null) return null;
  return {
    id, sku: product.sku, name: String(data.name), url: `/${data.url_key}.html`,
    image: coverUrl(data), price: Number(data.price), options: await customOptions(id),
  };
}

async function customOptions(productId: number) {
  const opts = await q<any>(
    `SELECT o.option_id, o.type, o.is_require, o.max_characters, t.title, p.price, p.price_type
       FROM catalog_product_option o
       JOIN catalog_product_option_title t ON t.option_id = o.option_id AND t.store_id = 0
       LEFT JOIN catalog_product_option_price p ON p.option_id = o.option_id AND p.store_id = 0
      WHERE o.product_id = ? ORDER BY o.sort_order, o.option_id`,
    [productId],
  );
  if (!opts.length) return [];
  const vals = await q<any>(
    `SELECT v.option_id, v.option_type_id, v.in_group_id, v.dependent_ids, t.title, p.price, p.price_type FROM catalog_product_option_type_value v
       JOIN catalog_product_option_type_title t ON t.option_type_id = v.option_type_id AND t.store_id = 0
       LEFT JOIN catalog_product_option_type_price p ON p.option_type_id = v.option_type_id AND p.store_id = 0
      WHERE v.option_id IN (?) ORDER BY v.sort_order, v.option_type_id`,
    [opts.map((o) => o.option_id)],
  );
  return opts.map((o) => ({
    id: o.option_id as number,
    type: o.type as string,
    required: o.is_require == 1,
    title: o.title as string,
    maxLength: Number(o.max_characters) || 0,
    price: Number(o.price ?? 0),
    priceType: o.price_type as string | null,
    values: vals
      .filter((x) => x.option_id === o.option_id)
      .map((x) => ({
        id: x.option_type_id as number, title: x.title as string, price: Number(x.price ?? 0), priceType: x.price_type as string | null,
        groupId: String(x.in_group_id), dependentIds: String(x.dependent_ids ?? "").split(",").map((id) => id.trim()).filter(Boolean),
      })),
  }));
}

// ---------- URL resolution (same core_url_rewrite table the live site uses, then CMS pages) ----------

export async function resolve(path: string) {
  const p = path.replace(/^\//, "");
  const [r] = await q<any>(
    "SELECT target_path, options, category_id, product_id FROM core_url_rewrite WHERE store_id = ? AND request_path = ? LIMIT 1",
    [STORE_ID, p],
  );
  if (r) {
    if (r.options === "RP" || r.options === "R") {
      const to = /^https?:\/\//.test(r.target_path) ? r.target_path : "/" + r.target_path.replace(/^\//, "");
      return { type: "redirect" as const, to, permanent: r.options === "RP" };
    }
    if (r.product_id) return { type: "course" as const, id: r.product_id as number };
    if (r.category_id) return { type: "category" as const, id: r.category_id as number };
  }
  // No rewrite row (newer items in a copy whose URL index wasn't rebuilt): match the flat
  // /<url_key>.html directly, the same address the rewrite index would have produced.
  const key = p.replace(/\.html$/, "");
  if (key !== p && key && !key.includes("/")) {
    for (const [type, entityType, table] of [
      ["course", PRODUCT, "catalog_product_entity_varchar"],
      ["category", CATEGORY, "catalog_category_entity_varchar"],
    ] as const) {
      const a = (await attr(entityType, "url_key"))!;
      const [hit] = await q<any>(
        `SELECT entity_id FROM ${table} WHERE attribute_id = ? AND store_id IN (0, ?) AND value = ? ORDER BY store_id DESC LIMIT 1`,
        [a.id, STORE_ID, key],
      );
      if (hit) return { type, id: hit.entity_id as number };
    }
  }
  // Magento's CMS router: pages are addressed by their identifier.
  const [page] = await q<any>(
    `SELECT p.identifier FROM cms_page p JOIN cms_page_store s ON s.page_id = p.page_id
      WHERE p.identifier = ? AND p.is_active = 1 AND s.store_id IN (0, ?) LIMIT 1`,
    [p, STORE_ID],
  );
  if (page) return { type: "cms" as const, identifier: page.identifier as string };
  return { type: "notfound" as const };
}

// ---------- search ----------

export async function search(term: string) {
  const t = term.trim();
  if (!t) return { redirect: null, courses: [] };

  // 1. Course-code search (HARD RULE): an enabled, visible course on this website -> its page.
  const [byCode] = await q<any>(
    `SELECT e.entity_id FROM catalog_product_entity e
       JOIN catalog_product_website w ON w.product_id = e.entity_id
       JOIN core_store s ON s.website_id = w.website_id AND s.store_id = ?
      WHERE e.sku = ? LIMIT 1`,
    [STORE_ID, t],
  );
  if (byCode) {
    const [c] = await listProducts([byCode.entity_id]);
    if (c) {
      await recordCourseCodeSearch(t, c.url);
      return { redirect: c.url, courses: [] };
    }
  }

  // 2. Stored / auto-matched search-term redirect (MMD_SearchFallback).
  const saved = await loadTerm(t);
  saved.synonymFor ??= expandSynonyms(t) === t ? null : expandSynonyms(t); // _applyTokenSynonyms
  const redirect = await searchRedirect(t, saved);
  if (redirect) return { redirect, courses: [] };

  // 3. Results page: Magento's fulltext index (catalogsearch_fulltext.data_index), any word matching.
  //    Fulltext::prepareResult searches the term's synonym_for when it has one.
  const words = (saved.synonymFor || t).split(/\s+/).filter(Boolean).slice(0, 20);
  const like = words.map((w) => `%${w.replace(/[%_\\]/g, "\\$&")}%`);
  const rows = await q<any>(
    `SELECT product_id, (${like.map(() => "(data_index LIKE ?)").join(" + ")}) AS hits
       FROM catalogsearch_fulltext WHERE store_id = ? AND (${like.map(() => "data_index LIKE ?").join(" OR ")})
      ORDER BY hits DESC, product_id LIMIT 300`,
    [...like, STORE_ID, ...like],
  );
  const courses = await listProducts(rows.map((r) => r.product_id));
  // Query::prepare() + the result block's setNumResults + the controller's final save.
  await saveTerm(saved, { numResults: courses.length, ...(saved.row ? {} : { isProcessed: 0 }) });
  return { redirect: null, courses };
}

/** Courses by SKU, in the given order (blog "related courses"). */
export async function coursesBySku(skus: string[], limit: number) {
  if (!skus.length) return [];
  const rows = await q<any>("SELECT entity_id, sku FROM catalog_product_entity WHERE sku IN (?)", [skus]);
  const bySku = new Map(rows.map((r) => [r.sku, r.entity_id as number]));
  const ids = skus.map((s) => bySku.get(s)).filter((x): x is number => x != null);
  return (await listProducts(ids)).slice(0, limit);
}
