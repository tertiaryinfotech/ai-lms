// E-Attendance (read only): one class's sessions and the marks saved for each learner. Marking, signatures and the
// PDF / XLSX exports are not built here yet.
import { useState } from "react";
import type { FormEvent } from "react";
import { attendanceApi, certificatesApi } from "./api";
import type { AttendanceViewDto, CertificateRosterDto } from "./api";

const SOURCE_NOTE: Record<AttendanceViewDto["sessionSource"], string> = {
  handover: "Sessions from the handover link.",
  "order dates": "Sessions from the Course Date on the orders.",
  "date span": "Sessions from the class start and end dates.",
};

export function EAttendancePage() {
  const [runInput, setRunInput] = useState("");
  const [view, setView] = useState<AttendanceViewDto | null>(null);
  const [certs, setCerts] = useState<CertificateRosterDto | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function open(e: FormEvent) {
    e.preventDefault();
    const runId = Number(runInput);
    if (!Number.isInteger(runId) || runId <= 0) {
      setError("Enter the class run ID.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const [attendance, certificate] = await Promise.all([attendanceApi.view(runId), certificatesApi.roster(runId)]);
      setView(attendance);
      setCerts(certificate);
    } catch (err) {
      setView(null);
      setCerts(null);
      setError(err instanceof Error ? err.message : "The class could not be opened.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="E-Attendance">
      <h2 className="card-title">E-Attendance</h2>
      <form className="row-end" style={{ gap: 8 }} onSubmit={open}>
        <input className="input" aria-label="Class run ID" placeholder="Class run ID" inputMode="numeric"
          value={runInput} onChange={(e) => setRunInput(e.target.value)} />
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Opening…" : "Open class"}</button>
      </form>
      {error && <p className="error">{error}</p>}

      {view && (
        <>
          <p className="muted small">
            {view.run.classId} · {view.run.courseSku} {view.run.courseTitle} · {view.run.startDate} to {view.run.endDate}
            {view.run.startTime ? ` · ${view.run.startTime}-${view.run.endTime}` : ""}
          </p>
          <p className="muted small">{SOURCE_NOTE[view.sessionSource]} Read only.</p>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Learner</th><th>Email</th><th>Sessions present</th>
                  {view.sessions.map((s) => <th key={s.key}>{s.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {view.roster.map((l) => (
                  <tr key={l.email}>
                    <td>{l.name}{l.isWalkin && <span className="muted small"> (walk-in)</span>}</td>
                    <td>{l.email}</td>
                    <td>{l.sessionsPresent} of {view.sessions.length}</td>
                    {view.sessions.map((s) => {
                      const m = l.marks[s.key];
                      if (!m) return <td key={s.key} className="muted small">—</td>;
                      if (!m.present) return <td key={s.key} className="muted small">Absent{m.reason ? `: ${m.reason}` : ""}</td>;
                      return <td key={s.key}>Present{m.minutes !== null ? ` · ${m.minutes} min` : ""}</td>;
                    })}
                  </tr>
                ))}
                {view.roster.length === 0 && (
                  <tr><td colSpan={3 + view.sessions.length} className="table-empty">No learners on this class.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <h3 className="card-title" style={{ marginTop: 16 }}>Certificates</h3>
          {certs && (
            <>
              <p className="muted small">Attendance threshold {certs.thresholdPct}% of {certs.totalSessions} session(s). Read only: certificates are issued from the class page.</p>
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>Learner</th><th>Email</th><th>Phone</th><th>Sessions present</th><th>Attendance</th><th>Meets threshold</th><th>Certificate</th></tr></thead>
                  <tbody>
                    {certs.learners.map((l) => (
                      <tr key={l.email}>
                        <td>{l.name}</td>
                        <td>{l.email}</td>
                        <td>{l.phone || "—"}</td>
                        <td>{l.presentSessions}</td>
                        <td>{l.attendancePct}%</td>
                        <td>{l.meetsAttendance ? "Yes" : "No"}</td>
                        <td>{l.certStatus ? `${l.certStatus}${l.certNo ? ` · ${l.certNo}` : ""}${l.sentAt ? ` · ${l.sentAt}` : ""}` : "Not issued"}</td>
                      </tr>
                    ))}
                    {certs.learners.length === 0 && <tr><td colSpan={7} className="table-empty">No learners on this class.</td></tr>}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
