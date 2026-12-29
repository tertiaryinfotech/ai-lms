// PostgreSQL port of the read-only Audit Issues page (src/auditIssues.ts): the findings list with its status counts,
// and the three scanner cards. The labels, the paging and the 240-character detail cut are the MySQL module's; only the
// SQL differs (LIKE -> ILIKE, DATE_FORMAT -> to_char, FIELD() -> array_position). Read only.

import { pq } from "../pgdb.js";
import {
  AUDIT_PAGE_SIZE, AUDIT_SCANNERS, AUDIT_STATUS_LABELS, type AuditIssueList, type AuditScanner,
} from "../auditIssues.js";

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);
const SEVERITY_ORDER = "ARRAY['high', 'medium', 'low', 'quick_win', 'big_bet']";

export async function auditScannersPg(): Promise<AuditScanner[]> {
  const paths = AUDIT_SCANNERS.flatMap((s) => ["last_run_at", "last_run_logged", "last_run_fixed", "last_run_status"]
    .map((k) => `mmd_auditfix/scan_${s.code}/${k}`));
  const rows = await pq<{ path: string; value: string | null }>(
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

export async function listAuditIssuesPg(opts: { status?: string; q?: string; page?: number }): Promise<AuditIssueList> {
  const clauses: string[] = [];
  const params: (string | number)[] = [];
  const status = opts.status && Object.prototype.hasOwnProperty.call(AUDIT_STATUS_LABELS, opts.status) ? opts.status : "all";
  if (status !== "all") { clauses.push("status = ?"); params.push(status); }
  const term = (opts.q ?? "").trim();
  if (term) {
    clauses.push("(title ILIKE ? OR category ILIKE ? OR entity_type ILIKE ?)");
    const like = `%${escapeLike(term)}%`;
    params.push(like, like, like);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";

  const countRows = await pq<{ status: string; n: number }>("SELECT status, COUNT(*) AS n FROM mmd_audit_issues GROUP BY status", []);
  const counts: Record<string, number> = { all: 0 };
  for (const c of countRows) { counts[c.status] = Number(c.n); counts.all += Number(c.n); }

  const [count] = await pq<{ n: number }>(`SELECT COUNT(*) AS n FROM mmd_audit_issues ${where}`, params);
  const total = Number(count?.n ?? 0);
  const pages = total > 0 ? Math.ceil(total / AUDIT_PAGE_SIZE) : 1;
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1) || 1), pages);
  const rows = await pq<{ issue_id: number; status: string; severity: string; category: string; title: string; detail: string | null;
    entity_type: string | null; entity_id: number | null; source: string; found_at: string; fix_summary: string | null }>(
    `SELECT issue_id, status, severity, category, title, detail, entity_type, entity_id, source, fix_summary,
            to_char(found_at, 'YYYY-MM-DD HH24:MI') AS found_at
       FROM mmd_audit_issues ${where}
      ORDER BY COALESCE(array_position(${SEVERITY_ORDER}, severity), 0), found_at DESC, issue_id DESC
      LIMIT ? OFFSET ?`, [...params, AUDIT_PAGE_SIZE, (page - 1) * AUDIT_PAGE_SIZE]);
  return {
    page, pages, total, counts,
    rows: rows.map((r) => ({
      id: Number(r.issue_id), status: r.status, statusLabel: AUDIT_STATUS_LABELS[r.status] ?? r.status,
      severity: r.severity.replace(/_/g, " "), category: r.category, title: r.title,
      detail: (r.detail ?? "").slice(0, 240),
      entity: r.entity_type ? `${r.entity_type}${r.entity_id ? ` #${r.entity_id}` : ""}` : "",
      source: r.source, foundAt: r.found_at ?? "", fixSummary: r.fix_summary ?? "",
    })),
  };
}
