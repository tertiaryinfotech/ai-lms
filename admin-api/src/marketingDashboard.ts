// Marketing → Marketing Dashboard (read only): the local figures of the PHP dashboard (mmd_marketing/dashboard.phtml):
// leads in the last 30 days (all sources, and by source), and blog posts published in the last 30 days.
// The newsletter tiles (subscribers, campaigns sent) need the MailerLite / Reach connection and are not read here.

import { q } from "./db.js";

export type MarketingDashboard = {
  leadsLast30d: number;
  leadsBySource: { source: string; count: number }[];
  blogsLast30d: number;
};

export async function marketingDashboard(): Promise<MarketingDashboard> {
  const [leads] = await q<{ n: number }>("SELECT COUNT(*) AS n FROM mmd_lead WHERE created_at >= (NOW() - INTERVAL 30 DAY)", []);
  const bySource = await q<{ source: string; n: number }>(
    `SELECT COALESCE(NULLIF(store_code, ''), 'admin') AS source, COUNT(*) AS n
       FROM mmd_lead WHERE created_at >= (NOW() - INTERVAL 30 DAY)
      GROUP BY source ORDER BY n DESC, source ASC`, []);
  const [blogs] = await q<{ n: number }>(
    "SELECT COUNT(*) AS n FROM mmd_blog_post WHERE status = 1 AND published_at >= (NOW() - INTERVAL 30 DAY)", []);
  return {
    leadsLast30d: Number(leads?.n ?? 0),
    leadsBySource: bySource.map((r) => ({ source: r.source, count: Number(r.n) })),
    blogsLast30d: Number(blogs?.n ?? 0),
  };
}
