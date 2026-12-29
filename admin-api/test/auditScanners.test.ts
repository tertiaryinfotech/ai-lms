// System → Audit Issues → scanner schedule cards (read only). Reads only: each card's figures are compared with the stored
// config values in the dev database, so nothing is written.
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { AUDIT_SCANNERS } from "../src/auditIssues.js";
import { auditScanners } from "../src/routeDb.js";
import { closeDb, query } from "./support/dialect.js";

after(async () => {
  await closeDb();
});

test("the three scanners are listed in the PHP order with their fixed times", async () => {
  const cards = await auditScanners();
  assert.deepEqual(cards.map((c) => c.code), ["seo", "security", "code_review"]);
  assert.deepEqual(cards.map((c) => c.cron), ["02:00 daily", "03:00 daily", "04:00 daily"]);
  assert.equal(cards.length, AUDIT_SCANNERS.length);
});

test("each card's last-run figures match the stored config values", async () => {
  const cards = await auditScanners();
  for (const card of cards) {
    const base = `mmd_auditfix/scan_${card.code}/`;
    const rows = await query<{ path: string; value: string | null }>(
      "SELECT path, value FROM core_config_data WHERE scope = 'default' AND scope_id = 0 AND path LIKE ?", [`${base}%`]);
    const v = new Map(rows.map((r) => [r.path, r.value ?? ""]));
    assert.equal(card.lastRunAt, (v.get(base + "last_run_at") ?? "").slice(0, 16));
    assert.equal(card.logged, Number(v.get(base + "last_run_logged") ?? 0) || 0);
    assert.equal(card.fixed, Number(v.get(base + "last_run_fixed") ?? 0) || 0);
    assert.equal(card.status, v.get(base + "last_run_status") ?? "");
  }
});
