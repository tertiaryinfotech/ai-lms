// Trainer sign-up for a class against the local dev database. Mail goes to the local Mailpit catcher only.
// Creates a product C990904 and two classes (one open, one ended) and removes them, and the accounts it made, afterwards.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { UserError } from "../src/users.js";
import { registerTrainer } from "../src/routeDb.js";
import { closeDb, query, runQuery } from "./support/dialect.js";

const SKU = "C990904";
const OPEN = "C990904";
const ENDED = "C990905";
const NEW_EMAIL = "signup.trainer@signup.test";
const IP = "signup-test";

function future(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function classRow(classId: string, start: string, end: string) {
  const [prod] = await query<{ entity_id: number }>("SELECT entity_id FROM catalog_product_entity WHERE sku = ?", [SKU]);
  const productId = prod?.entity_id ?? Number((await runQuery(
    "INSERT INTO catalog_product_entity (entity_type_id, attribute_set_id, type_id, sku, created_at, updated_at) VALUES (4, 4, 'simple', ?, NOW(), NOW())",
    [SKU]))[0].insertId);
  await runQuery(
    "INSERT INTO course_runs (product_id, course_sku, class_id, course_start_date, course_end_date, course_start_time, course_end_time, vacancy, wheelchair, mode_of_training, created_by, created_at) VALUES (?, ?, ?, ?, ?, '09:00:00', '17:00:00', 'A', 0, 1, 'signup-test', NOW())",
    [productId, SKU, classId, start, end]);
}

before(async () => {
  // PostgreSQL keeps sign-up attempt counts between runs, so clear this test IP's count.
  if (process.env.DB_DIALECT === "pg") await query("DELETE FROM admin_attempt WHERE attempt_key LIKE ?", ["trainer-signup:" + IP + "%"]);
  await classRow(OPEN, future(30), future(31));
  await classRow(ENDED, "2020-01-01", "2020-01-02");
});

after(async () => {
  // PostgreSQL keeps sign-up attempt counts between runs, so clear this test IP's count.
  if (process.env.DB_DIALECT === "pg") await query("DELETE FROM admin_attempt WHERE attempt_key LIKE ?", ["trainer-signup:" + IP + "%"]);
  const ids = await query<{ user_id: number }>("SELECT user_id FROM admin_user WHERE email = ?", [NEW_EMAIL]);
  for (const { user_id: id } of ids) {
    await query("DELETE FROM admin_role WHERE user_id = ? AND role_type = 'U'", [id]);
    await query("DELETE FROM mmd_user_role_map WHERE user_id = ?", [id]);
    await query("DELETE FROM admin_user WHERE user_id = ?", [id]);
  }
  await query("DELETE FROM course_runs WHERE class_id IN (?, ?)", [OPEN, ENDED]);
  await query("DELETE FROM catalog_product_entity WHERE sku = ?", [SKU]);
  await closeDb();
});

async function expectUserError(p: Promise<unknown>, status: number, message: string) {
  await assert.rejects(p, (err: unknown) => {
    assert.ok(err instanceof UserError, `expected UserError, got ${String(err)}`);
    assert.equal(err.status, status);
    assert.equal(err.message, message);
    return true;
  });
}

test("the honeypot field is silently ignored and creates nothing", async () => {
  const r = await registerTrainer({ name: "Bot Person", email: "bot.trainer@signup.test", classCode: OPEN, website: "http://spam", ip: "honeypot" });
  assert.equal(r.status, "ignored");
  assert.equal((await query("SELECT user_id FROM admin_user WHERE email = 'bot.trainer@signup.test'")).length, 0);
});

test("a bad email is refused", async () => {
  await expectUserError(
    registerTrainer({ name: "Mei Ling", email: "not-an-email", classCode: OPEN, ip: IP }),
    422, "Please enter a valid email address.");
});

test("a class code that is not open is refused with the PHP message", async () => {
  await expectUserError(
    registerTrainer({ name: "Mei Ling", email: NEW_EMAIL, classCode: ENDED, ip: IP }),
    422, "That Course Run ID is not valid or the class has ended. Please check it with your course administrator.");
});

test("a new trainer gets an INACTIVE account with the trainer role, awaiting approval", async () => {
  const r = await registerTrainer({ name: "Mei Ling Tan", email: NEW_EMAIL.toUpperCase(), classCode: OPEN.toLowerCase(), ip: IP });
  assert.equal(r.status, "registered");
  const [au] = await query<{ user_id: number; is_active: number; firstname: string; lastname: string }>(
    "SELECT user_id, is_active, firstname, lastname FROM admin_user WHERE email = ?", [NEW_EMAIL]);
  assert.equal(au.is_active, 0);
  assert.equal(au.firstname, "Mei");
  assert.equal(au.lastname, "Ling Tan");
  const roles = await query<{ role_code: string }>("SELECT role_code FROM mmd_user_role_map WHERE user_id = ?", [au.user_id]);
  assert.deepEqual(roles.map((r) => r.role_code), ["trainer"]);
});

test("signing up again does not create a second account", async () => {
  const r = await registerTrainer({ name: "Mei Ling Tan", email: NEW_EMAIL, classCode: OPEN, ip: IP });
  assert.equal(r.status, "registered");
  const rows = await query("SELECT user_id FROM admin_user WHERE email = ?", [NEW_EMAIL]);
  assert.equal(rows.length, 1);
});
