// Marketing → Hiring (read only) against the local dev database. Seeds one applicant per list and removes them.
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { listHiring } from "../src/routeDb.js";
import { closeDb, query } from "./support/dialect.js";

const EMAIL_PREFIX = "tst-hire-990988";
const cases: [string, string][] = [
  ["full", "Full Time Trainer"],
  ["assoc", "Associate Trainer (Python)"],
  ["intern", "Intern – Data"],
  ["blank", ""], // roles is NOT NULL in the schema, so a legacy blank is an empty string
];

before(async () => {
  for (const [key, roles] of cases) {
    await query(
      "INSERT INTO mmd_hiring_lead (name, email, telephone, roles, status, created_at, updated_at) VALUES (?, ?, '61000000', ?, 'new', NOW(), NOW())",
      [`TST ${key}`, `${EMAIL_PREFIX}-${key}@example.test`, roles]);
  }
});

after(async () => {
  await query("DELETE FROM mmd_hiring_lead WHERE email LIKE ?", [`${EMAIL_PREFIX}%`]);
  await closeDb();
});

async function emailsOf(type: "hiring" | "associate" | "interns"): Promise<string[]> {
  const r = await listHiring(type, { q: EMAIL_PREFIX });
  return r.rows.map((x) => x.email.replace(`${EMAIL_PREFIX}-`, "").replace("@example.test", ""));
}

test("each hiring list gets its own applicants, and a blank role stays under full time trainers", async () => {
  assert.deepEqual((await emailsOf("interns")).sort(), ["intern"]);
  assert.deepEqual((await emailsOf("associate")).sort(), ["assoc"]);
  assert.deepEqual((await emailsOf("hiring")).sort(), ["blank", "full"]);
});

test("applicants show their role and a status label", async () => {
  const r = await listHiring("interns", { q: EMAIL_PREFIX });
  assert.equal(r.rows[0].roles, "Intern – Data");
  assert.equal(r.rows[0].status, "New");
});
