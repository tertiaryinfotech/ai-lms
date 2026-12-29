// PostgreSQL port of the Lead Generation lists (src/leads.ts) and the Hiring lists (src/hiring.ts). The kinds, the
// columns, the type split and the paging are the MySQL modules'; the SQL differs by ILIKE for the case-insensitive
// matches (MySQL's default collation is case-insensitive), to_char for the dates, and the Hiring type filters.

import { pq } from "../pgdb.js";
import { LEAD_PAGE_SIZE, LEAD_STATUSES, type LeadKind, type LeadList } from "../leads.js";
import { HIRING_PAGE_SIZE, type HiringList, type HiringType } from "../hiring.js";

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

const LEAD_TABLE: Record<LeadKind, string> = {
  general: "mmd_lead",
  corporate: "mmd_corporate_lead",
  customised: "mmd_customised_lead",
};

function columnsFor(kind: LeadKind): { topic: string; pax: string; dates: string; message: string } {
  return kind === "general"
    ? { topic: "courses_interested", pax: "''", dates: "''", message: "comment" }
    : { topic: "training_topic", pax: "num_pax", dates: "preferred_dates", message: "message" };
}

export async function listLeadsPg(kind: LeadKind, opts: { q?: string; page?: number }): Promise<LeadList> {
  const table = LEAD_TABLE[kind];
  const cols = columnsFor(kind);
  const term = (opts.q ?? "").trim();
  const where = term ? "WHERE (name ILIKE ? OR email ILIKE ? OR company ILIKE ?)" : "";
  const like = `%${escapeLike(term)}%`;
  const params: string[] = term ? [like, like, like] : [];
  const [count] = await pq<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table} ${where}`, params);
  const total = Number(count?.n ?? 0);
  const pages = total > 0 ? Math.ceil(total / LEAD_PAGE_SIZE) : 1;
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1) || 1), pages);
  const rows = await pq<{ lead_id: number; created_at: string; name: string; email: string; telephone: string; company: string;
    topic: string; pax: string; dates: string; message: string | null; status: string }>(
    `SELECT lead_id, to_char(created_at, 'YYYY-MM-DD HH24:MI') AS created_at, name, email, telephone, company,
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

const HIRING_STATUS: Record<string, string> = { new: "New", replied: "Replied", closed: "Closed" };

// The same filters as Hiringlead/Grid.php::_prepareCollection, with case-insensitive matches.
const TYPE_WHERE: Record<HiringType, string> = {
  interns: "roles ILIKE '%Intern%'",
  associate: "roles ILIKE 'Associate%'",
  hiring: "(roles NOT ILIKE '%Intern%' OR roles IS NULL) AND (roles NOT ILIKE 'Associate%' OR roles IS NULL)",
};

export async function listHiringPg(type: HiringType, opts: { q?: string; page?: number }): Promise<HiringList> {
  const term = (opts.q ?? "").trim();
  const clauses = [TYPE_WHERE[type]];
  const params: string[] = [];
  if (term) {
    clauses.push("(name ILIKE ? OR email ILIKE ?)");
    const like = `%${escapeLike(term)}%`;
    params.push(like, like);
  }
  const where = `WHERE ${clauses.join(" AND ")}`;
  const [count] = await pq<{ n: number }>(`SELECT COUNT(*) AS n FROM mmd_hiring_lead ${where}`, params);
  const total = Number(count?.n ?? 0);
  const pages = total > 0 ? Math.ceil(total / HIRING_PAGE_SIZE) : 1;
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1) || 1), pages);
  const rows = await pq<{ lead_id: number; created_at: string; name: string; email: string; telephone: string; roles: string | null;
    nationality: string | null; institution: string | null; race: string | null; gender: string | null;
    highest_qualification: string | null; marital_status: string | null; age_range: string | null; years_experience: string | null;
    expertise: string | null; linkedin: string | null; message: string | null; status: string }>(
    `SELECT lead_id, to_char(created_at, 'YYYY-MM-DD HH24:MI') AS created_at, name, email, telephone, roles, nationality,
            institution, race, gender, highest_qualification, marital_status, age_range, years_experience, expertise, linkedin,
            message, status
       FROM mmd_hiring_lead ${where}
      ORDER BY created_at DESC, lead_id DESC LIMIT ? OFFSET ?`, [...params, HIRING_PAGE_SIZE, (page - 1) * HIRING_PAGE_SIZE]);
  return {
    page, pages, total,
    rows: rows.map((r) => ({
      id: Number(r.lead_id), createdAt: r.created_at, name: r.name, email: r.email, telephone: r.telephone,
      roles: r.roles ?? "", nationality: r.nationality ?? "", institution: r.institution ?? "", race: r.race ?? "",
      gender: r.gender ?? "", qualification: r.highest_qualification ?? "", maritalStatus: r.marital_status ?? "",
      ageRange: r.age_range ?? "", yearsExperience: r.years_experience ?? "", expertise: r.expertise ?? "",
      linkedin: r.linkedin ?? "", message: r.message ?? "", status: HIRING_STATUS[r.status] ?? r.status,
    })),
  };
}
