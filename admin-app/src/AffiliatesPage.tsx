// Marketing → Affiliate Marketing (read only). Affiliates are not switched on or off, and nothing is paid, from this page.
import { useEffect, useState } from "react";
import { affiliatesApi } from "./api";
import type { AffiliateRowDto } from "./api";

export function AffiliatesPage() {
  const [rows, setRows] = useState<AffiliateRowDto[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    affiliatesApi.list().then((r) => setRows(r.rows))
      .catch((err) => setError(err instanceof Error ? err.message : "The list could not be loaded."));
  }, []);

  return (
    <section aria-label="Affiliate Marketing">
      <h2 className="card-title">Affiliate Marketing</h2>
      <p className="muted small">Read only. Affiliates are not switched on or off, and no payouts are made, from this page.</p>
      {error && <p className="error">{error}</p>}

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Affiliate</th><th>Code</th><th>Email</th><th>Phone</th><th>Active</th><th>Tracking link</th>
              <th>Clicks</th><th>Commission</th><th>Referrals</th><th>Attended</th><th>Payable</th><th>Paid</th>
            </tr>
          </thead>
          <tbody>
            {rows?.map((r) => (
              <tr key={r.id}>
                <td>{r.name}</td><td>{r.code}</td><td>{r.email}</td><td>{r.phone}</td><td>{r.active ? "Yes" : "No"}</td>
                <td>{r.trackingPath}</td><td>{r.clicks}</td><td>{r.commission.toFixed(2)}</td><td>{r.referrals}</td>
                <td>{r.attended}</td><td>{r.payable.toFixed(2)}</td><td>{r.paid.toFixed(2)}</td>
              </tr>
            ))}
            {rows && rows.length === 0 && <tr><td colSpan={12} className="table-empty">No affiliates yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
