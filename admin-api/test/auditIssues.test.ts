// System → Audit Issues (read only) against the local dev database. Seeds three issues under a unique title prefix (a high
// open one, a low resolved one with an entity, a dismissed one), then removes exactly those rows. Counts are compared
// before and after seeding, so existing findings do not matter.
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { listAuditIssues } from "../src/routeDb.js";
import { closeDb, insertRow, query } from "./support/dialect.js";

const TAG = "TST audit 990990";
const ids: number[] = [];
let base: Awaited<ReturnType<typeof listAuditIssues>>;

before(async () => {
  base = await listAuditIssues({});
  const add = async (severity: string, status: string, title: string, entityType: string | null, entityId: number | null) => {
    ids.push(await insertRow(
      `INSERT INTO mmd_audit_issues (source, category, severity, title, detail, entity_type, entity_id, status, fix_summary, found_at)
       VALUES ('tst', 'seo', ?, ?, 'TST detail', ?, ?, ?, ?, NOW())`,
      [severity, `${TAG} ${title}`, entityType, entityId, status, status === "fixed" ? "TST fixed note" : null], "issue_id"));
  };
  await add("low", "fixed", "low resolved", "course", 990990);
  await add("high", "open", "high open", null, null);
  await add("quick_win", "dismissed", "dismissed one", null, null);
});

after(async () => {
  for (const id of ids) await query("DELETE FROM mmd_audit_issues WHERE issue_id = ?", [id]);
  await closeDb();
});

test("issues are listed most severe first, with status label, entity and fix note", async () => {
  const r = await listAuditIssues({ q: TAG });
  assert.deepEqual(r.rows.map((x) => x.title), [`${TAG} high open`, `${TAG} low resolved`, `${TAG} dismissed one`],
    "high, then low, then quick win: the PHP FIELD() order puts quick_win after low");
  const low = r.rows.find((x) => x.title === `${TAG} low resolved`)!;
  assert.equal(low.statusLabel, "Resolved");
  assert.equal(low.entity, "course #990990");
  assert.equal(low.fixSummary, "TST fixed note");
  assert.equal(r.rows[0].severity, "high");
  assert.equal(r.rows[2].severity, "quick win", "underscores read as spaces");
});

test("the status filter keeps one status, and the counts add up across statuses", async () => {
  const open = await listAuditIssues({ q: TAG, status: "open" });
  assert.deepEqual(open.rows.map((x) => x.title), [`${TAG} high open`]);
  const now = await listAuditIssues({});
  assert.equal(now.counts.open - (base.counts.open ?? 0), 1);
  assert.equal(now.counts.fixed - (base.counts.fixed ?? 0), 1);
  assert.equal(now.counts.dismissed - (base.counts.dismissed ?? 0), 1);
  assert.equal(now.counts.all - base.counts.all, 3);
  const unknown = await listAuditIssues({ status: "constructor" });
  assert.equal(unknown.rows.every((x) => x.status !== undefined), true, "an unknown status falls back to all");
});
