// PostgreSQL port of the Bulk AI Covers candidate list (src/bulkCovers.ts). The filter rules are the MySQL module's; the
// SQL differs by ILIKE for the case-insensitive matches (MySQL's default collation is case-insensitive).

import { pq } from "../pgdb.js";
import { COVER_PAGE_SIZE, type CoverFilter, type CoverList } from "../bulkCovers.js";

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

async function attributeIds(): Promise<{ name: number; status: number; cover: number } | null> {
  const rows = await pq<{ attribute_code: string; attribute_id: number }>(
    `SELECT a.attribute_code, a.attribute_id FROM eav_attribute a
       JOIN eav_entity_type t ON t.entity_type_id = a.entity_type_id AND t.entity_type_code = 'catalog_product'
      WHERE a.attribute_code IN ('name', 'status', 'course_image_url')`, []);
  const by = Object.fromEntries(rows.map((r) => [r.attribute_code, Number(r.attribute_id)]));
  if (by.name === undefined || by.status === undefined || by.course_image_url === undefined) return null;
  return { name: by.name, status: by.status, cover: by.course_image_url };
}

export async function listCoverCandidatesPg(f: CoverFilter): Promise<CoverList> {
  const page0 = Math.max(1, Math.floor(f.page ?? 1) || 1);
  const ids = await attributeIds();
  if (!ids) return { page: 1, pages: 1, total: 0, rows: [] };

  const clauses = [
    "pe.entity_type_id = (SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'catalog_product')",
    "COALESCE(si.value, 0) = 1",
  ];
  const params: (string | number)[] = [];
  const skuPrefix = (f.skuPrefix ?? "").trim();
  const keyword = (f.q ?? "").trim();
  if (skuPrefix !== "") {
    clauses.push("pe.sku ILIKE ?");
    params.push(`${escapeLike(skuPrefix)}%`);
  } else if (f.wsqOnly !== false) {
    clauses.push("pe.sku ILIKE 'TGS-%'");
  }
  if (keyword !== "") {
    clauses.push("(pe.sku ILIKE ? OR pn.value ILIKE ?)");
    const like = `%${escapeLike(keyword)}%`;
    params.push(like, like);
  }
  // MySQL ignores trailing spaces in comparisons, so a whitespace-only cover counts as missing: RTRIM keeps that.
  if (f.missingOnly) clauses.push("RTRIM(COALESCE(cv.value, '')) = ''");
  const join = `FROM catalog_product_entity pe
     LEFT JOIN catalog_product_entity_varchar pn ON pn.entity_id = pe.entity_id AND pn.attribute_id = ${ids.name} AND pn.store_id = 0
     LEFT JOIN catalog_product_entity_int si ON si.entity_id = pe.entity_id AND si.attribute_id = ${ids.status} AND si.store_id = 0
     LEFT JOIN catalog_product_entity_varchar cv ON cv.entity_id = pe.entity_id AND cv.attribute_id = ${ids.cover} AND cv.store_id = 0
    WHERE ${clauses.join(" AND ")}`;

  const [count] = await pq<{ n: number }>(`SELECT COUNT(*) AS n ${join}`, params);
  const total = Number(count?.n ?? 0);
  const pages = total > 0 ? Math.ceil(total / COVER_PAGE_SIZE) : 1;
  const page = Math.min(page0, pages);
  const rows = await pq<{ entity_id: number; sku: string; name: string | null; cover: string | null }>(
    `SELECT pe.entity_id, pe.sku, pn.value AS name, cv.value AS cover ${join} ORDER BY pe.sku ASC LIMIT ? OFFSET ?`,
    [...params, COVER_PAGE_SIZE, (page - 1) * COVER_PAGE_SIZE]);
  return {
    page, pages, total,
    rows: rows.map((r) => ({
      id: Number(r.entity_id), sku: r.sku, name: r.name ?? "", coverUrl: r.cover ?? "",
      hasCover: (r.cover ?? "").trim() !== "",
    })),
  };
}
