// Manage Courses: the course catalogue as the PHP dashboard lists it (Magento EAV products), with enable / disable.
// Course editor: Overview (title, price, duration, level) and Description. A course is a Magento product: sku = course code, name = title.
import { pool, q } from "./db.js";
import { UserError } from "./users.js";
import { quizIdsOf } from "./quizzes.js";

export const COURSE_PAGE_SIZE = 50;

export type CourseRow = {
  id: number;
  sku: string;
  name: string;
  status: "Enabled" | "Disabled";
  type: string;
  level: string;
  duration: number;
  price: number;
};

export type CourseList = { page: number; pages: number; total: number; rows: CourseRow[] };

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`);

const CODES = ["name", "status", "price", "duration", "software", "level"] as const;

/** EAV attribute ids of the catalogue attributes we show. A missing attribute maps to 0, which matches no value. */
async function attributeIds(): Promise<Record<(typeof CODES)[number], number>> {
  const rows = await q<{ attribute_code: string; attribute_id: number }>(
    `SELECT a.attribute_code, a.attribute_id FROM eav_attribute a
       JOIN eav_entity_type t ON t.entity_type_id = a.entity_type_id
      WHERE t.entity_type_code = 'catalog_product' AND a.attribute_code IN (?)`,
    [CODES as unknown as string[]],
  );
  const found = new Map(rows.map((r) => [r.attribute_code, Number(r.attribute_id)]));
  return Object.fromEntries(CODES.map((c) => [c, found.get(c) ?? 0])) as Record<(typeof CODES)[number], number>;
}

// Shared FROM clause. Parameters in order: name, status, price, duration, software, level attribute ids.
export const FROM = `
  FROM catalog_product_entity pe
  LEFT JOIN catalog_product_entity_varchar pn  ON pn.entity_id = pe.entity_id  AND pn.attribute_id  = ? AND pn.store_id = 0
  LEFT JOIN catalog_product_entity_int     psi ON psi.entity_id = pe.entity_id AND psi.attribute_id = ? AND psi.store_id = 0
  LEFT JOIN catalog_product_entity_decimal pp  ON pp.entity_id = pe.entity_id  AND pp.attribute_id  = ? AND pp.store_id = 0
  LEFT JOIN catalog_product_entity_decimal pd  ON pd.entity_id = pe.entity_id  AND pd.attribute_id  = ? AND pd.store_id = 0
  LEFT JOIN catalog_product_entity_int     swi ON swi.entity_id = pe.entity_id AND swi.attribute_id = ? AND swi.store_id = 0
  LEFT JOIN eav_attribute_option_value     swo ON swo.option_id = swi.value    AND swo.store_id = 0
  LEFT JOIN catalog_product_entity_int     lvi ON lvi.entity_id = pe.entity_id AND lvi.attribute_id = ? AND lvi.store_id = 0
  LEFT JOIN eav_attribute_option_value     lvo ON lvo.option_id = lvi.value    AND lvo.store_id = 0`;

export async function listCourses(opts: { q?: string; status?: string; page?: number }): Promise<CourseList> {
  const ids = await attributeIds();
  const term = (opts.q ?? "").trim();
  const conditions = ["pe.entity_type_id = (SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'catalog_product')"];
  const params: (string | number)[] = [ids.name, ids.status, ids.price, ids.duration, ids.software, ids.level];
  if (term) {
    conditions.push("(pe.sku LIKE ? OR pn.value LIKE ?)");
    params.push(`%${escapeLike(term)}%`, `%${escapeLike(term)}%`);
  }
  if (opts.status === "enabled") { conditions.push("psi.value = 1"); }
  if (opts.status === "disabled") { conditions.push("psi.value = 2"); }
  const where = `WHERE ${conditions.join(" AND ")}`;

  const [countRow] = await q<{ n: number }>(`SELECT COUNT(*) AS n ${FROM} ${where}`, params);
  const total = Number(countRow?.n ?? 0);
  const pages = Math.max(1, Math.ceil(total / COURSE_PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1)), pages);

  const rows = await q<{
    id: number; sku: string; name: string | null; status_value: number | null; price: string | null;
    duration: string | null; software: string | null; level: string | null;
  }>(
    `SELECT pe.entity_id AS id, pe.sku, pn.value AS name, psi.value AS status_value,
            pp.value AS price, pd.value AS duration, swo.value AS software, lvo.value AS level
     ${FROM} ${where}
     ORDER BY pe.entity_id DESC
     LIMIT ? OFFSET ?`,
    [...params, COURSE_PAGE_SIZE, (page - 1) * COURSE_PAGE_SIZE],
  );

  return {
    page, pages, total,
    rows: rows.map((r) => ({
      id: Number(r.id),
      sku: r.sku ?? "",
      name: r.name ?? "",
      status: Number(r.status_value) === 1 ? "Enabled" : "Disabled",
      type: r.software ?? "",
      level: r.level ?? "",
      duration: Number(r.duration ?? 0),
      price: Number(r.price ?? 0),
    })),
  };
}

/**
 * Enable (status 1) or disable (status 2) a course. Writes only the store-0 status value.
 * GUARD: Magento's own product save also refreshes the indexes, the flat catalogue and the slug / search
 * observers, which this direct write does not. So it stays off unless COURSE_WRITES=1 is set, and
 * it must not be switched on for a live site until those side effects are handled.
 */
export async function setCourseStatus(id: number, enabled: boolean): Promise<{ status: "Enabled" | "Disabled" }> {
  assertWritesOn();
  const [attr] = await q<{ attribute_id: number }>(
    `SELECT a.attribute_id FROM eav_attribute a JOIN eav_entity_type t ON t.entity_type_id = a.entity_type_id
      WHERE t.entity_type_code = 'catalog_product' AND a.attribute_code = 'status'`);
  if (!attr) throw new UserError(503, "The course status is not set up on this database.");
  const [product] = await q<{ entity_id: number; entity_type_id: number; psi: number | null }>(
    `SELECT pe.entity_id, pe.entity_type_id, psi.value AS psi
       FROM catalog_product_entity pe
       LEFT JOIN catalog_product_entity_int psi ON psi.entity_id = pe.entity_id AND psi.attribute_id = ? AND psi.store_id = 0
      WHERE pe.entity_id = ?`, [attr.attribute_id, id]);
  if (!product) throw new UserError(404, "Course not found.");
  const target = enabled ? 1 : 2;
  if (Number(product.psi) === target) {
    throw new UserError(400, `That course is already ${enabled ? "enabled" : "disabled"}.`);
  }
  await q(
    `INSERT INTO catalog_product_entity_int (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)
     ON DUPLICATE KEY UPDATE value = VALUES(value)`,
    [product.entity_type_id, attr.attribute_id, id, target]);
  await q("UPDATE catalog_product_entity SET updated_at = NOW() WHERE entity_id = ?", [id]);
  return { status: enabled ? "Enabled" : "Disabled" };
}

/** Course writes go straight to the Magento EAV tables, which skips Magento's save side effects (indexes, flat
 *  catalogue, URL rewrites). So every course write stays off unless COURSE_WRITES=1 is set. See setCourseStatus. */
export function assertWritesOn(): void {
  if (process.env.COURSE_WRITES !== "1") {
    throw new UserError(503, "Course changes are not switched on for this database yet.");
  }
}

async function catalogAttribute(code: string): Promise<{ attribute_id: number; backend_type: string } | null> {
  const [row] = await q<{ attribute_id: number; backend_type: string }>(
    `SELECT a.attribute_id, a.backend_type FROM eav_attribute a JOIN eav_entity_type t ON t.entity_type_id = a.entity_type_id
      WHERE t.entity_type_code = 'catalog_product' AND a.attribute_code = ?`, [code]);
  return row ?? null;
}

export type CourseLevelOption = { id: number; label: string };
export type CourseDetail = {
  id: number; sku: string; name: string; status: "Enabled" | "Disabled";
  price: number; duration: number; levelId: number | null; levelOptions: CourseLevelOption[];
};

export async function levelOptions(): Promise<CourseLevelOption[]> {
  const attr = await catalogAttribute("level");
  if (!attr) return [];
  const rows = await q<{ option_id: number; value: string }>(
    `SELECT o.option_id, COALESCE(v.value, '') AS value
       FROM eav_attribute_option o
       LEFT JOIN eav_attribute_option_value v ON v.option_id = o.option_id AND v.store_id = 0
      WHERE o.attribute_id = ? ORDER BY o.sort_order, o.option_id`, [attr.attribute_id]);
  return rows.map((r) => ({ id: Number(r.option_id), label: r.value }));
}

/** One course for the editor. Returns null when the id is not a catalogue product. */
export async function getCourse(id: number): Promise<CourseDetail | null> {
  const ids = await attributeIds();
  const [row] = await q<{
    id: number; sku: string; name: string | null; status_value: number | null; price: string | null; duration: string | null; level_value: number | null;
  }>(
    `SELECT pe.entity_id AS id, pe.sku, pn.value AS name, psi.value AS status_value,
            pp.value AS price, pd.value AS duration, lvi.value AS level_value
     ${FROM}
     WHERE pe.entity_id = ? AND pe.entity_type_id = (SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'catalog_product')`,
    [ids.name, ids.status, ids.price, ids.duration, ids.software, ids.level, id]);
  if (!row) return null;
  return {
    id: Number(row.id), sku: row.sku ?? "", name: row.name ?? "",
    status: Number(row.status_value) === 1 ? "Enabled" : "Disabled",
    price: Number(row.price ?? 0), duration: Number(row.duration ?? 0),
    levelId: row.level_value === null ? null : Number(row.level_value),
    levelOptions: await levelOptions(),
  };
}

export type CourseOverviewInput = { name: string; price: number; duration: number; levelId: number | null };

/** Save the Overview fields. The course code is never changed here: classes and the TMS link by it. */
export async function updateCourseOverview(id: number, input: CourseOverviewInput): Promise<CourseDetail> {
  assertWritesOn();
  const name = String(input.name ?? "").trim();
  if (name === "" || name.length > 255) throw new UserError(400, "Enter a course title of up to 255 characters.");
  if (!Number.isFinite(input.price) || input.price < 0 || input.price > 10_000_000) throw new UserError(400, "Enter a price of 0 or more.");
  if (!Number.isFinite(input.duration) || input.duration < 0 || input.duration > 1000) throw new UserError(400, "Enter a duration of 0 to 1000 hours.");
  const current = await getCourse(id);
  if (!current) throw new UserError(404, "Course not found.");
  const levels = await levelOptions();
  if (input.levelId !== null && !levels.some((l) => l.id === input.levelId)) throw new UserError(400, "Choose a level from the list.");

  const typeRows = await q<{ entity_type_id: number }>("SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'catalog_product'");
  const typeId = typeRows[0].entity_type_id;
  const put = async (code: string, value: string | number | null, table: "varchar" | "int" | "decimal") => {
    const attr = await catalogAttribute(code);
    if (!attr) throw new UserError(503, `The ${code} attribute is missing from this database.`);
    await q(
      `INSERT INTO catalog_product_entity_${table} (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)
       ON DUPLICATE KEY UPDATE value = VALUES(value)`,
      [typeId, attr.attribute_id, id, value]);
  };
  await put("name", name, "varchar");
  await put("price", input.price, "decimal");
  await put("duration", input.duration, "decimal");
  if (input.levelId !== null) await put("level", input.levelId, "int");
  await q("UPDATE catalog_product_entity SET updated_at = NOW() WHERE entity_id = ?", [id]);
  return (await getCourse(id))!;
}

// ---- Description tab ----
// The description is HTML. Its lesson outline is kept as one `<!-- LSN_DATA: [...] -->` comment (the storefront
// and LessonQuiz parse it). The editor keeps that comment exactly as stored and edits only the rest.
const LESSON_MARKER = /<!--\s*LSN_DATA:[\s\S]*?-->/;

export type CourseDescription = { body: string; hasLesson: boolean };

/** Split a stored description into the editable body and the untouched lesson marker. */
export function splitDescription(stored: string): { marker: string | null; body: string } {
  const m = LESSON_MARKER.exec(stored);
  if (!m) return { marker: null, body: stored.trim() };
  return { marker: m[0], body: stored.replace(m[0], "").trim() };
}

async function descriptionOf(id: number): Promise<string | null> {
  const attr = await catalogAttribute("description");
  if (!attr) return null;
  const [row] = await q<{ value: string | null }>(
    "SELECT value FROM catalog_product_entity_text WHERE entity_id = ? AND attribute_id = ? AND store_id = 0", [id, attr.attribute_id]);
  return row?.value ?? "";
}

export async function getDescription(id: number): Promise<CourseDescription | null> {
  const stored = await descriptionOf(id);
  if (stored === null) return null;
  const { marker, body } = splitDescription(stored);
  return { body, hasLesson: marker !== null };
}

export async function updateDescription(id: number, rawBody: string): Promise<CourseDescription> {
  assertWritesOn();
  const body = String(rawBody ?? "").trim();
  if (body.length > 60000) throw new UserError(400, "The description is too long (60,000 characters at most).");
  if (/LSN_DATA/i.test(body)) throw new UserError(400, "Remove the lesson outline text from the description. The lesson outline is kept separately.");
  const attr = await catalogAttribute("description");
  if (!attr) throw new UserError(503, "The description attribute is missing from this database.");
  const [product] = await q<{ entity_type_id: number }>("SELECT entity_type_id FROM catalog_product_entity WHERE entity_id = ?", [id]);
  if (!product) throw new UserError(404, "Course not found.");
  const stored = (await descriptionOf(id)) ?? "";
  const { marker } = splitDescription(stored);
  const value = marker ? `${marker}\n${body}` : body;
  await q(
    `INSERT INTO catalog_product_entity_text (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)
     ON DUPLICATE KEY UPDATE value = VALUES(value)`,
    [product.entity_type_id, attr.attribute_id, id, value]);
  await q("UPDATE catalog_product_entity SET updated_at = NOW() WHERE entity_id = ?", [id]);
  return { body, hasLesson: marker !== null };
}

// ---- Badges (read only) ----
// Funding badges are Magento tags (tag / tag_relation). Writing them is not ported yet: PHP's syncProductTags also
// keeps one relation per store and recounts tag_summary. Here we only show what the course carries.
export const BADGES = [
  "WSQ", "CASL", "SkillsFuture Credit", "PSEA", "UTAP", "IBF", "HRDF", "SFEC", "Absentee Payroll", "MCES", "Free AI Subscription",
] as const;
/** Courses PHP never shows badges for (CourseImage getProductBadges). */
export const HIDDEN_BADGE_SKUS = ["TGS-2020504243", "C167"];

export async function getBadges(id: number): Promise<string[] | null> {
  const [product] = await q<{ sku: string }>("SELECT sku FROM catalog_product_entity WHERE entity_id = ?", [id]);
  if (!product) return null;
  if (HIDDEN_BADGE_SKUS.includes(product.sku)) return [];
  const rows = await q<{ name: string }>(
    `SELECT DISTINCT t.name FROM tag t
       JOIN tag_relation r ON r.tag_id = t.tag_id
      WHERE r.product_id = ? AND t.status = 1 AND t.name IN (?)`,
    [id, [...BADGES]]);
  const have = new Set(rows.map((r) => r.name));
  return BADGES.filter((b) => have.has(b));
}

// ---- Badges (write) ----
// Ports CourseImage Helper syncProductTags: diff-based, one tag_relation per store the course is on, and a recount
// of tag_summary for every canonical tag. Writes go to the Magento tables directly, so they stay behind COURSE_WRITES.
// PHP also busts the product's cache entry; that is NOT done here, so storefront chips can lag until the cache is cleared.
export const WSQ_REQUIRED = ["SkillsFuture Credit", "SFEC", "PSEA"] as const;

export async function setBadges(id: number, requested: string[]): Promise<{ badges: string[] }> {
  assertWritesOn();
  const unknown = requested.filter((b) => !(BADGES as readonly string[]).includes(b));
  if (unknown.length) throw new UserError(400, `Unknown badge: ${unknown[0]}.`);
  const desired = BADGES.filter((b) => requested.includes(b));

  const course = await getCourse(id);
  if (!course) throw new UserError(404, "Course not found.");
  // Rule (CLAUDE.md, user rule 2026-11-20): every enabled TGS- course with the WSQ or CASL badge (not IBF) keeps
  // SkillsFuture Credit, SFEC and PSEA. Removing one needs a named-course exception, which is not built yet.
  const fundedRule = course.sku.startsWith("TGS-") && course.status === "Enabled"
    && (desired.includes("WSQ") || desired.includes("CASL")) && !desired.includes("IBF");
  if (fundedRule) {
    const missing = WSQ_REQUIRED.find((b) => !desired.includes(b));
    if (missing) throw new UserError(400, `${course.sku} is a WSQ or CASL course: it keeps the ${missing} badge.`);
  }

  const tags = await q<{ tag_id: number; name: string }>("SELECT tag_id, name FROM tag WHERE name IN (?) AND status = 1", [[...BADGES]]);
  const idByName = new Map(tags.map((t) => [t.name, Number(t.tag_id)]));
  const notSetUp = desired.find((b) => !idByName.has(b));
  if (notSetUp) throw new UserError(503, `The ${notSetUp} badge is not set up on this database.`);

  const stores = await q<{ store_id: number }>(
    `SELECT DISTINCT s.store_id FROM catalog_product_website pw JOIN core_store s ON s.website_id = pw.website_id WHERE pw.product_id = ?`, [id]);
  if (!stores.length) throw new UserError(400, "This course is not on any store, so its badges cannot be saved.");
  const storeIds = stores.map((s) => Number(s.store_id));
  const canonicalIds = [...idByName.values()];
  const desiredIds = desired.map((b) => idByName.get(b)!);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const toDelete = canonicalIds.filter((t) => !desiredIds.includes(t));
    if (toDelete.length) {
      await conn.query("DELETE FROM tag_relation WHERE product_id = ? AND tag_id IN (?) AND store_id IN (?)", [id, toDelete, storeIds]);
    }
    for (const tagId of desiredIds) {
      for (const storeId of storeIds) {
        const [[exists]] = await conn.query<any[]>(
          "SELECT COUNT(*) AS n FROM tag_relation WHERE tag_id = ? AND product_id = ? AND store_id = ?", [tagId, id, storeId]);
        if (Number(exists.n) === 0) {
          await conn.query("INSERT INTO tag_relation (tag_id, product_id, store_id, active, created_at) VALUES (?, ?, ?, 1, NOW())", [tagId, id, storeId]);
        }
      }
    }
    for (const tagId of canonicalIds) {
      for (const storeId of storeIds) {
        const [[r]] = await conn.query<any[]>(
          `SELECT COUNT(DISTINCT product_id) AS products, COUNT(*) AS uses, COUNT(DISTINCT customer_id) AS customers
             FROM tag_relation WHERE tag_id = ? AND store_id = ?`, [tagId, storeId]);
        if (Number(r.products) === 0) {
          await conn.query("DELETE FROM tag_summary WHERE tag_id = ? AND store_id = ?", [tagId, storeId]);
        } else {
          await conn.query(
            `INSERT INTO tag_summary (tag_id, store_id, products, uses, customers, popularity) VALUES (?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE products = VALUES(products), uses = VALUES(uses), customers = VALUES(customers), popularity = VALUES(popularity)`,
            [tagId, storeId, Number(r.products), Number(r.uses), Number(r.customers), Number(r.products)]);
        }
      }
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  return { badges: (await getBadges(id)) ?? [] };
}

// ---- SEO (Edit Course > SEO) ----
// Stored title = what the storefront renders (Seotitle Block Html Head formatStoredCourseTitle): the funding prefix
// and the brand are stored in meta_title. The save applies the same formatter, so a typed title cannot drift.
// Store-0 values only; PHP's per-store overrides are not edited here.

/** Pure port of Seotitle formatStoredCourseTitle + getFundingPrefixFor (admin context: all badges). */
export function formatMetaTitle(sku: string, title: string, brand: string, badges: readonly string[]): string {
  brand = brand.trim();
  const prefix = fundingPrefix(sku, brand, badges);
  if (brand === "" || (prefix === "" && /singapore/i.test(brand))) return title;
  let t = title.trim().replace(/\s*[|–-]\s*Tertiary Courses(?:\s+[A-Za-z]+)?\s*$/iu, "");
  t = t.replace(/\s*\|\s*WSQ Course\s*/gi, " ").trim();
  if (prefix !== "") t = applyPrefix(t, prefix);
  return `${t} | ${brand}`;
}

function fundingPrefix(sku: string, brand: string, badges: readonly string[]): string {
  if (/malaysia/i.test(brand)) return "HRD Corp Funded";
  if (/singapore/i.test(brand)) {
    if (badges.includes("IBF")) return "Funded up to 70% IBF";
    if (badges.includes("CASL")) return "Funded up to 70% CASL";
    if (sku.startsWith("TGS-")) return "Funded up to 70% WSQ";
  }
  return "";
}

function applyPrefix(title: string, prefix: string): string {
  if (title.toLowerCase().startsWith(prefix.toLowerCase())) return title;
  const bare = title.trimStart().replace(/^(?:funded\s+)?(?:up\s+to\s+70%\s+)?(?:WSQ|CASL|IBF(?:-STS)?)(?:\s+funded)?(?:\s*[-:]\s*|\s+)/i, "");
  return `${prefix} ${bare}`;
}

/** The store brand (general/store_information/name) for this site. Empty when not set. */
export async function storeBrand(): Promise<string> {
  const [row] = await q<{ value: string }>(
    "SELECT value FROM core_config_data WHERE path = 'general/store_information/name' ORDER BY (scope = 'default') DESC, scope_id LIMIT 1");
  return row?.value ?? "";
}

export type CourseSeo = { metaTitle: string; metaDescription: string; metaKeyword: string };
export type CourseSeoResult = CourseSeo & { warnings: string[] };

export async function getSeo(id: number): Promise<CourseSeo | null> {
  const [product] = await q<{ entity_type_id: number }>("SELECT entity_type_id FROM catalog_product_entity WHERE entity_id = ?", [id]);
  if (!product) return null;
  const values: Record<string, string> = {};
  for (const [code, table] of [["meta_title", "varchar"], ["meta_description", "varchar"], ["meta_keyword", "text"]] as const) {
    const attr = await catalogAttribute(code);
    if (!attr) { values[code] = ""; continue; }
    const [row] = await q<{ value: string | null }>(
      `SELECT value FROM catalog_product_entity_${table} WHERE entity_id = ? AND attribute_id = ? AND store_id = 0`, [id, attr.attribute_id]);
    values[code] = row?.value ?? "";
  }
  return { metaTitle: values.meta_title, metaDescription: values.meta_description, metaKeyword: values.meta_keyword };
}

/** Soft checks from .claude/rules/seo-meta.md. They warn; they never block a save. */
export function seoWarnings(sku: string, title: string, description: string): string[] {
  const out: string[] = [];
  const core = title.replace(/\s*\|.*$/, "").replace(/^(?:Funded up to 70% (?:WSQ|CASL|IBF)|HRD Corp Funded)\s+/i, "").trim();
  if (core.length > 60) out.push("The title is longer than 60 characters.");
  if (description && (description.length < 130 || description.length > 160)) out.push("The meta description should be 130 to 160 characters.");
  if (!sku.startsWith("TGS-") && /\b(wsq|skillsfuture|sfec|utap|psea|ibf|casl|funded|funding|subsidy|grant|claimable)\b/i.test(description)) {
    out.push("A non-WSQ course should not mention funding in its description.");
  }
  return out;
}

export async function updateSeo(id: number, input: { metaTitle: string; metaDescription: string; metaKeyword: string }): Promise<CourseSeoResult> {
  assertWritesOn();
  const metaTitle = String(input.metaTitle ?? "").trim();
  const metaDescription = String(input.metaDescription ?? "").trim();
  const metaKeyword = String(input.metaKeyword ?? "").trim();
  if (metaTitle.length > 255) throw new UserError(400, "The title is longer than 255 characters.");
  if (metaDescription.length > 255) throw new UserError(400, "The meta description is longer than 255 characters.");
  if (metaKeyword.length > 60000) throw new UserError(400, "The keywords are too long.");
  const course = await getCourse(id);
  if (!course) throw new UserError(404, "Course not found.");
  const badges = (await getBadges(id)) ?? [];
  const storedTitle = metaTitle === "" ? "" : formatMetaTitle(course.sku, metaTitle, await storeBrand(), badges);
  if (storedTitle.length > 255) throw new UserError(400, "The title is longer than 255 characters once the brand is added.");

  const [product] = await q<{ entity_type_id: number }>("SELECT entity_type_id FROM catalog_product_entity WHERE entity_id = ?", [id]);
  const put = async (code: string, table: "varchar" | "text", value: string) => {
    const attr = await catalogAttribute(code);
    if (!attr) throw new UserError(503, `The ${code} attribute is missing from this database.`);
    await q(
      `INSERT INTO catalog_product_entity_${table} (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)
       ON DUPLICATE KEY UPDATE value = VALUES(value)`,
      [product.entity_type_id, attr.attribute_id, id, value]);
  };
  await put("meta_title", "varchar", storedTitle);
  await put("meta_description", "varchar", metaDescription);
  await put("meta_keyword", "text", metaKeyword);
  await q("UPDATE catalog_product_entity SET updated_at = NOW() WHERE entity_id = ?", [id]);
  return { metaTitle: storedTitle, metaDescription, metaKeyword, warnings: seoWarnings(course.sku, storedTitle, metaDescription) };
}

// ---- Lesson (Edit Course > Lesson Details) ----
// The Lesson is the JSON in the LSN_DATA marker at the top of the description (see LessonQuiz Helper lessonTopics):
// [{title, subsecs: [{title, links: [{type, title, url, qid}]}]}]. Asset types: web | doc | act (URL links),
// yt (video), qz (quiz; only its qid is kept here, its questions are edited in the PHP Lesson builder).
export type LessonLink = { type: "web" | "doc" | "act" | "yt" | "qz"; title?: string; url?: string; qid?: number };
export type LessonSub = { title: string; links: LessonLink[] };
export type LessonTopic = { title: string; subsecs: LessonSub[] };
export type LessonState = { topics: LessonTopic[]; legacy: boolean };

const LESSON_JSON = /<!--\s*LSN_DATA:\s*(\[[\s\S]*?\])\s*-->/;
const LINK_TYPES = ["web", "doc", "act", "yt", "qz"] as const;
const LEGACY_OUTLINE = /<strong>\s*(?:LU|Lesson|Topic|Module)\s*\d+|<h3[^>]*>/i;

export function readLesson(description: string): LessonState {
  const m = LESSON_JSON.exec(description);
  if (!m) return { topics: [], legacy: LEGACY_OUTLINE.test(description) };
  let decoded: unknown;
  try { decoded = JSON.parse(m[1]); } catch { return { topics: [], legacy: true }; }
  const topics: LessonTopic[] = [];
  for (const t of Array.isArray(decoded) ? decoded : []) {
    if (!t || typeof t !== "object") continue;
    const subs = Array.isArray((t as any).subsecs) ? (t as any).subsecs : [];
    topics.push({
      title: String((t as any).title ?? ""),
      subsecs: subs.filter((s: unknown) => s && typeof s === "object").map((s: any) => ({
        title: String(s.title ?? ""),
        links: (Array.isArray(s.links) ? s.links : []).filter((l: unknown) => l && typeof l === "object").map((l: any): LessonLink =>
          l.type === "qz" ? { type: "qz", qid: Number(l.qid) || 0, title: String(l.title ?? "") }
            : { type: l.type, title: String(l.title ?? ""), url: String(l.url ?? "") }),
      })),
    });
  }
  return { topics, legacy: false };
}

export async function getLesson(id: number): Promise<LessonState | null> {
  if (!(await catalogAttribute("description"))) throw new UserError(503, "The description attribute is missing from this database.");
  const stored = await descriptionOf(id);
  if (stored === null) return null;
  return readLesson(stored) ;
}

function checkText(value: unknown, what: string, max: number, required: boolean): string {
  const s = String(value ?? "").trim();
  if (required && s === "") throw new UserError(400, `Every ${what} needs a title.`);
  if (s.length > max) throw new UserError(400, `A ${what} title is longer than ${max} characters.`);
  if (/<!--|-->|LSN_DATA/i.test(s)) throw new UserError(400, `A ${what} title cannot contain comment markers.`);
  return s;
}

export function checkLesson(topics: unknown): LessonTopic[] {
  if (!Array.isArray(topics)) throw new UserError(400, "The lesson must be a list of topics.");
  if (topics.length > 50) throw new UserError(400, "A lesson can have at most 50 topics.");
  return topics.map((t: any) => {
    const subs = Array.isArray(t?.subsecs) ? t.subsecs : [];
    if (subs.length > 50) throw new UserError(400, "A topic can have at most 50 sub topics.");
    return {
      title: checkText(t?.title, "topic", 200, true),
      subsecs: subs.map((s: any) => {
        const links = Array.isArray(s?.links) ? s.links : [];
        if (links.length > 50) throw new UserError(400, "A sub topic can have at most 50 links.");
        return {
          title: checkText(s?.title, "sub topic", 200, true),
          links: links.map((l: any): LessonLink => {
            const type = LINK_TYPES.find((x) => x === l?.type);
            if (!type) throw new UserError(400, "Choose a link type: Web, Document, Activity, YouTube or Quiz.");
            if (type === "qz") {
              const qid = Number(l.qid);
              if (!Number.isInteger(qid) || qid <= 0) throw new UserError(400, "A quiz link must keep its quiz.");
              return { type, qid, title: checkText(l.title ?? "", "quiz", 200, false) };
            }
            const url = String(l.url ?? "").trim();
            if (!/^https?:\/\/\S+$/i.test(url) || url.length > 2000 || /-->|<!--/.test(url)) {
              throw new UserError(400, "Each link needs a full web address starting with http:// or https://.");
            }
            return { type, title: checkText(l.title, "link", 200, true), url };
          }),
        };
      }),
    };
  });
}

export async function updateLesson(id: number, topicsInput: unknown): Promise<LessonState> {
  assertWritesOn();
  if (!(await catalogAttribute("description"))) throw new UserError(503, "The description attribute is missing from this database.");
  const [course] = await q<{ entity_type_id: number }>("SELECT entity_type_id FROM catalog_product_entity WHERE entity_id = ?", [id]);
  if (!course) throw new UserError(404, "Course not found.");
  // A course with no description row yet starts from an empty description (descriptionOf returns "" for it).
  const stored = (await descriptionOf(id)) ?? "";
  const current = readLesson(stored);
  if (current.legacy) {
    throw new UserError(409, "This course has its outline in the older format. Edit it in the PHP Lesson builder first.");
  }
  const topics = checkLesson(topicsInput);
  const ownQuizzes = await quizIdsOf(id);
  for (const t of topics) for (const s of t.subsecs) for (const l of s.links) {
    if (l.type === "qz" && !ownQuizzes.has(l.qid!)) throw new UserError(400, `Quiz ${l.qid} is not in this course.`);
  }
  const { body } = splitDescription(stored);
  const json = JSON.stringify(topics);
  const value = topics.length ? `<!-- LSN_DATA: ${json} -->\n${body}` : body;
  const attr = await catalogAttribute("description");
  if (!attr) throw new UserError(503, "The description attribute is missing from this database.");
  await q(
    `INSERT INTO catalog_product_entity_text (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)
     ON DUPLICATE KEY UPDATE value = VALUES(value)`,
    [course.entity_type_id, attr.attribute_id, id, value]);
  await q("UPDATE catalog_product_entity SET updated_at = NOW() WHERE entity_id = ?", [id]);
  return { topics, legacy: false };
}
