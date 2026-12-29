// Marketing → Lead Generation (read only) against the local dev database. Seeds one lead in each of the three lead
// tables with a test-only address and removes exactly those rows.
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { listLeads } from "../src/routeDb.js";
import { closeDb, query } from "./support/dialect.js";

const EMAIL = "tst-lead-990983@example.test";
const NAME = "TST Lead 990983";

before(async () => {
  await query(
    "INSERT INTO mmd_lead (name, email, telephone, company, courses_interested, comment, status, created_at, updated_at) VALUES (?, ?, '61000000', 'TST Co', 'Python Basics', 'hello', 'new', NOW(), NOW())",
    [NAME, EMAIL]);
  for (const t of ["mmd_corporate_lead", "mmd_customised_lead"]) {
    await query(
      `INSERT INTO ${t} (name, email, telephone, company, num_pax, training_topic, preferred_dates, message, status) VALUES (?, ?, '61000000', 'TST Co', '12', 'Data Analysis', 'Next month', 'hi', 'replied')`,
      [NAME, EMAIL]);
  }
});

after(async () => {
  await query("DELETE FROM mmd_lead WHERE email = ?", [EMAIL]);
  await query("DELETE FROM mmd_corporate_lead WHERE email = ?", [EMAIL]);
  await query("DELETE FROM mmd_customised_lead WHERE email = ?", [EMAIL]);
  await closeDb();
});

test("the general enquiry list shows the course interested and a status label, and searches by email", async () => {
  const r = await listLeads("general", { q: EMAIL });
  assert.equal(r.total, 1);
  assert.equal(r.rows[0].topic, "Python Basics");
  assert.equal(r.rows[0].status, "New");
  assert.equal(r.rows[0].pax, "");
});

test("the corporate and customised lists show pax, topic and dates", async () => {
  for (const kind of ["corporate", "customised"] as const) {
    const r = await listLeads(kind, { q: EMAIL });
    assert.equal(r.total, 1, kind);
    assert.equal(r.rows[0].topic, "Data Analysis", kind);
    assert.equal(r.rows[0].pax, "12", kind);
    assert.equal(r.rows[0].dates, "Next month", kind);
    assert.equal(r.rows[0].status, "Replied", kind);
  }
});
