// PostgreSQL port of the course editor (src/courses.ts): the readers the editor needs, and every write
// (status, overview, description, badges, SEO, lesson outline). The writes stay behind COURSE_WRITES=1, as in MySQL.
// Rules, validation and the pure helpers are the MySQL module's (exported from there).
// SQL differences: `IN (?)` with an array -> `= ANY(?)`, `ON DUPLICATE KEY UPDATE` -> `ON CONFLICT (...) DO UPDATE`,
// NOW() -> CURRENT_TIMESTAMP, and LIKE is not used here.

import { pq, pqTx, type PgTx } from "../pgdb.js";
import { UserError } from "../users.js";
import { quizIdsOfPg } from "./quizzesPg.js";
import {
  BADGES, FROM, HIDDEN_BADGE_SKUS, WSQ_REQUIRED,
  assertWritesOn, checkLesson, formatMetaTitle, readLesson, seoWarnings, splitDescription,
  type CourseDescription, type CourseDetail, type CourseLevelOption, type CourseOverviewInput,
  type CourseSeoResult, type LessonState,
} from "../courses.js";

const CODES = ["name", "status", "price", "duration", "software", "level"] as const;

async function attributeIds(): Promise<Record<(typeof CODES)[number], number>> {
  const rows = await pq<{ attribute_code: string; attribute_id: number }>(
    `SELECT a.attribute_code, a.attribute_id FROM eav_attribute a
       JOIN eav_entity_type t ON t.entity_type_id = a.entity_type_id
      WHERE t.entity_type_code = 'catalog_product' AND a.attribute_code = ANY(?)`,
    [[...CODES]],
  );
  const found = new Map(rows.map((r) => [r.attribute_code, Number(r.attribute_id)]));
  return Object.fromEntries(CODES.map((c) => [c, found.get(c) ?? 0])) as Record<(typeof CODES)[number], number>;
}

async function catalogAttribute(code: string): Promise<{ attribute_id: number; backend_type: string } | null> {
  const [row] = await pq<{ attribute_id: number; backend_type: string }>(
    `SELECT a.attribute_id, a.backend_type FROM eav_attribute a JOIN eav_entity_type t ON t.entity_type_id = a.entity_type_id
      WHERE t.entity_type_code = 'catalog_product' AND a.attribute_code = ?`, [code]);
  return row ?? null;
}

/** Write one store-0 EAV value. The table's unique key is (entity_id, attribute_id, store_id). */
async function putEav(tx: PgTx, table: "varchar" | "int" | "decimal" | "text", typeId: number, attributeId: number, entityId: number, value: string | number) {
  await tx.q(
    `INSERT INTO catalog_product_entity_${table} (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)
     ON CONFLICT (entity_id, attribute_id, store_id) DO UPDATE SET value = EXCLUDED.value`,
    [typeId, attributeId, entityId, value],
  );
}

export async function levelOptions(): Promise<CourseLevelOption[]> {
  const attr = await catalogAttribute("level");
  if (!attr) return [];
  const rows = await pq<{ option_id: number; value: string }>(
    `SELECT o.option_id, COALESCE(v.value, '') AS value
       FROM eav_attribute_option o
       LEFT JOIN eav_attribute_option_value v ON v.option_id = o.option_id AND v.store_id = 0
      WHERE o.attribute_id = ? ORDER BY o.sort_order, o.option_id`, [attr.attribute_id]);
  return rows.map((r) => ({ id: Number(r.option_id), label: r.value }));
}

export async function getCourse(id: number): Promise<CourseDetail | null> {
  const ids = await attributeIds();
  const [row] = await pq<{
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

async function descriptionOf(id: number): Promise<string | null> {
  const attr = await catalogAttribute("description");
  if (!attr) return null;
  const [row] = await pq<{ value: string | null }>(
    "SELECT value FROM catalog_product_entity_text WHERE entity_id = ? AND attribute_id = ? AND store_id = 0", [id, attr.attribute_id]);
  return row?.value ?? "";
}

export async function getDescription(id: number): Promise<CourseDescription | null> {
  const stored = await descriptionOf(id);
  if (stored === null) return null;
  const { marker, body } = splitDescription(stored);
  return { body, hasLesson: marker !== null };
}

export async function getLesson(id: number): Promise<LessonState | null> {
  if (!(await catalogAttribute("description"))) throw new UserError(503, "The description attribute is missing from this database.");
  const stored = await descriptionOf(id);
  if (stored === null) return null;
  return readLesson(stored);
}

export async function getBadges(id: number): Promise<string[] | null> {
  const [product] = await pq<{ sku: string }>("SELECT sku FROM catalog_product_entity WHERE entity_id = ?", [id]);
  if (!product) return null;
  if (HIDDEN_BADGE_SKUS.includes(product.sku)) return [];
  const rows = await pq<{ name: string }>(
    `SELECT DISTINCT t.name FROM tag t
       JOIN tag_relation r ON r.tag_id = t.tag_id
      WHERE r.product_id = ? AND t.status = 1 AND t.name = ANY(?)`,
    [id, [...BADGES]]);
  const have = new Set(rows.map((r) => r.name));
  return BADGES.filter((b) => have.has(b));
}

export async function storeBrand(): Promise<string> {
  const [row] = await pq<{ value: string }>(
    "SELECT value FROM core_config_data WHERE path = 'general/store_information/name' ORDER BY (scope = 'default') DESC, scope_id LIMIT 1");
  return row?.value ?? "";
}

export async function setCourseStatus(id: number, enabled: boolean): Promise<{ status: "Enabled" | "Disabled" }> {
  assertWritesOn();
  const [attr] = await pq<{ attribute_id: number }>(
    `SELECT a.attribute_id FROM eav_attribute a JOIN eav_entity_type t ON t.entity_type_id = a.entity_type_id
      WHERE t.entity_type_code = 'catalog_product' AND a.attribute_code = 'status'`);
  if (!attr) throw new UserError(503, "The course status is not set up on this database.");
  return pqTx(async (tx) => {
    const [product] = await tx.q<{ entity_id: number; entity_type_id: number; psi: number | null }>(
      `SELECT pe.entity_id, pe.entity_type_id, psi.value AS psi
         FROM catalog_product_entity pe
         LEFT JOIN catalog_product_entity_int psi ON psi.entity_id = pe.entity_id AND psi.attribute_id = ? AND psi.store_id = 0
        WHERE pe.entity_id = ?`, [attr.attribute_id, id]);
    if (!product) throw new UserError(404, "Course not found.");
    const target = enabled ? 1 : 2;
    if (Number(product.psi) === target) {
      throw new UserError(400, `That course is already ${enabled ? "enabled" : "disabled"}.`);
    }
    await putEav(tx, "int", product.entity_type_id, attr.attribute_id, id, target);
    await tx.q("UPDATE catalog_product_entity SET updated_at = CURRENT_TIMESTAMP WHERE entity_id = ?", [id]);
    return { status: enabled ? "Enabled" : "Disabled" };
  });
}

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

  const [typeRow] = await pq<{ entity_type_id: number }>("SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'catalog_product'");
  const typeId = typeRow.entity_type_id;
  const attrOrFail = async (code: string) => {
    const attr = await catalogAttribute(code);
    if (!attr) throw new UserError(503, `The ${code} attribute is missing from this database.`);
    return attr.attribute_id;
  };
  const nameAttr = await attrOrFail("name");
  const priceAttr = await attrOrFail("price");
  const durationAttr = await attrOrFail("duration");
  const levelAttr = input.levelId !== null ? await attrOrFail("level") : 0;
  await pqTx(async (tx) => {
    await putEav(tx, "varchar", typeId, nameAttr, id, name);
    await putEav(tx, "decimal", typeId, priceAttr, id, input.price);
    await putEav(tx, "decimal", typeId, durationAttr, id, input.duration);
    if (input.levelId !== null) await putEav(tx, "int", typeId, levelAttr, id, input.levelId);
    await tx.q("UPDATE catalog_product_entity SET updated_at = CURRENT_TIMESTAMP WHERE entity_id = ?", [id]);
  });
  return (await getCourse(id))!;
}

export async function updateDescription(id: number, rawBody: string): Promise<CourseDescription> {
  assertWritesOn();
  const body = String(rawBody ?? "").trim();
  if (body.length > 60000) throw new UserError(400, "The description is too long (60,000 characters at most).");
  if (/LSN_DATA/i.test(body)) throw new UserError(400, "Remove the lesson outline text from the description. The lesson outline is kept separately.");
  const attr = await catalogAttribute("description");
  if (!attr) throw new UserError(503, "The description attribute is missing from this database.");
  const [product] = await pq<{ entity_type_id: number }>("SELECT entity_type_id FROM catalog_product_entity WHERE entity_id = ?", [id]);
  if (!product) throw new UserError(404, "Course not found.");
  const stored = (await descriptionOf(id)) ?? "";
  const { marker } = splitDescription(stored);
  const value = marker ? `${marker}\n${body}` : body;
  await pqTx(async (tx) => {
    await putEav(tx, "text", product.entity_type_id, attr.attribute_id, id, value);
    await tx.q("UPDATE catalog_product_entity SET updated_at = CURRENT_TIMESTAMP WHERE entity_id = ?", [id]);
  });
  return { body, hasLesson: marker !== null };
}

export async function updateLesson(id: number, topicsInput: unknown): Promise<LessonState> {
  assertWritesOn();
  if (!(await catalogAttribute("description"))) throw new UserError(503, "The description attribute is missing from this database.");
  const [course] = await pq<{ entity_type_id: number }>("SELECT entity_type_id FROM catalog_product_entity WHERE entity_id = ?", [id]);
  if (!course) throw new UserError(404, "Course not found.");
  const stored = (await descriptionOf(id)) ?? "";
  const current = readLesson(stored);
  if (current.legacy) {
    throw new UserError(409, "This course has its outline in the older format. Edit it in the PHP Lesson builder first.");
  }
  const topics = checkLesson(topicsInput);
  const ownQuizzes = await quizIdsOfPg(id);
  for (const t of topics) for (const s of t.subsecs) for (const l of s.links) {
    if (l.type === "qz" && !ownQuizzes.has(l.qid!)) throw new UserError(400, `Quiz ${l.qid} is not in this course.`);
  }
  const { body } = splitDescription(stored);
  const json = JSON.stringify(topics);
  const value = topics.length ? `<!-- LSN_DATA: ${json} -->\n${body}` : body;
  const attr = await catalogAttribute("description");
  if (!attr) throw new UserError(503, "The description attribute is missing from this database.");
  await pqTx(async (tx) => {
    await putEav(tx, "text", course.entity_type_id, attr.attribute_id, id, value);
    await tx.q("UPDATE catalog_product_entity SET updated_at = CURRENT_TIMESTAMP WHERE entity_id = ?", [id]);
  });
  return { topics, legacy: false };
}

export async function getSeo(id: number): Promise<{ metaTitle: string; metaDescription: string; metaKeyword: string } | null> {
  const [product] = await pq<{ entity_type_id: number }>("SELECT entity_type_id FROM catalog_product_entity WHERE entity_id = ?", [id]);
  if (!product) return null;
  const values: Record<string, string> = {};
  for (const [code, table] of [["meta_title", "varchar"], ["meta_description", "varchar"], ["meta_keyword", "text"]] as const) {
    const attr = await catalogAttribute(code);
    if (!attr) { values[code] = ""; continue; }
    const [row] = await pq<{ value: string | null }>(
      `SELECT value FROM catalog_product_entity_${table} WHERE entity_id = ? AND attribute_id = ? AND store_id = 0`, [id, attr.attribute_id]);
    values[code] = row?.value ?? "";
  }
  return { metaTitle: values.meta_title, metaDescription: values.meta_description, metaKeyword: values.meta_keyword };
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

  const [product] = await pq<{ entity_type_id: number }>("SELECT entity_type_id FROM catalog_product_entity WHERE entity_id = ?", [id]);
  const attrOrFail = async (code: string) => {
    const attr = await catalogAttribute(code);
    if (!attr) throw new UserError(503, `The ${code} attribute is missing from this database.`);
    return attr.attribute_id;
  };
  const titleAttr = await attrOrFail("meta_title");
  const descAttr = await attrOrFail("meta_description");
  const keywordAttr = await attrOrFail("meta_keyword");
  await pqTx(async (tx) => {
    await putEav(tx, "varchar", product.entity_type_id, titleAttr, id, storedTitle);
    await putEav(tx, "varchar", product.entity_type_id, descAttr, id, metaDescription);
    await putEav(tx, "text", product.entity_type_id, keywordAttr, id, metaKeyword);
    await tx.q("UPDATE catalog_product_entity SET updated_at = CURRENT_TIMESTAMP WHERE entity_id = ?", [id]);
  });
  return { metaTitle: storedTitle, metaDescription, metaKeyword, warnings: seoWarnings(course.sku, storedTitle, metaDescription) };
}

/** Diff-based badge write, as the MySQL setBadges (CourseImage syncProductTags). */
export async function setBadges(id: number, requested: string[]): Promise<{ badges: string[] }> {
  assertWritesOn();
  const unknown = requested.filter((b) => !(BADGES as readonly string[]).includes(b));
  if (unknown.length) throw new UserError(400, `Unknown badge: ${unknown[0]}.`);
  const desired = BADGES.filter((b) => requested.includes(b));

  const course = await getCourse(id);
  if (!course) throw new UserError(404, "Course not found.");
  const fundedRule = course.sku.startsWith("TGS-") && course.status === "Enabled"
    && (desired.includes("WSQ") || desired.includes("CASL")) && !desired.includes("IBF");
  if (fundedRule) {
    const missing = WSQ_REQUIRED.find((b) => !desired.includes(b));
    if (missing) throw new UserError(400, `${course.sku} is a WSQ or CASL course: it keeps the ${missing} badge.`);
  }

  const tags = await pq<{ tag_id: number; name: string }>("SELECT tag_id, name FROM tag WHERE name = ANY(?) AND status = 1", [[...BADGES]]);
  const idByName = new Map(tags.map((t) => [t.name, Number(t.tag_id)]));
  const notSetUp = desired.find((b) => !idByName.has(b));
  if (notSetUp) throw new UserError(503, `The ${notSetUp} badge is not set up on this database.`);

  const stores = await pq<{ store_id: number }>(
    `SELECT DISTINCT s.store_id FROM catalog_product_website pw JOIN core_store s ON s.website_id = pw.website_id WHERE pw.product_id = ?`, [id]);
  if (!stores.length) throw new UserError(400, "This course is not on any store, so its badges cannot be saved.");
  const storeIds = stores.map((s) => Number(s.store_id));
  const canonicalIds = [...idByName.values()];
  const desiredIds = desired.map((b) => idByName.get(b)!);

  await pqTx(async (tx) => {
    const toDelete = canonicalIds.filter((t) => !desiredIds.includes(t));
    if (toDelete.length) {
      await tx.q("DELETE FROM tag_relation WHERE product_id = ? AND tag_id = ANY(?) AND store_id = ANY(?)", [id, toDelete, storeIds]);
    }
    for (const tagId of desiredIds) {
      for (const storeId of storeIds) {
        const [exists] = await tx.q<{ n: number }>(
          "SELECT COUNT(*) AS n FROM tag_relation WHERE tag_id = ? AND product_id = ? AND store_id = ?", [tagId, id, storeId]);
        if (Number(exists.n) === 0) {
          await tx.q("INSERT INTO tag_relation (tag_id, product_id, store_id, active, created_at) VALUES (?, ?, ?, 1, CURRENT_TIMESTAMP)", [tagId, id, storeId]);
        }
      }
    }
    for (const tagId of canonicalIds) {
      for (const storeId of storeIds) {
        const [r] = await tx.q<{ products: number; uses: number; customers: number }>(
          `SELECT COUNT(DISTINCT product_id) AS products, COUNT(*) AS uses, COUNT(DISTINCT customer_id) AS customers
             FROM tag_relation WHERE tag_id = ? AND store_id = ?`, [tagId, storeId]);
        if (Number(r.products) === 0) {
          await tx.q("DELETE FROM tag_summary WHERE tag_id = ? AND store_id = ?", [tagId, storeId]);
        } else {
          await tx.q(
            `INSERT INTO tag_summary (tag_id, store_id, products, uses, customers, popularity) VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT (tag_id, store_id) DO UPDATE SET products = EXCLUDED.products, uses = EXCLUDED.uses,
               customers = EXCLUDED.customers, popularity = EXCLUDED.popularity`,
            [tagId, storeId, Number(r.products), Number(r.uses), Number(r.customers), Number(r.products)]);
        }
      }
    }
  });
  return { badges: (await getBadges(id)) ?? [] };
}
