// PostgreSQL port of the Learner Group list (src/learnerGroups.ts, read only).

import { pq } from "../pgdb.js";
import type { LearnerGroupRow } from "../learnerGroups.js";

export async function listLearnerGroupsPg(opts: { q?: string }): Promise<{ page: number; pages: number; total: number; rows: LearnerGroupRow[] }> {
  const term = (opts.q ?? "").trim();
  const where = term ? "WHERE g.customer_group_code ILIKE ?" : "";
  const params: string[] = term ? [`%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`] : [];
  const rows = await pq<{ customer_group_id: number; customer_group_code: string; members: number }>(
    `SELECT g.customer_group_id, g.customer_group_code,
            (SELECT COUNT(*) FROM customer_entity c WHERE c.group_id = g.customer_group_id) AS members
       FROM customer_group g ${where}
      ORDER BY g.customer_group_id ASC`,
    params,
  );
  return {
    page: 1,
    pages: 1,
    total: rows.length,
    rows: rows.map((r) => ({ id: Number(r.customer_group_id), code: r.customer_group_code, members: Number(r.members) })),
  };
}
