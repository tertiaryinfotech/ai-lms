// Learner → Billing History (read only): the learner's own orders with totals. Rules and data: admin-api src/billing.ts.
import { useEffect, useState } from "react";
import { ApiError, billingApi } from "./api";
import type { BillingHistoryDto } from "./api";
import { Spinner } from "./Spinner";

const money = (value: number) => value.toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function BillingHistoryPage() {
  const [data, setData] = useState<BillingHistoryDto | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    billingApi.history()
      .then((res) => { if (live) setData(res); })
      .catch((err) => { if (live) setError(err instanceof ApiError ? err.message : "Could not load billing history."); });
    return () => { live = false; };
  }, []);

  return (
    <section>
      <div className="page-head">
        <h1 className="page-title">Billing History</h1>
      </div>

      {error && <p className="msg-error" role="alert">{error}</p>}
      {!data && !error && <Spinner />}

      <div className="kpi-row">
        <div className="kpi"><span className="kpi-label">Total Billed</span><span className="kpi-value">{money(data?.totals.billed ?? 0)}</span></div>
        <div className="kpi"><span className="kpi-label">Paid</span><span className="kpi-value">{money(data?.totals.paid ?? 0)}</span></div>
        <div className="kpi"><span className="kpi-label">Pending</span><span className="kpi-value">{money(data?.totals.pending ?? 0)}</span></div>
      </div>

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Course</th>
              <th>Code</th>
              <th>Type</th>
              <th>Invoice No.</th>
              <th>Order No.</th>
              <th>Created</th>
              <th>Status</th>
              <th className="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            {data && data.rows.length === 0 && (
              <tr><td colSpan={8} className="table-empty">No billing records found.</td></tr>
            )}
            {data?.rows.map((r, i) => (
              <tr key={`${r.orderNumber}-${i}`}>
                <td>{r.courseTitle}</td>
                <td className="muted">{r.courseCode}</td>
                <td>{r.type}</td>
                <td className="muted">{r.invoiceNumber}</td>
                <td className="tabular">{r.orderNumber}</td>
                <td className="tabular">{r.date}</td>
                <td><span className={r.isPaid ? "status status-on" : "status status-pending"}>{r.isPaid ? "Paid" : r.status || "Pending"}</span></td>
                <td className="num tabular">{money(r.grandTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
