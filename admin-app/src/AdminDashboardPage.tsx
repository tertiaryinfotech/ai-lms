import { Spinner } from "./Spinner";
// Admin → Admin Dashboard (read only): class counts and learners in ongoing classes, from this site's own records.
// Trainer counts are not shown yet (they need the trainer-matching rules).
import { useEffect, useState } from "react";
import { adminDashboardApi } from "./api";
import type { AdminDashboardDto } from "./api";

export function AdminDashboardPage({ title = "Admin Dashboard" }: { title?: string }) {
  const [data, setData] = useState<AdminDashboardDto | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    adminDashboardApi.get().then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "The dashboard could not be loaded."));
  }, []);

  return (
    <section aria-label={title}>
      <h2 className="card-title">{title}</h2>
      {data ? <p className="muted small">{`Classes as at ${data.today}, from this site's own records.`}</p> : <Spinner />}
      {error && <p className="error">{error}</p>}

      <div className="row-end" style={{ gap: 14, flexWrap: "wrap", alignItems: "stretch" }}>
        <Tile label="Ongoing classes" value={data ? data.ongoing : null} />
        <Tile label="Upcoming classes" value={data ? data.upcoming : null} />
        <Tile label="Completed classes" value={data ? data.completed : null} />
        <Tile label="Learners in ongoing classes" value={data ? data.learnersOngoing : null} />
      </div>
      <p className="muted small" style={{ marginTop: 14 }}>Trainer figures are not on this screen yet.</p>
    </section>
  );
}

function Tile({ label, value }: { label: string; value: number | null }) {
  return (
    <div style={{ minWidth: 200, padding: "12px 14px", border: "1px solid var(--b1, #d3dcee)", borderRadius: 8 }}>
      <div className="muted small">{label}</div>
      <div style={{ fontSize: 26, fontWeight: 700, margin: "4px 0" }}>{value ?? "—"}</div>
    </div>
  );
}
