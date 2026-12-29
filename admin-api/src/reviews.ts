// Marketing → Course Reviews → Featured Reviews (read only): the reviews flagged is_featured, as the PHP page lists them
// (newest first, 50 a page, with the count of featured reviews that are not approved, so they never reach the
// storefront). Removing a review from featured is a write and is not ported here.

import { q } from "./db.js";

export const FEATURED_PAGE_SIZE = 50;
export const REVIEW_STATUS_APPROVED = 1; // Mage_Review_Model_Review::STATUS_APPROVED

export type FeaturedReviewRow = {
  id: number; createdAt: string; nickname: string; course: string; sku: string; quote: string; score: number; approved: boolean;
};
export type FeaturedReviewList = {
  page: number; pages: number; total: number; live: number; hidden: number; rows: FeaturedReviewRow[];
};

export async function listFeaturedReviews(opts: { page?: number }): Promise<FeaturedReviewList> {
  const [counts] = await q<{ total: number; live: number }>(
    `SELECT COUNT(*) AS total, SUM(CASE WHEN status_id = ? THEN 1 ELSE 0 END) AS live FROM review WHERE is_featured = 1`,
    [REVIEW_STATUS_APPROVED]);
  const total = Number(counts?.total ?? 0);
  const live = Number(counts?.live ?? 0);
  const pages = total > 0 ? Math.ceil(total / FEATURED_PAGE_SIZE) : 1;
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1) || 1), pages);

  // The course name is the product's name attribute (store 0), looked up by entity type code, never by a fixed id.
  const rows = await q<{ review_id: number; created_at: string; status_id: number; nickname: string | null; title: string | null;
    detail: string | null; sku: string | null; course_name: string | null; score: string | null }>(
    `SELECT r.review_id, DATE_FORMAT(r.created_at, '%Y-%m-%d') AS created_at, r.status_id,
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
      // The PHP grid shows the average vote, one decimal, and 5.0 when a review has no votes.
      const score = r.score !== null ? Math.round(Number(r.score) * 10) / 10 : 5;
      return {
        id: Number(r.review_id), createdAt: r.created_at, nickname: r.nickname ?? "", course: r.course_name ?? "",
        sku: r.sku ?? "", quote, score, approved: Number(r.status_id) === REVIEW_STATUS_APPROVED,
      };
    }),
  };
}
