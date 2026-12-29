// Learner → Certificate History (read only): the learner's classes that have an end date, with Issued / Pending.
// Rules and data: admin-api src/certificateHistory.ts. The download link appears only when the server has
// CERTIFICATE_DOWNLOAD_BASE set.
import { useEffect, useState } from "react";
import { ApiError, certificateHistoryApi } from "./api";
import type { CertificateHistoryDto } from "./api";
import { Spinner } from "./Spinner";

const fmtDate = (value: string) => {
  const d = new Date(`${value}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
};

export function CertificateHistoryPage() {
  const [data, setData] = useState<CertificateHistoryDto | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    certificateHistoryApi.list()
      .then((res) => { if (live) setData(res); })
      .catch((err) => { if (live) setError(err instanceof ApiError ? err.message : "Could not load certificates."); });
    return () => { live = false; };
  }, []);

  return (
    <section>
      <div className="page-head">
        <h1 className="page-title">Certificate History</h1>
      </div>

      {error && <p className="msg-error" role="alert">{error}</p>}
      {!data && !error && <Spinner />}

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Course</th>
              <th>Class ID</th>
              <th>Start</th>
              <th>End</th>
              <th>Status</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {data && data.rows.length === 0 && (
              <tr><td colSpan={6} className="table-empty">No certificate history yet. Certificates appear here after a course ends.</td></tr>
            )}
            {data?.rows.map((r) => (
              <tr key={r.runId}>
                <td>{r.courseTitle}</td>
                <td className="tabular">{r.classId}</td>
                <td className="tabular">{fmtDate(r.startDate)}</td>
                <td className="tabular">{fmtDate(r.endDate)}</td>
                <td><span className={r.issued ? "status status-on" : "status status-pending"}>{r.issued ? "Issued" : "Pending"}</span></td>
                <td>
                  {r.downloadUrl
                    ? <a className="btn btn-link" href={r.downloadUrl} target="_blank" rel="noopener noreferrer">Download</a>
                    : <span className="muted">—</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
