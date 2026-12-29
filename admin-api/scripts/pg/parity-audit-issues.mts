// Parity check: the Audit Issues page reads (src/auditIssues.ts, MySQL) against src/pg/auditIssuesPg.ts. The same five
// findings (IDs 880960-880964, one per severity, mixed statuses) and the scanner config values go into both databases.
// The order of the severities (high, medium, low, quick win, big bet), the status counts, paging and the scanner cards
// are compared. Removed in a finally block that also runs when seeding fails.
//   node --env-file=.env --import tsx scripts/pg/parity-audit-issues.mts
import { q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import * as my from "../../src/auditIssues.js";
import * as pgm from "../../src/pg/auditIssuesPg.js";

type Db = { name: string; run: <T = any>(sql: string, params?: unknown[]) => Promise<T[]> };
const mysql: Db = { name: "mysql", run: (sql, params) => q(sql, params) };
const postgres: Db = { name: "postgres", run: (sql, params) => pq(sql, params) };

const CONFIG: [string, string][] = [
  ["mmd_auditfix/scan_seo/last_run_at", "2026-12-15 02:00:31"],
  ["mmd_auditfix/scan_seo/last_run_logged", "4"],
  ["mmd_auditfix/scan_seo/last_run_fixed", "1"],
  ["mmd_auditfix/scan_seo/last_run_status", "ok"],
  ["mmd_auditfix/scan_security/last_run_logged", "2"],
];

async function clean(db: Db) {
  await db.run("DELETE FROM mmd_audit_issues WHERE issue_id BETWEEN 880960 AND 880964");
  await db.run("DELETE FROM core_config_data WHERE scope = 'default' AND scope_id = 0 AND path LIKE 'mmd_auditfix/%'");
}

async function seed(db: Db) {
  const rows: [number, string, string, string, string, string, string, number, string, string, string][] = [
    // id, severity, status, category, title, detail, entity type, entity id, source, fix summary, found at
    [880960, "high", "open", "security", "Parity high finding", "Detail of the high one", "course", 1, "scanner", "", "2026-12-10 08:00:00"],
    [880961, "medium", "fixed", "seo", "Parity medium finding", "x".repeat(300), "", 0, "manual", "Fixed by hand", "2026-12-11 08:00:00"],
    [880962, "quick_win", "open", "seo", "Parity quick win", "", "category", 7, "scanner", "", "2026-12-12 08:00:00"],
    [880963, "big_bet", "dismissed", "code_review", "Parity big bet", "Big", "", 0, "scanner", "", "2026-12-13 08:00:00"],
    [880964, "low", "open", "security", "Parity low finding", "Low", "", 0, "scanner", "", "2026-12-13 09:00:00"],
  ];
  for (const [id, severity, status, category, title, detail, entityType, entityId, source, fix, foundAt] of rows) {
    await db.run(
      `INSERT INTO mmd_audit_issues (issue_id, severity, status, category, title, detail, entity_type, entity_id, source, fix_summary, found_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, severity, status, category, title, detail, entityType || null, entityId || null, source, fix || null, foundAt]);
  }
  for (const [path, value] of CONFIG) {
    await db.run("INSERT INTO core_config_data (scope, scope_id, path, value) VALUES ('default', 0, ?, ?)", [path, value]);
  }
}

// Status counts are compared as sets: the key order of an object is not part of the answer.
const sortCounts = <T extends { counts: Record<string, number> }>(r: T): T => ({ ...r, counts: Object.fromEntries(Object.entries(r.counts).sort()) });

async function run(lib: "my" | "pg") {
  const l = lib === "my"
    ? { listAuditIssues: my.listAuditIssues, auditScanners: my.auditScanners }
    : { listAuditIssues: pgm.listAuditIssuesPg, auditScanners: pgm.auditScannersPg };
  return {
    "all": sortCounts(await l.listAuditIssues({})),
    "open": sortCounts(await l.listAuditIssues({ status: "open" })),
    "search": sortCounts(await l.listAuditIssues({ q: "PARITY" })),
    "unknown status falls back": sortCounts(await l.listAuditIssues({ status: "nope", q: "parity" })),
    "scanners": await l.auditScanners(),
  };
}

function firstDiff(a: any, b: any, path = ""): string | null {
  if (JSON.stringify(a) === JSON.stringify(b)) return null;
  if (a && b && typeof a === "object" && typeof b === "object") {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const d = firstDiff(a[k], b[k], `${path}.${k}`);
      if (d) return d;
    }
  }
  return `${path}: mysql=${JSON.stringify(a)} postgres=${JSON.stringify(b)}`;
}

async function main() {
  let failures = 0;
  let steps = 0;
  try {
    await clean(mysql);
    await clean(postgres);
    await seed(mysql);
    await seed(postgres);
    const mine = await run("my");
    const theirs = await run("pg");
    steps = Object.keys(mine).length;
    for (const key of Object.keys(mine)) {
      const d = firstDiff((mine as any)[key], (theirs as any)[key]);
      if (d) { failures++; console.log(`DIFF ${key}: ${d.slice(0, 400)}`); }
    }
    console.log(`compared ${steps} reads, ${failures} difference(s)`);
    console.log("postgres severities:", JSON.stringify(theirs.all.rows.map((r) => r.severity)));
  } finally {
    await clean(mysql);
    await clean(postgres);
  }
  process.exit(failures ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(2); });
