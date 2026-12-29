import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { readFileSync } from "node:fs";
import { pool, q, STORE_ID } from "./db.js";

export const classTemplate = (name: string) => readFileSync(new URL(`./snippets/admin/class-${name}.html`, import.meta.url), "utf8");
export const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{\{([A-Z_]+)\}\}/g, (match, name: string) => String(values[name] ?? match));

export const classRoles = ["admin", "training_provider"];
export const invitationRoles = [...classRoles, "developer"];
export const attendanceRoles = [...invitationRoles, "trainer"];
export const can = (staff: { roles: string[] }, roles: string[]) => staff.roles.some((role) => roles.includes(role));

export interface ClassRun extends RowDataPacket {
  run_id: number; product_id: number; class_id: string; course_sku: string; title: string;
  start_day: string | null; end_day: string | null; course_start_time: string | null; course_end_time: string | null;
  trainer_user_id: number | null; trainer_option_id: number | null;
  invitation_paused: number; invitation_replies_blocked: number; sessions_json: string | null; managed: number;
}

export const classJoin = `FROM course_runs cr
  LEFT JOIN catalog_product_entity_varchar pn ON pn.entity_id = cr.product_id AND pn.store_id = 0
    AND pn.attribute_id = (SELECT attribute_id FROM eav_attribute WHERE entity_type_id = 4 AND attribute_code = 'name')
  LEFT JOIN mmd_tms_run_link tms ON tms.run_id = cr.run_id`;
export const classSelect = `cr.*, DATE_FORMAT(cr.course_start_date, '%Y-%m-%d') start_day,
  DATE_FORMAT(cr.course_end_date, '%Y-%m-%d') end_day, COALESCE(pn.value, cr.course_sku) title,
  tms.link_id IS NOT NULL managed, tms.sessions_json`;

export async function getRun(id: number, conn?: PoolConnection) {
  const sql = `SELECT ${classSelect} ${classJoin} WHERE cr.run_id = ?`;
  const rows = conn ? (await conn.query<ClassRun[]>(sql + " FOR UPDATE", [id]))[0] : await q<ClassRun>(sql, [id]);
  return rows[0] ?? null;
}

export const onWebsite = `EXISTS (SELECT 1 FROM catalog_product_website pw JOIN core_store st
  ON st.website_id = pw.website_id WHERE st.store_id = ? AND pw.product_id = cr.product_id)`;
export { STORE_ID };

export async function transaction<T>(work: (conn: PoolConnection) => Promise<T>) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

export const success = (message: string) => ({ success: true as const, message });
export const failure = (message: string) => ({ success: false as const, message });
export const field = (body: Record<string, unknown>, name: string) => typeof body[name] === "string" ? body[name].trim() : "";
export const positiveId = (value: unknown) => /^\d{1,10}$/.test(String(value)) ? Number(value) : 0;
export const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const dayLabel = (iso: string | null) => iso && iso !== "0000-00-00"
  ? new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC", day: "2-digit", month: "short", year: "numeric" })
  : "—";

