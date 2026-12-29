// Trainer Calendar email addresses against the local dev database. Needs the seeded accounts and TEST_STAFF_FILE=<path>.
// Gives admin.single the trainer role for one test and removes it, and removes every alias row it wrote.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { UserError } from "../src/users.js";
import { parseCalendarEmails } from "../src/calendarEmails.js";
import { calendarEmailsOf, replaceCalendarEmails } from "../src/routeDb.js";
import { closeDb, query, runQuery } from "./support/dialect.js";

const TRAINER = "multi.role@local.test"; // active account holding the trainer role
const OTHER = "admin.single@local.test"; // made a trainer for the conflict test only
const LEARNER = "learner.only@local.test"; // not a trainer

let trainerId = 0;
let otherId = 0;
let learnerId = 0;

async function idOf(email: string): Promise<number> {
  const rows = await query<{ user_id: number }>("SELECT user_id FROM admin_user WHERE email = ?", [email]);
  assert.ok(rows.length, `seeded account ${email} is missing`);
  return rows[0].user_id;
}

async function expectUserError(promise: Promise<unknown>, status: number, message: string) {
  await assert.rejects(promise, (err: unknown) => {
    assert.ok(err instanceof UserError, `expected UserError, got ${String(err)}`);
    assert.equal(err.status, status);
    assert.equal(err.message, message);
    return true;
  });
}

before(async () => {
  trainerId = await idOf(TRAINER);
  otherId = await idOf(OTHER);
  learnerId = await idOf(LEARNER);
  await query("INSERT INTO mmd_user_role_map (user_id, role_code, is_primary, created_at) SELECT ?, 'trainer', 0, NOW() FROM (SELECT 1 AS one) x WHERE NOT EXISTS (SELECT 1 FROM mmd_user_role_map WHERE user_id = ? AND role_code = 'trainer')", [otherId, otherId]);
});

after(async () => {
  await query("DELETE FROM mmd_trainer_calendar_email WHERE user_id IN (?, ?)", [trainerId, otherId]);
  await query("DELETE FROM mmd_user_role_map WHERE user_id = ? AND role_code = 'trainer'", [otherId]);
  await closeDb();
});

test("parse: one per line or comma, trimmed, lowercased, unique, sorted", () => {
  assert.deepEqual(
    parseCalendarEmails(" Zed@Example.com ,\nalt@example.com\r\nZED@example.com,, "),
    ["alt@example.com", "zed@example.com"],
  );
  assert.deepEqual(parseCalendarEmails(""), []);
});

test("parse: a bad address is refused with the PHP message", () => {
  assert.throws(() => parseCalendarEmails("not-an-email"), (err: unknown) =>
    err instanceof UserError && err.status === 422 && err.message === "Enter valid email addresses of up to 128 characters.");
});

test("save replaces the list, and a re-read returns it", async () => {
  const saved = await replaceCalendarEmails(trainerId, "alt1@example.test\nalt2@example.test", "");
  assert.deepEqual(saved, ["alt1@example.test", "alt2@example.test"]);
  assert.deepEqual(await calendarEmailsOf(trainerId), ["alt1@example.test", "alt2@example.test"]);

  const again = await replaceCalendarEmails(trainerId, "alt2@example.test", "alt1@example.test\nalt2@example.test");
  assert.deepEqual(again, ["alt2@example.test"]);
  assert.deepEqual(await calendarEmailsOf(trainerId), ["alt2@example.test"]);
});

test("a stale list is refused, nothing changes", async () => {
  await expectUserError(
    replaceCalendarEmails(trainerId, "other@example.test", "alt1@example.test"),
    409,
    "Calendar email addresses have changed. Reload this page and try again.",
  );
  assert.deepEqual(await calendarEmailsOf(trainerId), ["alt2@example.test"]);
});

test("the trainer's own login email is never stored as an alias", async () => {
  const primary = (await query<{ email: string }>("SELECT email FROM admin_user WHERE user_id = ?", [trainerId]))[0].email;
  const saved = await replaceCalendarEmails(trainerId, `${primary}\nalt3@example.test`, "alt2@example.test");
  assert.deepEqual(saved, ["alt3@example.test"]);
});

test("an address already used by another trainer is refused", async () => {
  await replaceCalendarEmails(otherId, "shared@example.test", "");
  await expectUserError(
    replaceCalendarEmails(trainerId, "shared@example.test", "alt3@example.test"),
    422,
    "An email address already belongs to another MMS trainer.",
  );
  assert.deepEqual(await calendarEmailsOf(trainerId), ["alt3@example.test"]);
});

test("a user without the trainer role cannot own addresses", async () => {
  await expectUserError(
    replaceCalendarEmails(learnerId, "learner-alt@example.test", ""),
    422,
    "Select an existing MMS trainer.",
  );
});
