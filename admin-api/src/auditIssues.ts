// System → Audit Issues (read only): the findings in mmd_audit_issues, ordered as the PHP page orders them (severity high →
// big bet, then newest found first). The PHP page shows up to 500 rows; this reader pages them at 50. Detail text is
// cut to 240 characters, as the PHP page shows it. The scanner schedule cards are auditScanners(). Not ported: auto-fix,
// mark fixed / dismissed / won't fix, and "Run now".

import { q } from "./db.js";

export const AUDIT_PAGE_SIZE = 50;
export const AUDIT_STATUS_LABELS: Record<string, string> = {
  open: "Pending", fixed: "Resolved", dismissed: "Dismissed", wont_fix: "Won't fix",
};

export type AuditIssueRow = {
  id: number; status: string; statusLabel: string; severity: string; category: string; title: string;
  detail: string; entity: string; source: string; foundAt: string; fixSummary: string;
};
export type AuditIssueList = {
  page: number; pages: number; total: number;
  counts: Record<string, number>;          // per status, plus "all"
  rows: AuditIssueRow[];
};

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

// The three scheduled scanners and their last run, as the PHP Audit Issues page shows them (issues.phtml). The times are
// fixed in that page; the last-run figures are stored config values (mmd_auditfix/scan_<code>/...) read from the default scope.
export const AUDIT_SCANNERS = [
  { code: "seo", label: "SEO", cron: "02:00 daily" },
  { code: "security", label: "Security", cron: "03:00 daily" },
  { code: "code_review", label: "Code Review", cron: "04:00 daily" },
] as const;

export type AuditScanner = { code: string; label: string; cron: string; lastRunAt: string; logged: number; fixed: number; status: string };

export async function auditScanners(): Promise<AuditScanner[]> {
  const paths = AUDIT_SCANNERS.flatMap((s) => ["last_run_at", "last_run_logged", "last_run_fixed", "last_run_status"]
    .map((k) => `mmd_auditfix/scan_${s.code}/${k}`));
  const rows = await q<{ path: string; value: string | null }>(
    `SELECT path, value FROM core_config_data WHERE scope = 'default' AND scope_id = 0 AND path IN (${paths.map(() => "?").join(",")})`,
    paths);
  const byPath = new Map(rows.map((r) => [r.path, r.value ?? ""]));
  return AUDIT_SCANNERS.map((s) => {
    const base = `mmd_auditfix/scan_${s.code}/`;
    return {
      code: s.code, label: s.label, cron: s.cron,
      lastRunAt: (byPath.get(base + "last_run_at") ?? "").slice(0, 16),
      logged: Number(byPath.get(base + "last_run_logged") ?? 0) || 0,
      fixed: Number(byPath.get(base + "last_run_fixed") ?? 0) || 0,
      status: byPath.get(base + "last_run_status") ?? "",
    };
  });
}

export async function listAuditIssues(opts: { status?: string; q?: string; page?: number }): Promise<AuditIssueList> {
  const clauses: string[] = [];
  const params: (string | number)[] = [];
  const status = opts.status && Object.prototype.hasOwnProperty.call(AUDIT_STATUS_LABELS, opts.status) ? opts.status : "all";
  if (status !== "all") { clauses.push("status = ?"); params.push(status); }
  const term = (opts.q ?? "").trim();
  if (term) {
    clauses.push("(title LIKE ? OR category LIKE ? OR entity_type LIKE ?)");
    const like = `%${escapeLike(term)}%`;
    params.push(like, like, like);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";

  const countRows = await q<{ status: string; n: number }>("SELECT status, COUNT(*) AS n FROM mmd_audit_issues GROUP BY status", []);
  const counts: Record<string, number> = { all: 0 };
  for (const c of countRows) { counts[c.status] = Number(c.n); counts.all += Number(c.n); }

  const [count] = await q<{ n: number }>(`SELECT COUNT(*) AS n FROM mmd_audit_issues ${where}`, params);
  const total = Number(count?.n ?? 0);
  const pages = total > 0 ? Math.ceil(total / AUDIT_PAGE_SIZE) : 1;
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1) || 1), pages);
  const rows = await q<{ issue_id: number; status: string; severity: string; category: string; title: string; detail: string | null;
    entity_type: string | null; entity_id: number | null; source: string; found_at: string; fix_summary: string | null }>(
    `SELECT issue_id, status, severity, category, title, detail, entity_type, entity_id, source, fix_summary,
            DATE_FORMAT(found_at, '%Y-%m-%d %H:%i') AS found_at
       FROM mmd_audit_issues ${where}
      ORDER BY FIELD(severity, 'high', 'medium', 'low', 'quick_win', 'big_bet'), found_at DESC, issue_id DESC
      LIMIT ? OFFSET ?`, [...params, AUDIT_PAGE_SIZE, (page - 1) * AUDIT_PAGE_SIZE]);
  return {
    page, pages, total, counts,
    rows: rows.map((r) => ({
      id: Number(r.issue_id), status: r.status, statusLabel: AUDIT_STATUS_LABELS[r.status] ?? r.status,
      severity: r.severity.replace(/_/g, " "), category: r.category, title: r.title,
      detail: (r.detail ?? "").slice(0, 240),
      entity: r.entity_type ? `${r.entity_type}${r.entity_id ? ` #${r.entity_id}` : ""}` : "",
      source: r.source, foundAt: r.found_at, fixSummary: r.fix_summary ?? "",
    })),
  };
}
