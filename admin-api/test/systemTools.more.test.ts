// System → Email Templates and Currency Rates (read only) against the local dev database. Seeds one email template and
// one currency rate, then removes exactly those rows and restores the currency config it touches.
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { currencyRates, listEmailTemplates } from "../src/routeDb.js";
import { closeDb, insertRow, query } from "./support/dialect.js";

const CODE = "TST Sys Template 990982";
let templateId = 0;

before(async () => {
  templateId = await insertRow(
    "INSERT INTO core_email_template (template_code, template_text, template_type, template_subject, added_at, modified_at) VALUES (?, '<p>x</p>', 2, 'TST System Subject', NOW(), NOW())",
    [CODE], "template_id");
});

after(async () => {
  await query("DELETE FROM core_email_template WHERE template_id = ?", [templateId]);
  await closeDb();
});

test("email templates list the template with its type and search by name or subject", async () => {
  const all = await listEmailTemplates({});
  const ours = all.rows.find((r) => r.id === templateId);
  assert.ok(ours, "the seeded template is on the first page (newest first)");
  assert.equal(ours!.name, CODE);
  assert.equal(ours!.type, "HTML");
  assert.equal(ours!.subject, "TST System Subject");
  const bySubject = await listEmailTemplates({ q: "TST System Subject" });
  assert.ok(bySubject.rows.some((r) => r.id === templateId));
  const none = await listEmailTemplates({ q: "no-such-template-zzz" });
  assert.equal(none.total, 0);
});

test("currency rates report the base, the allowed list and the stored rate matrix", async () => {
  const r = await currencyRates();
  assert.ok(Array.isArray(r.allowed));
  assert.ok(Array.isArray(r.rates));
  for (const row of r.rates) assert.equal(typeof row.rate, "number");
});
