// My Profile: own name and own password. Creates one temporary staff account, changes it, and removes it afterwards.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createStaff, updateOwnName, changeOwnPassword } from "../src/routeDb.js";
import { verifyPassword } from "../src/passwords.js";
import { UserError } from "../src/users.js";
import { closeDb, query } from "./support/dialect.js";

const EMAIL = "profile.self@local.test";
const FIRST_PW = "first-pass-1";
const NEXT_PW = "second-pass-2";
let userId = 0;

async function stored(): Promise<{ firstname: string | null; lastname: string | null; password: string | null }> {
  const [row] = await query<{ firstname: string | null; lastname: string | null; password: string | null }>(
    "SELECT firstname, lastname, password FROM admin_user WHERE user_id = ?", [userId]);
  return row;
}

async function cleanUp() {
  await query("DELETE FROM mmd_user_role_map WHERE user_id IN (SELECT user_id FROM admin_user WHERE email = ?)", [EMAIL]);
  await query("DELETE FROM admin_role WHERE user_id IN (SELECT user_id FROM admin_user WHERE email = ?) AND role_type = 'U'", [EMAIL]);
  await query("DELETE FROM admin_user WHERE email = ?", [EMAIL]);
}

before(async () => {
  await cleanUp();
  userId = await createStaff("admin", { firstname: "Old", lastname: "Name", email: EMAIL, password: FIRST_PW, roles: ["marketing"] });
});

after(async () => {
  try { await cleanUp(); } finally { await closeDb(); }
});

test("the signed-in user can change their own first and last name", async () => {
  await updateOwnName(userId, "  Ada ", " Lovelace ");
  const row = await stored();
  assert.equal(row.firstname, "Ada");
  assert.equal(row.lastname, "Lovelace");
});

test("a blank name is refused", async () => {
  await assert.rejects(updateOwnName(userId, "  ", "Lovelace"), (e: unknown) => e instanceof UserError && e.status === 400);
});

test("a wrong current password is refused and the password stays", async () => {
  await assert.rejects(changeOwnPassword(userId, "not-the-one", NEXT_PW), /current password is not right/);
  assert.equal(await verifyPassword(FIRST_PW, (await stored()).password), true);
});

test("a new password under 7 characters is refused", async () => {
  await assert.rejects(changeOwnPassword(userId, FIRST_PW, "short"), /at least 7 characters/);
});

test("the right current password changes the password", async () => {
  await changeOwnPassword(userId, FIRST_PW, NEXT_PW);
  const password = (await stored()).password;
  assert.equal(await verifyPassword(NEXT_PW, password), true);
  assert.equal(await verifyPassword(FIRST_PW, password), false);
});
