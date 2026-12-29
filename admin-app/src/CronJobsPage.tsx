// System → Cron Jobs (read only): the heartbeat, the configured jobs, the latest 100 runs and the marketing pipeline log
// tail, as the PHP monitor shows them.
import { useEffect, useState } from "react";
import { cronJobsApi } from "./api";
import type { ConfiguredJobsDto, CronStatusDto } from "./api";

export function CronJobsPage() {
  const [data, setData] = useState<CronStatusDto | null>(null);
  const [jobs, setJobs] = useState<ConfiguredJobsDto | null>(null);
  const [marketingLog, setMarketingLog] = useState<{ found: boolean; lines: string[] } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    cronJobsApi.get().then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "The cron status could not be loaded."));
    cronJobsApi.configured().then(setJobs)
      .catch((err) => setError(err instanceof Error ? err.message : "The configured jobs could not be loaded."));
    cronJobsApi.marketingLog().then(setMarketingLog)
      .catch((err) => setError(err instanceof Error ? err.message : "The marketing log could not be loaded."));
  }, []);

  return (
    <section aria-label="Cron Jobs">
      <h2 className="card-title">Cron Jobs</h2>
      <p className="muted small">Heartbeat, configured jobs and the latest runs. Read only: nothing here runs or clears a job.</p>
      {error && <p className="error">{error}</p>}

      {data && (
        <div className="row-end" style={{ gap: 14, flexWrap: "wrap", margin: "10px 0" }}>
          <span>Last run: <strong>{data.lastExecutedAt || "never"}</strong></span>
          <span>Overdue pending (over 30 min): <strong>{data.overduePending}</strong></span>
          <span>Errors (last 24 h): <strong>{data.errorsLastDay}</strong></span>
        </div>
      )}

      <h3 className="card-title" style={{ marginTop: 14 }}>Configured jobs{jobs ? ` (${jobs.jobs.length})` : ""}</h3>
      {jobs && !jobs.configFound && (
        <p className="muted small">The module code folder was not found on this server, so the configured jobs cannot be listed.</p>
      )}
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Job</th><th>Schedule</th><th>Runs</th><th>Last run</th><th>Status</th><th>Last message</th></tr></thead>
          <tbody>
            {jobs?.jobs.map((j) => (
              <tr key={j.code}>
                <td>{j.code}</td><td className="muted">{j.schedule}</td><td className="muted">{j.runModel}</td>
                <td>{j.lastRunAt || "—"}</td><td>{j.lastStatus || "Never ran"}</td>
                <td className="muted" style={{ whiteSpace: "pre-wrap" }}>{j.lastMessage || "—"}</td>
              </tr>
            ))}
            {jobs && jobs.jobs.length === 0 && (
              <tr><td colSpan={6} className="table-empty">No cron jobs configured.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <h3 className="card-title" style={{ marginTop: 18 }}>Latest runs</h3>
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Job</th><th>Status</th><th>Scheduled</th><th>Started</th><th>Finished</th><th>Messages</th></tr></thead>
          <tbody>
            {data?.runs.map((r) => (
              <tr key={r.id}>
                <td>{r.jobCode}</td><td>{r.status}</td><td>{r.scheduledAt || "—"}</td>
                <td>{r.executedAt || "—"}</td><td>{r.finishedAt || "—"}</td>
                <td className="muted" style={{ whiteSpace: "pre-wrap" }}>{r.messages || "—"}</td>
              </tr>
            ))}
            {data && data.runs.length === 0 && (
              <tr><td colSpan={6} className="table-empty">No cron runs recorded.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {marketingLog && (
        <>
          <h3 className="card-title" style={{ marginTop: 18 }}>Marketing pipeline log (last 30 lines)</h3>
          {marketingLog.found ? (
            <pre className="muted small" style={{ whiteSpace: "pre-wrap", maxHeight: 320, overflow: "auto", margin: 0 }}>
              {marketingLog.lines.join("\n") || "The log is empty."}
            </pre>
          ) : (
            <p className="muted small">No marketing pipeline log was found on this server.</p>
          )}
        </>
      )}
    </section>
  );
}
