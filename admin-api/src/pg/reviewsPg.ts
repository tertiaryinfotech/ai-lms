// PostgreSQL port of the Featured Reviews list (src/reviews.ts). The paging, the approval flag and the score rule are the
// MySQL module's; only the SQL differs (to_char for the date, the AVG cast, the name lookup).

import { pq } from "../pgdb.js";
import { FEATURED_PAGE_SIZE, REVIEW_STATUS_APPROVED, type FeaturedReviewList } from "../reviews.js";

export async function listFeaturedReviewsPg(opts: { page?: number }): Promise<FeaturedReviewList> {
  const [counts] = await pq<{ total: number; live: number }>(
    `SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN status_id = ? THEN 1 ELSE 0 END), 0) AS live FROM review WHERE is_featured = 1`,
    [REVIEW_STATUS_APPROVED]);
  const total = Number(counts?.total ?? 0);
  const live = Number(counts?.live ?? 0);
  const pages = total > 0 ? Math.ceil(total / FEATURED_PAGE_SIZE) : 1;
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1) || 1), pages);

  const rows = await pq<{ review_id: number; created_at: string; status_id: number; nickname: string | null; title: string | null;
    detail: string | null; sku: string | null; course_name: string | null; score: string | null }>(
    `SELECT r.review_id, to_char(r.created_at, 'YYYY-MM-DD') AS created_at, r.status_id,
            d.nickname, d.title, d.detail, pe.sku, pv.value AS course_name,
            (SELECT AVG(v.value) FROM rating_option_vote v WHERE v.review_id = r.review_id) AS score
       FROM review r
       INNER JOIN review_detail d ON d.review_id = r.review_id
       LEFT JOIN catalog_product_entity pe ON pe.entity_id = r.entity_pk_value
       LEFT JOIN catalog_product_entity_varchar pv ON pv.entity_id = r.entity_pk_value AND pv.store_id = 0
            AND pv.attribute_id = (
              SELECT a.attribute_id FROM eav_attribute a
                INNER JOIN eav_entity_type t ON t.entity_type_id = a.entity_type_id
               WHERE t.entity_type_code = 'catalog_product' AND a.attribute_code = 'name' LIMIT 1)
      WHERE r.is_featured = 1
      ORDER BY r.created_at DESC, r.review_id DESC
      LIMIT ? OFFSET ?`, [FEATURED_PAGE_SIZE, (page - 1) * FEATURED_PAGE_SIZE]);

  return {
    page, pages, total, live, hidden: total - live,
    rows: rows.map((r) => {
      const quote = (r.detail ?? "").trim() || (r.title ?? "");
      const score = r.score !== null ? Math.round(Number(r.score) * 10) / 10 : 5;
      return {
        id: Number(r.review_id), createdAt: r.created_at, nickname: r.nickname ?? "", course: r.course_name ?? "",
        sku: r.sku ?? "", quote, score, approved: Number(r.status_id) === REVIEW_STATUS_APPROVED,
      };
    }),
  };
}
