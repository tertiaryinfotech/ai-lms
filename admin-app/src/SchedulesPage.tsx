// Manage Class Schedule: All Schedules and Schedule Distribution. Both read only; suggested moves are for staff to
// apply through the template switch (not built here).
import { useEffect, useState } from "react";
import { schedulesApi } from "./api";
import type { DistributionReportDto, ScheduleListRowDto } from "./api";

export function SchedulesPage({ mode }: { mode: "all" | "distribution" }) {
  const [type, setType] = useState("");
  const [rows, setRows] = useState<ScheduleListRowDto[] | null>(null);
  const [report, setReport] = useState<DistributionReportDto | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setError("");
    const load = mode === "all"
      ? schedulesApi.list(type).then((r) => setRows(r.rows))
      : schedulesApi.distribution(type).then(setReport);
    load.catch((err) => setError(err instanceof Error ? err.message : "The schedules could not be loaded."));
  }, [mode, type]);

  const filter = (
    <select className="input select-sm" aria-label="Filter by schedule type" value={type} onChange={(e) => setType(e.target.value)}>
      <option value="">All types</option>
      <option value="wsq">WSQ</option>
      <option value="nonwsq">Non-WSQ</option>
    </select>
  );

  if (mode === "all") {
    return (
      <section aria-label="All schedules">
        <div className="row-end" style={{ gap: 8 }}>
          <h2 className="card-title">All schedules</h2>
          {filter}
        </div>
        {error && <p className="error">{error}</p>}
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr><th>Schedule</th><th>Type</th><th>Series</th><th>Status</th><th>Active courses</th><th>Disabled courses</th><th>Courses</th></tr>
            </thead>
            <tbody>
              {rows?.map((r) => (
                <tr key={r.id}>
                  <td>{r.title}</td>
                  <td>{r.scheduleTypeLabel}</td>
                  <td>{r.durationCode}</td>
                  <td>{r.isActive ? "Active" : "Disabled"}</td>
                  <td>{r.activeProducts}</td>
                  <td>{r.disabledProducts}</td>
                  <td>{r.products}</td>
                </tr>
              ))}
              {rows && rows.length === 0 && <tr><td colSpan={7} className="table-empty">No schedules found.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Schedule distribution">
      <div className="row-end" style={{ gap: 8 }}>
        <h2 className="card-title">Schedule distribution</h2>
        {filter}
      </div>
      <p className="muted small">How active courses are spread over the schedule templates, per series. Suggestions only: nothing on this page moves a course.</p>
      {error && <p className="error">{error}</p>}

      {report && (
        <>
          <div className="row-end" style={{ gap: 12, flexWrap: "wrap" }}>
            {report.series.map((s) => (
              <div key={s.letter} className="card" style={{ padding: 10, minWidth: 170 }}>
                <div className="strong">{s.label}</div>
                <div className="muted small">{s.schedules} active schedule(s), {s.courses} course(s)</div>
                <div className="muted small">{s.demand} registrations in 12 months, {s.runs} run(s) in 90 days</div>
                <div className="muted small">{s.ratio.toFixed(1)} courses per schedule</div>
              </div>
            ))}
          </div>

          <h3 className="card-title" style={{ marginTop: 16 }}>Templates</h3>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Template</th><th>Type</th><th>Status</th><th>Runs (90 days)</th><th>Courses</th><th>Registrations (12 months)</th><th>Courses on it</th></tr>
              </thead>
              <tbody>
                {report.templates.map((t) => (
                  <tr key={t.id}>
                    <td>{t.label}<div className="muted small">{t.title}</div></td>
                    <td>{t.type === "wsq" ? "WSQ" : "Non-WSQ"}</td>
                    <td>{t.isActive ? "Active" : "Disabled"}{t.isActive && !t.balanceable ? " (special slot)" : ""}</td>
                    <td>{t.runs}</td>
                    <td>{t.courses.length}</td>
                    <td>{t.demand}</td>
                    <td className="muted small">{t.courses.map((c) => c.sku).join(", ") || "None"}</td>
                  </tr>
                ))}
                {report.templates.length === 0 && <tr><td colSpan={7} className="table-empty">No schedules found.</td></tr>}
              </tbody>
            </table>
          </div>

          <h3 className="card-title" style={{ marginTop: 16 }}>Suggested moves</h3>
          {report.moves.length === 0 && <p className="muted small">The WSQ series are balanced. No move is suggested.</p>}
          {report.moves.length > 0 && (
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Series</th><th>Course</th><th>From</th><th>To</th></tr></thead>
                <tbody>
                  {report.moves.map((m, i) => (
                    <tr key={i}>
                      <td>{m.letter}</td>
                      <td>{m.course.sku} {m.course.name}</td>
                      <td>{m.from} ({m.fromCount})</td>
                      <td>{m.to} ({m.toCount})</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <h3 className="card-title" style={{ marginTop: 16 }}>Recommendations</h3>
          {report.recommendations.length === 0 && <p className="muted small">No recommendations.</p>}
          <ul>
            {report.recommendations.map((r, i) => (
              <li key={i}><span className="muted small">{r.kind}: </span>{r.text}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
