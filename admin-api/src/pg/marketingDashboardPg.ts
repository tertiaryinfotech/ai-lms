// PostgreSQL port of the Marketing Dashboard figures (src/marketingDashboard.ts). Same three counts; the 30-day window is
// the interval from the current timestamp.

import { pq } from "../pgdb.js";
import type { MarketingDashboard } from "../marketingDashboard.js";

export async function marketingDashboardPg(): Promise<MarketingDashboard> {
  const [leads] = await pq<{ n: number }>("SELECT COUNT(*) AS n FROM mmd_lead WHERE created_at >= (CURRENT_TIMESTAMP - INTERVAL '30 days')", []);
  const bySource = await pq<{ source: string; n: number }>(
    `SELECT COALESCE(NULLIF(store_code, ''), 'admin') AS source, COUNT(*) AS n
       FROM mmd_lead WHERE created_at >= (CURRENT_TIMESTAMP - INTERVAL '30 days')
      GROUP BY COALESCE(NULLIF(store_code, ''), 'admin')
      ORDER BY n DESC, LOWER(COALESCE(NULLIF(store_code, ''), 'admin')) ASC, COALESCE(NULLIF(store_code, ''), 'admin') ASC`, []);
  const [blogs] = await pq<{ n: number }>(
    "SELECT COUNT(*) AS n FROM mmd_blog_post WHERE status = 1 AND published_at >= (CURRENT_TIMESTAMP - INTERVAL '30 days')", []);
  return {
    leadsLast30d: Number(leads?.n ?? 0),
    leadsBySource: bySource.map((r) => ({ source: r.source, count: Number(r.n) })),
    blogsLast30d: Number(blogs?.n ?? 0),
  };
}
