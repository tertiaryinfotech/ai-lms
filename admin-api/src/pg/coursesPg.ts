// Manage Courses list on PostgreSQL, read from the Advance Safe course table (as_course, sql/pg/advsafe-courses.sql).
// Same output shape as src/courses.ts listCourses (the MySQL side still reads the Tertiary catalogue).
// The Advance Safe courses have no code or price yet: sku is the storefront slug, price stays 0.

import { pq } from "../pgdb.js";
import { COURSE_PAGE_SIZE, type CourseList } from "../courses.js";

export { COURSE_PAGE_SIZE };

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`);

export async function listCourses(opts: { q?: string; status?: string; page?: number }): Promise<CourseList> {
  const term = (opts.q ?? "").trim();
  const conditions: string[] = [];
  const params: (string | number | boolean)[] = [];
  if (term) {
    conditions.push("(slug ILIKE ? OR title ILIKE ?)");
    params.push(`%${escapeLike(term)}%`, `%${escapeLike(term)}%`);
  }
  if (opts.status === "enabled") conditions.push("enabled = TRUE");
  if (opts.status === "disabled") conditions.push("enabled = FALSE");
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  const [countRow] = await pq<{ n: number }>(`SELECT COUNT(*) AS n FROM as_course ${where}`, params);
  const total = Number(countRow?.n ?? 0);
  const pages = Math.max(1, Math.ceil(total / COURSE_PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1)), pages);

  const rows = await pq<{ id: number; slug: string; title: string; category: string; duration: string; enabled: boolean }>(
    `SELECT id, slug, title, category, duration, enabled FROM as_course ${where}
     ORDER BY sort_order ASC, id ASC LIMIT ? OFFSET ?`,
    [...params, COURSE_PAGE_SIZE, (page - 1) * COURSE_PAGE_SIZE],
  );

  return {
    page, pages, total,
    rows: rows.map((r) => ({
      id: Number(r.id),
      sku: r.slug,
      name: r.title,
      status: r.enabled ? "Enabled" : "Disabled",
      type: r.category,
      level: "",
      duration: Number.parseFloat(r.duration) || 0,
      price: 0,
    })),
  };
}

// ── One course: the editor's read and save (Advance Safe course page content) ──

export const AS_CATEGORIES = ["first-aid", "fire-safety", "traffic-control", "workplace-safety", "soft-skills"] as const;

export type AdvsafeCourse = {
  id: number; slug: string; title: string; subtitle: string; category: string; duration: string; enabled: boolean;
  code: string; fee: string; excerpt: string; image: string; banner: string; overview: string;
  outcomes: string[]; outline: string[];
};

const COURSE_COLUMNS = `id, slug, title, subtitle, category, duration, enabled, code, fee, excerpt, image, banner, overview, outcomes, outline`;

function toCourse(r: Record<string, unknown>): AdvsafeCourse {
  return {
    id: Number(r.id), slug: String(r.slug), title: String(r.title), subtitle: String(r.subtitle), category: String(r.category),
    duration: String(r.duration), enabled: Boolean(r.enabled), code: String(r.code), fee: String(r.fee),
    excerpt: String(r.excerpt), image: String(r.image), banner: String(r.banner), overview: String(r.overview),
    outcomes: (r.outcomes as string[]) ?? [], outline: (r.outline as string[]) ?? [],
  };
}

/** Enabled courses for the public storefront (no login). */
export async function listPublicAdvsafeCourses(): Promise<AdvsafeCourse[]> {
  const rows = await pq<Record<string, unknown>>(`SELECT ${COURSE_COLUMNS} FROM as_course WHERE enabled = TRUE ORDER BY sort_order, id`);
  return rows.map(toCourse);
}

export async function getAdvsafeCourse(id: number): Promise<AdvsafeCourse | null> {
  const [row] = await pq<Record<string, unknown>>(`SELECT ${COURSE_COLUMNS} FROM as_course WHERE id = ?`, [id]);
  return row ? toCourse(row) : null;
}

export type AdvsafeCourseInput = Omit<AdvsafeCourse, "id" | "slug">;

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const lines = (v: unknown) => (Array.isArray(v) ? v.map((x) => text(x, 500)).filter(Boolean) : []);

/** Checks and cleans the editor's input. Errors are plain messages for the screen. */
export function checkAdvsafeCourse(input: Record<string, unknown>): AdvsafeCourseInput {
  const title = text(input.title, 200);
  if (!title) throw new Error("Title is required.");
  const category = text(input.category, 40);
  if (!(AS_CATEGORIES as readonly string[]).includes(category)) throw new Error("Choose a category.");
  return {
    title,
    subtitle: text(input.subtitle, 200),
    category,
    duration: text(input.duration, 40),
    enabled: input.enabled === true,
    code: text(input.code, 40),
    fee: text(input.fee, 20),
    excerpt: text(input.excerpt, 600),
    image: text(input.image, 300),
    banner: text(input.banner, 300),
    overview: text(input.overview, 20000),
    outcomes: lines(input.outcomes),
    outline: lines(input.outline),
  };
}

export async function updateAdvsafeCourse(id: number, input: Record<string, unknown>): Promise<AdvsafeCourse | null> {
  const c = checkAdvsafeCourse(input);
  const [row] = await pq<Record<string, unknown>>(
    `UPDATE as_course SET title = ?, subtitle = ?, category = ?, duration = ?, enabled = ?, code = ?, fee = ?, excerpt = ?,
       image = ?, banner = ?, overview = ?, outcomes = ?, outline = ?, updated_at = now()
     WHERE id = ? RETURNING ${COURSE_COLUMNS}`,
    [c.title, c.subtitle, c.category, c.duration, c.enabled, c.code, c.fee, c.excerpt, c.image, c.banner, c.overview,
     JSON.stringify(c.outcomes), JSON.stringify(c.outline), id],
  );
  return row ? toCourse(row) : null;
}
