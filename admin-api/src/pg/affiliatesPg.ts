// PostgreSQL port of the Affiliate Marketing list (src/affiliates.ts). The totals, the balance and paid rules are the
// MySQL module's. The conditional counts are written as CASE (PostgreSQL does not sum booleans), and the GROUP BY lists
// every selected column, as PostgreSQL requires without relying on the primary key.

import { pq } from "../pgdb.js";
import type { AffiliateRow } from "../affiliates.js";

export async function listAffiliatesPg(): Promise<AffiliateRow[]> {
  const rows = await pq<{ affiliate_id: number; name: string; code: string; email: string; phone: string; is_active: number;
    clicks: number; commission_amount: string; referrals: number; attended: string | null; balance: string; paid: string }>(
    `SELECT a.affiliate_id, a.name, a.code, a.email, a.phone, a.is_active, a.clicks, a.commission_amount,
            COUNT(r.referral_id) AS referrals,
            SUM(CASE WHEN r.status IN ('attended', 'paid') THEN 1 ELSE 0 END) AS attended,
            COALESCE(SUM(CASE WHEN r.status = 'attended' THEN r.commission_amount END), 0) AS balance,
            COALESCE(SUM(CASE WHEN r.status = 'paid' THEN r.commission_amount END), 0) AS paid
       FROM mmd_affiliate a
       LEFT JOIN mmd_affiliate_referral r ON r.affiliate_id = a.affiliate_id
      GROUP BY a.affiliate_id, a.name, a.code, a.email, a.phone, a.is_active, a.clicks, a.commission_amount, a.created_at
      ORDER BY a.is_active DESC, a.created_at DESC`);
  return rows.map((r) => ({
    id: Number(r.affiliate_id), name: r.name, code: r.code, email: r.email, phone: r.phone,
    active: Number(r.is_active) === 1, clicks: Number(r.clicks), commission: Number(r.commission_amount),
    referrals: Number(r.referrals), attended: Number(r.attended ?? 0), payable: Number(r.balance), paid: Number(r.paid),
    trackingPath: `/affiliate-${r.code}`,
  }));
}
