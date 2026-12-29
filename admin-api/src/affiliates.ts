// Marketing → Affiliate Marketing (read only): the affiliates and their totals, as the PHP page lists them
// (MMD_Affiliate_Helper_Data::affiliatesWithStats). Balance = attended commission not yet paid; paid = commission already
// paid out. Nothing here creates, switches on or off, or pays an affiliate.

import { q } from "./db.js";

export type AffiliateRow = {
  id: number; name: string; code: string; email: string; phone: string; active: boolean; clicks: number;
  commission: number; referrals: number; attended: number; payable: number; paid: number; trackingPath: string;
};

export async function listAffiliates(): Promise<AffiliateRow[]> {
  const rows = await q<{ affiliate_id: number; name: string; code: string; email: string; phone: string; is_active: number;
    clicks: number; commission_amount: string; referrals: number; attended: string | null; balance: string; paid: string }>(
    `SELECT a.affiliate_id, a.name, a.code, a.email, a.phone, a.is_active, a.clicks, a.commission_amount,
            COUNT(r.referral_id) AS referrals,
            SUM(r.status IN ('attended','paid')) AS attended,
            COALESCE(SUM(CASE WHEN r.status = 'attended' THEN r.commission_amount END), 0) AS balance,
            COALESCE(SUM(CASE WHEN r.status = 'paid' THEN r.commission_amount END), 0) AS paid
       FROM mmd_affiliate a
       LEFT JOIN mmd_affiliate_referral r ON r.affiliate_id = a.affiliate_id
      GROUP BY a.affiliate_id
      ORDER BY a.is_active DESC, a.created_at DESC`);
  return rows.map((r) => ({
    id: Number(r.affiliate_id), name: r.name, code: r.code, email: r.email, phone: r.phone,
    active: Number(r.is_active) === 1, clicks: Number(r.clicks), commission: Number(r.commission_amount),
    referrals: Number(r.referrals), attended: Number(r.attended ?? 0), payable: Number(r.balance), paid: Number(r.paid),
    trackingPath: `/affiliate-${r.code}`,
  }));
}
