// Thumbs-up likes and course page views, as the PHP site records them:
// MMD_Courses_Helper_Data::likeProduct, MMD_Blog_Helper_Data::likePost (one vote per IP + user agent),
// and Mage_Reports' catalog_product_view event (report_event, guest visitor subtype).

import { createHash } from "node:crypto";
import type { ResultSetHeader } from "mysql2/promise";
import { registrationProduct } from "./catalog.js";
import { pool, q, STORE_ID } from "./db.js";

const voter = (id: number, ip: string, agent: string) => createHash("sha1").update(`${id}|${ip}|${agent}`).digest("hex");

export async function likeCourse(productId: number, ip: string, agent: string) {
  if (!(await registrationProduct(productId))) return null;
  const [vote] = await pool.execute<ResultSetHeader>(
    "INSERT IGNORE INTO mmd_product_like_vote (product_id, voter_hash, created_at) VALUES (?, ?, NOW())", [productId, voter(productId, ip, agent)],
  );
  const liked = vote.affectedRows > 0;
  if (liked) await pool.execute("INSERT INTO mmd_product_like (product_id, likes) VALUES (?, 1) ON DUPLICATE KEY UPDATE likes = likes + 1", [productId]);
  const [row] = await q<{ likes: number }>("SELECT likes FROM mmd_product_like WHERE product_id = ?", [productId]);
  return { likes: Number(row?.likes ?? 0), liked };
}

export async function likePost(postId: number, ip: string, agent: string) {
  const [post] = await q<{ post_id: number }>(
    "SELECT post_id FROM mmd_blog_post WHERE post_id = ? AND status = 1", [postId], // MMD_Blog_Model_Post::isPublished
  );
  if (!post) return null;
  const [vote] = await pool.execute<ResultSetHeader>(
    "INSERT IGNORE INTO mmd_blog_post_vote (post_id, voter_hash, rating, created_at) VALUES (?, ?, 1, NOW())", [postId, voter(postId, ip, agent)],
  );
  const liked = vote.affectedRows > 0;
  if (liked) await pool.execute("UPDATE mmd_blog_post SET likes = likes + 1 WHERE post_id = ?", [postId]);
  const [row] = await q<{ likes: number }>("SELECT likes FROM mmd_blog_post WHERE post_id = ?", [postId]);
  return { likes: Number(row?.likes ?? 0), liked };
}

/** Mage_Reports_Model_Event_Observer::catalogProductView for a guest (subject 0, subtype 1). */
export async function logCourseView(productId: number) {
  await pool.execute(
    `INSERT INTO report_event (logged_at, event_type_id, object_id, subject_id, subtype, store_id)
     SELECT UTC_TIMESTAMP(), event_type_id, ?, 0, 1, ? FROM report_event_types WHERE event_name = 'catalog_product_view'`, [productId, STORE_ID],
  );
}
