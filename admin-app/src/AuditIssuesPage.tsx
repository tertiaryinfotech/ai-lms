// System → Audit Issues (read only): the scanner schedule, then the audit findings, most severe first, newest first within
// a severity. Fixing, dismissing, marking findings and "Run now" are not on this screen yet.
import { useEffect, useState } from "react";
import { auditIssuesApi } from "./api";
import type { AuditIssueRowDto, AuditScannerDto } from "./api";
import { AdminListPage } from "./AdminListPage";
import type { Column } from "./AdminListPage";

function ScannerCards() {
  const [scanners, setScanners] = useState<AuditScannerDto[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    auditIssuesApi.scanners().then((r) => setScanners(r.scanners))
      .catch((err) => setError(err instanceof Error ? err.message : "The schedule could not be loaded."));
  }, []);

  return (
    <div style={{ marginBottom: 14 }}>
      <h3 className="card-title">Cron schedule</h3>
      {error && <p className="error">{error}</p>}
      <div className="row-end" style={{ gap: 14, flexWrap: "wrap" }}>
        {scanners?.map((s) => (
          <div key={s.code} style={{ minWidth: 220, border: "1px solid var(--b1, #d3dcee)", borderRadius: 8, padding: "10px 14px" }}>
            <div className="row-end" style={{ justifyContent: "space-between", gap: 10 }}>
              <strong>{s.label}</strong>
              <span className="muted small">{s.cron}</span>
            </div>
            <div className="muted small" style={{ marginTop: 6 }}>Last run: {s.lastRunAt || "—"}</div>
            <div className="muted small">Logged / fixed: {s.logged} / {s.fixed}</div>
            <div className="muted small">Status: {s.status || "—"}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

const columns: Column<AuditIssueRowDto>[] = [
  { header: "#", cell: (r) => r.id },
  { header: "Status", cell: (r) => r.statusLabel },
  { header: "Severity", cell: (r) => r.severity },
  { header: "Category", cell: (r) => r.category },
  { header: "Title", cell: (r) => r.title },
  { header: "Detail", cell: (r) => (r.detail ? <span className="muted small">{r.detail}</span> : "—") },
  { header: "Entity", cell: (r) => r.entity || "—" },
  { header: "Source", cell: (r) => r.source },
  { header: "Found", cell: (r) => r.foundAt },
  { header: "Fix note", cell: (r) => r.fixSummary || "—" },
];

export function AuditIssuesPage() {
  return (
    <>
    <ScannerCards />
    <AdminListPage<AuditIssueRowDto>
      title="Audit Issues"
      note="Findings from the scheduled scans, all statuses. Read only: fixing or dismissing a finding is not on this screen yet."
      load={(q, page, status) => auditIssuesApi.list(q, page, status)}
      columns={columns}
      searchPlaceholder="Search title, category or entity"
      nouns={["issue", "issues"]}
      filter={{
        label: "Status",
        options: [
          { value: "", label: "All" },
          { value: "open", label: "Pending" },
          { value: "fixed", label: "Resolved" },
          { value: "dismissed", label: "Dismissed" },
          { value: "wont_fix", label: "Won't fix" },
        ],
      }}
    />
    </>
  );
}
