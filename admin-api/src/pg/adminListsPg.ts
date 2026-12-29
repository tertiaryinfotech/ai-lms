// PostgreSQL port of the read-only admin lists (src/adminLists.ts): Reschedule Requests, Withdrawal & Refund Requests,
// CMS Pages and All Reviews. The row shapes, the paging and the NRIC masking are the MySQL module's; only the SQL differs
// (DATE_FORMAT -> to_char, LIKE -> ILIKE). Nothing here changes a request, a page or a review.

import { pq } from "../pgdb.js";
import {
  ADMIN_LIST_PAGE_SIZE, escapeLike, maskNric, paging,
  type AllReviewRow, type CmsPageRow, type Paged, type RefundRow, type RescheduleRow,
} from "../adminLists.js";

const REVIEW_STATUS: Record<number, string> = { 1: "Approved", 2: "Pending", 3: "Not approved" };

export async function listReschedulesPg(opts: { q?: string; page?: number }): Promise<Paged<RescheduleRow>> {
  const term = (opts.q ?? "").trim();
  const where = term ? "WHERE (name ILIKE ? OR email ILIKE ? OR course_code ILIKE ?)" : "";
  const like = `%${escapeLike(term)}%`;
  const params: string[] = term ? [like, like, like] : [];
  const [count] = await pq<{ n: number }>(`SELECT COUNT(*) AS n FROM mmd_reschedule_lead ${where}`, params);
  const total = Number(count?.n ?? 0);
  const { pages, page } = paging(total, opts.page ?? 1);
  const rows = await pq<{ lead_id: number; created_at: string; name: string; nric: string | null; email: string; telephone: string;
    course: string; course_code: string; course_start_date: string | null; next_course_start_date: string | null; is_wsq: number;
    status: string; lms_status: string | null; message: string | null }>(
    `SELECT lead_id, to_char(created_at, 'YYYY-MM-DD HH24:MI') AS created_at, name, nric, email, telephone, course, course_code,
            course_start_date, next_course_start_date,
            is_wsq, status, lms_status, message
       FROM mmd_reschedule_lead ${where} ORDER BY created_at DESC, lead_id DESC LIMIT ? OFFSET ?`,
    [...params, ADMIN_LIST_PAGE_SIZE, (page - 1) * ADMIN_LIST_PAGE_SIZE]);
  return {
    page, pages, total,
    rows: rows.map((r) => ({
      id: Number(r.lead_id), createdAt: r.created_at ?? "", name: r.name, nric: maskNric(r.nric), email: r.email,
      telephone: r.telephone, course: r.course, courseCode: r.course_code, courseStart: r.course_start_date ?? "",
      nextStart: r.next_course_start_date ?? "", isWsq: Number(r.is_wsq) === 1, status: r.status, lmsStatus: r.lms_status ?? "",
      message: r.message ?? "",
    })),
  };
}

export async function listRefundsPg(opts: { q?: string; page?: number }): Promise<Paged<RefundRow>> {
  const term = (opts.q ?? "").trim();
  const where = term ? "WHERE (name ILIKE ? OR email ILIKE ? OR order_ref ILIKE ?)" : "";
  const like = `%${escapeLike(term)}%`;
  const params: string[] = term ? [like, like, like] : [];
  const [count] = await pq<{ n: number }>(`SELECT COUNT(*) AS n FROM mmd_refund_lead ${where}`, params);
  const total = Number(count?.n ?? 0);
  const { pages, page } = paging(total, opts.page ?? 1);
  const rows = await pq<{ lead_id: number; created_at: string; name: string; nric: string | null; email: string; telephone: string;
    course: string; course_code: string; order_ref: string; net_amount_paid: string; skillsfuture_claimed: string;
    refund_amount: string; source: string; status: string; message: string | null }>(
    `SELECT lead_id, to_char(created_at, 'YYYY-MM-DD HH24:MI') AS created_at, name, nric, email, telephone, course, course_code,
            order_ref, net_amount_paid, skillsfuture_claimed, refund_amount, source, status, message
       FROM mmd_refund_lead ${where} ORDER BY created_at DESC, lead_id DESC LIMIT ? OFFSET ?`,
    [...params, ADMIN_LIST_PAGE_SIZE, (page - 1) * ADMIN_LIST_PAGE_SIZE]);
  return {
    page, pages, total,
    rows: rows.map((r) => ({
      id: Number(r.lead_id), createdAt: r.created_at ?? "", name: r.name, nric: maskNric(r.nric), email: r.email,
      telephone: r.telephone, course: r.course, courseCode: r.course_code, orderRef: r.order_ref,
      netPaid: Number(r.net_amount_paid), skillsfutureClaimed: Number(r.skillsfuture_claimed), refundAmount: Number(r.refund_amount),
      source: r.source, status: r.status, message: r.message ?? "",
    })),
  };
}

export async function listCmsPagesPg(opts: { q?: string; page?: number }): Promise<Paged<CmsPageRow>> {
  const term = (opts.q ?? "").trim();
  const where = term ? "WHERE (title ILIKE ? OR identifier ILIKE ?)" : "";
  const like = `%${escapeLike(term)}%`;
  const params: string[] = term ? [like, like] : [];
  const [count] = await pq<{ n: number }>(`SELECT COUNT(*) AS n FROM cms_page ${where}`, params);
  const total = Number(count?.n ?? 0);
  const { pages, page } = paging(total, opts.page ?? 1);
  const rows = await pq<{ page_id: number; title: string; identifier: string; is_active: number; update_time: string | null }>(
    `SELECT page_id, title, identifier, is_active, to_char(update_time, 'YYYY-MM-DD HH24:MI') AS update_time
       FROM cms_page ${where} ORDER BY page_id ASC LIMIT ? OFFSET ?`, [...params, ADMIN_LIST_PAGE_SIZE, (page - 1) * ADMIN_LIST_PAGE_SIZE]);
  return {
    page, pages, total,
    rows: rows.map((r) => ({
      id: Number(r.page_id), title: r.title, identifier: r.identifier, active: Number(r.is_active) === 1, updatedAt: r.update_time ?? "",
    })),
  };
}

export async function listAllReviewsPg(opts: { page?: number }): Promise<Paged<AllReviewRow>> {
  const [count] = await pq<{ n: number }>("SELECT COUNT(*) AS n FROM review");
  const total = Number(count?.n ?? 0);
  const { pages, page } = paging(total, opts.page ?? 1);
  const rows = await pq<{ review_id: number; created_at: string; status_id: number; is_featured: number; nickname: string | null;
    detail: string | null; title: string | null; sku: string | null; course_name: string | null; score: string | null }>(
    `SELECT r.review_id, to_char(r.created_at, 'YYYY-MM-DD') AS created_at, r.status_id, r.is_featured,
            d.nickname, d.detail, d.title, pe.sku, pv.value AS course_name,
            (SELECT AVG(v.value) FROM rating_option_vote v WHERE v.review_id = r.review_id) AS score
       FROM review r
       LEFT JOIN review_detail d ON d.review_id = r.review_id
       LEFT JOIN catalog_product_entity pe ON pe.entity_id = r.entity_pk_value
       LEFT JOIN catalog_product_entity_varchar pv ON pv.entity_id = r.entity_pk_value AND pv.store_id = 0
            AND pv.attribute_id = (
              SELECT a.attribute_id FROM eav_attribute a
                INNER JOIN eav_entity_type t ON t.entity_type_id = a.entity_type_id
               WHERE t.entity_type_code = 'catalog_product' AND a.attribute_code = 'name' LIMIT 1)
      ORDER BY r.created_at DESC, r.review_id DESC LIMIT ? OFFSET ?`, [ADMIN_LIST_PAGE_SIZE, (page - 1) * ADMIN_LIST_PAGE_SIZE]);
  return {
    page, pages, total,
    rows: rows.map((r) => ({
      id: Number(r.review_id), createdAt: r.created_at ?? "", nickname: r.nickname ?? "", sku: r.sku ?? "", course: r.course_name ?? "",
      status: REVIEW_STATUS[Number(r.status_id)] ?? String(r.status_id), featured: Number(r.is_featured) === 1,
      quote: (r.detail ?? "").trim() || (r.title ?? ""),
      score: r.score !== null ? Math.round(Number(r.score) * 10) / 10 : 5,
    })),
  };
}
