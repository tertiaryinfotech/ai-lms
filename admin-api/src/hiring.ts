// Marketing → Hiring (read only): Full Time Trainers, Associate Trainers and Interns, all from mmd_hiring_lead, split by the
// roles field the same way the PHP grid splits it. Rows with a blank role stay under Full Time Trainers. Nothing here
// replies to, changes or deletes an applicant. Applicants' personal details (race, gender, marital status, age range)
// are shown only to the Marketing role, as the PHP grid shows them.

import { q } from "./db.js";

export const HIRING_TYPES = ["hiring", "associate", "interns"] as const;
export type HiringType = (typeof HIRING_TYPES)[number];
export const HIRING_PAGE_SIZE = 50;
const STATUS: Record<string, string> = { new: "New", replied: "Replied", closed: "Closed" };

export type HiringRow = {
  id: number; createdAt: string; name: string; email: string; telephone: string; roles: string; nationality: string;
  institution: string; race: string; gender: string; qualification: string; maritalStatus: string; ageRange: string;
  yearsExperience: string; expertise: string; linkedin: string; message: string; status: string;
};
export type HiringList = { page: number; pages: number; total: number; rows: HiringRow[] };

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

// The same filters as Hiringlead/Grid.php::_prepareCollection.
const TYPE_WHERE: Record<HiringType, string> = {
  interns: "roles LIKE '%Intern%'",
  associate: "roles LIKE 'Associate%'",
  hiring: "(roles NOT LIKE '%Intern%' OR roles IS NULL) AND (roles NOT LIKE 'Associate%' OR roles IS NULL)",
};

export async function listHiring(type: HiringType, opts: { q?: string; page?: number }): Promise<HiringList> {
  const term = (opts.q ?? "").trim();
  const clauses = [TYPE_WHERE[type]];
  const params: string[] = [];
  if (term) {
    clauses.push("(name LIKE ? OR email LIKE ?)");
    const like = `%${escapeLike(term)}%`;
    params.push(like, like);
  }
  const where = `WHERE ${clauses.join(" AND ")}`;
  const [count] = await q<{ n: number }>(`SELECT COUNT(*) AS n FROM mmd_hiring_lead ${where}`, params);
  const total = Number(count?.n ?? 0);
  const pages = total > 0 ? Math.ceil(total / HIRING_PAGE_SIZE) : 1;
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1) || 1), pages);
  const rows = await q<{ lead_id: number; created_at: string; name: string; email: string; telephone: string; roles: string | null;
    nationality: string | null; institution: string | null; race: string | null; gender: string | null;
    highest_qualification: string | null; marital_status: string | null; age_range: string | null; years_experience: string | null;
    expertise: string | null; linkedin: string | null; message: string | null; status: string }>(
    `SELECT lead_id, DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') AS created_at, name, email, telephone, roles, nationality,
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
      linkedin: r.linkedin ?? "", message: r.message ?? "", status: STATUS[r.status] ?? r.status,
    })),
  };
}
