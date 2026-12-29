// Marketing → Lead Generation (read only): General Enquiry (mmd_lead), Corporate Training (mmd_corporate_lead) and
// Customized Training (mmd_customised_lead), as the PHP grids list them. Nothing here replies to, changes or deletes a
// lead. The leads hold personal contact details, so the route is limited to the Marketing role.

import { q } from "./db.js";

export const LEAD_KINDS = ["general", "corporate", "customised"] as const;
export type LeadKind = (typeof LEAD_KINDS)[number];

const LEAD_TABLE: Record<LeadKind, string> = {
  general: "mmd_lead",
  corporate: "mmd_corporate_lead",
  customised: "mmd_customised_lead",
};

export const LEAD_PAGE_SIZE = 50;
export const LEAD_STATUSES: Record<string, string> = { new: "New", replied: "Replied", closed: "Closed" };

export type LeadRow = {
  id: number; createdAt: string; name: string; email: string; telephone: string; company: string;
  topic: string; pax: string; dates: string; message: string; status: string;
};
export type LeadList = { page: number; pages: number; total: number; rows: LeadRow[] };

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

// The general enquiry form stores the course list in courses_interested and has no pax or dates columns.
function columnsFor(kind: LeadKind): { topic: string; pax: string; dates: string; message: string } {
  return kind === "general"
    ? { topic: "courses_interested", pax: "''", dates: "''", message: "comment" }
    : { topic: "training_topic", pax: "num_pax", dates: "preferred_dates", message: "message" };
}

export async function listLeads(kind: LeadKind, opts: { q?: string; page?: number }): Promise<LeadList> {
  const table = LEAD_TABLE[kind];
  const cols = columnsFor(kind);
  const term = (opts.q ?? "").trim();
  const where = term ? "WHERE (name LIKE ? OR email LIKE ? OR company LIKE ?)" : "";
  const like = `%${escapeLike(term)}%`;
  const params: string[] = term ? [like, like, like] : [];
  const [count] = await q<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table} ${where}`, params);
  const total = Number(count?.n ?? 0);
  const pages = total > 0 ? Math.ceil(total / LEAD_PAGE_SIZE) : 1;
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1) || 1), pages);
  const rows = await q<{ lead_id: number; created_at: string; name: string; email: string; telephone: string; company: string;
    topic: string; pax: string; dates: string; message: string | null; status: string }>(
    `SELECT lead_id, DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') AS created_at, name, email, telephone, company,
            ${cols.topic} AS topic, ${cols.pax} AS pax, ${cols.dates} AS dates, ${cols.message} AS message, status
       FROM ${table} ${where}
      ORDER BY created_at DESC, lead_id DESC LIMIT ? OFFSET ?`,
    [...params, LEAD_PAGE_SIZE, (page - 1) * LEAD_PAGE_SIZE]);
  return {
    page, pages, total,
    rows: rows.map((r) => ({
      id: Number(r.lead_id), createdAt: r.created_at, name: r.name, email: r.email, telephone: r.telephone,
      company: r.company, topic: r.topic ?? "", pax: r.pax ?? "", dates: r.dates ?? "", message: r.message ?? "",
      status: LEAD_STATUSES[r.status] ?? r.status,
    })),
  };
}
