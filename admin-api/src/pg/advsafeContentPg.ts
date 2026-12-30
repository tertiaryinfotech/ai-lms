// Advance Safe content for the admin: categories, blog posts, CMS pages and FAQs (PostgreSQL only,
// sql/pg/advsafe-content.sql). Each kind has a fixed table and set of editable columns.
import { pq } from "../pgdb.js";

export const CONTENT_KINDS = ["categories", "blog", "pages", "faqs", "classes", "registrations"] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];

type KindDef = { table: string; columns: string[]; jsonColumns: string[]; label: string; order?: string; editable?: string[] };

const DEFS: Record<ContentKind, KindDef> = {
  categories: { table: "as_category", columns: ["slug", "name", "sort_order", "enabled"], jsonColumns: [], label: "name" },
  blog: { table: "as_blog_post", columns: ["slug", "title", "post_date", "excerpt", "image", "blocks", "sort_order", "enabled"], jsonColumns: ["blocks"], label: "title" },
  pages: { table: "as_cms_page", columns: ["slug", "title", "banner", "blocks", "sort_order", "enabled"], jsonColumns: ["blocks"], label: "title" },
  faqs: { table: "as_faq", columns: ["question", "answer", "sort_order", "enabled"], jsonColumns: [], label: "question" },
  classes: { table: "as_class", columns: ["course_slug", "course_name", "dates", "assessment", "venue", "language", "fee_excl_gst", "sort_order", "enabled"], jsonColumns: ["dates", "assessment"], label: "course_name" },
  registrations: { table: "as_registration", columns: ["course_slug", "course_name", "class_dates", "sponsorship", "company_name", "company_uen", "company_existing", "contact_name", "contact_email", "contact_phone", "trainees", "status", "notes"], jsonColumns: ["trainees"], label: "contact_name", order: "created_at DESC, id DESC", editable: ["status", "notes"] },
};

export function isContentKind(v: string): v is ContentKind {
  return (CONTENT_KINDS as readonly string[]).includes(v);
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Cleans the editor's input for one kind. Throws a plain message the screen can show. */
export function checkContent(kind: ContentKind, input: Record<string, unknown>): Record<string, unknown> {
  const def = DEFS[kind];
  const out: Record<string, unknown> = {};
  const cols = def.editable ?? def.columns;
  for (const col of cols) {
    const raw = input[col];
    if (def.jsonColumns.includes(col)) {
      const parsed = typeof raw === "string" ? safeJson(raw) : raw;
      if (!Array.isArray(parsed)) throw new Error(`${col} must be a list of content blocks.`);
      out[col] = parsed;
    } else if (col === "company_existing") {
      out[col] = raw === undefined ? true : Boolean(raw);
    } else if (col === "enabled") {
      out[col] = raw === undefined ? true : Boolean(raw);
    } else if (col === "fee_excl_gst") {
      const n = raw === "" || raw === null || raw === undefined ? NaN : Number(raw);
      out[col] = Number.isFinite(n) && n >= 0 ? n : null;
    } else if (col === "sort_order") {
      const n = Number(raw);
      out[col] = Number.isFinite(n) ? Math.trunc(n) : 0;
    } else {
      out[col] = text(raw, col === "answer" || col === "excerpt" ? 5000 : 500);
    }
  }
  if (cols.includes(def.label) && !text(out[def.label], 500)) throw new Error(`${def.label} is required.`);
  if (def.columns.includes("slug") && !/^[a-z0-9-]+$/.test(String(out.slug))) {
    throw new Error("slug may only contain lowercase letters, numbers and hyphens.");
  }
  return out;
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return undefined;
  }
}

export async function listContent(kind: ContentKind): Promise<Record<string, unknown>[]> {
  const def = DEFS[kind];
  return pq<Record<string, unknown>>(`SELECT id, ${def.columns.join(", ")}, updated_at FROM ${def.table} ORDER BY ${def.order ?? "sort_order, id"}`);
}

/** One published blog post with its body, for the storefront article page. */
export async function getPublicBlogPost(slug: string): Promise<Record<string, unknown> | null> {
  if (!/^[a-z0-9-]+$/.test(slug)) return null;
  const [row] = await pq<Record<string, unknown>>(
    `SELECT slug, title, post_date, excerpt, image, blocks FROM as_blog_post WHERE slug = ? AND enabled = TRUE`, [slug]);
  return row ?? null;
}

export async function getContent(kind: ContentKind, id: number): Promise<Record<string, unknown> | null> {
  const def = DEFS[kind];
  const [row] = await pq<Record<string, unknown>>(`SELECT id, ${def.columns.join(", ")}, updated_at FROM ${def.table} WHERE id = ?`, [id]);
  return row ?? null;
}

export async function saveContent(kind: ContentKind, id: number, input: Record<string, unknown>): Promise<Record<string, unknown> | null> {
  const def = DEFS[kind];
  const c = checkContent(kind, input);
  const cols = def.editable ?? def.columns;
  const sets = cols.map((col) => `${col} = ?`).join(", ");
  const values = cols.map((col) => (def.jsonColumns.includes(col) ? JSON.stringify(c[col]) : c[col]));
  const [row] = await pq<Record<string, unknown>>(
    `UPDATE ${def.table} SET ${sets}, updated_at = now() WHERE id = ? RETURNING id, ${def.columns.join(", ")}, updated_at`,
    [...values, id],
  );
  return row ?? null;
}
