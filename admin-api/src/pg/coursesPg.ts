// PostgreSQL port of the Manage Courses list (src/courses.ts listCourses). Same rules and output; the SQL differs:
// LIKE -> ILIKE (MySQL's LIKE ignores case, PostgreSQL's does not), `IN (?)` with an array -> `= ANY(?)`
// (node-pg sends an array as one PostgreSQL array, not a list of values).

import { pq } from "../pgdb.js";
import { COURSE_PAGE_SIZE, type CourseList } from "../courses.js";

export { COURSE_PAGE_SIZE };

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`);

const CODES = ["name", "status", "price", "duration", "software", "level"] as const;

/** EAV attribute ids of the catalogue attributes we show. A missing attribute maps to 0, which matches no value. */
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

// Shared FROM clause. Parameters in order: name, status, price, duration, software, level attribute ids.
const FROM = `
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
    conditions.push("(pe.sku ILIKE ? OR pn.value ILIKE ?)");
    params.push(`%${escapeLike(term)}%`, `%${escapeLike(term)}%`);
  }
  if (opts.status === "enabled") { conditions.push("psi.value = 1"); }
  if (opts.status === "disabled") { conditions.push("psi.value = 2"); }
  const where = `WHERE ${conditions.join(" AND ")}`;

  const [countRow] = await pq<{ n: number }>(`SELECT COUNT(*) AS n ${FROM} ${where}`, params);
  const total = Number(countRow?.n ?? 0);
  const pages = Math.max(1, Math.ceil(total / COURSE_PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1)), pages);

  const rows = await pq<{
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
