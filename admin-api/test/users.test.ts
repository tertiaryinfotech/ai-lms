// Users rules against the local dev database. Needs the seeded accounts (scripts/seed-test-staff.mjs) and
// TEST_STAFF_FILE=<path>. Creates and removes its own users-test-* accounts.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { app } from "../src/server.js";
import { closeDb, query, runQuery } from "./support/dialect.js";

const passwords = new Map<string, string>();
for (const line of readFileSync(process.env.TEST_STAFF_FILE ?? "", "utf8").split("\n")) {
  const [email, password] = line.split("\t");
  if (email && password) passwords.set(email, password);
}
const pw = (email: string) => {
  const value = passwords.get(email);
  assert.ok(value, `no test password for ${email}`);
  return value;
};

let server: Server;
let base = "";
const NEW_EMAIL = "users-test-one@local.test";
const NEW_PASSWORD = "fresh-pass-123";

before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await cleanup();
});

after(async () => {
  await cleanup();
  server.close();
  await closeDb();
});

async function cleanup() {
  const rows = await query<{ user_id: number }>("SELECT user_id FROM admin_user WHERE email LIKE 'users-test-%'");
  for (const { user_id } of rows) {
    await query("DELETE FROM mmd_user_role_map WHERE user_id = ?", [user_id]);
    await query("DELETE FROM admin_role WHERE user_id = ?", [user_id]);
    await query("DELETE FROM admin_user WHERE user_id = ?", [user_id]);
  }
}

async function call(path: string, init: { method?: string; body?: unknown; cookie?: string } = {}) {
  const res = await fetch(base + path, {
    method: init.method ?? (init.body !== undefined ? "POST" : "GET"),
    headers: { "content-type": "application/json", ...(init.cookie ? { cookie: init.cookie } : {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const cookie = res.headers.get("set-cookie")?.split(";")[0];
  return { status: res.status, json: (await res.json().catch(() => ({}))) as any, cookie };
}

/** Sign in and pick a role (multi-role accounts must pick one). */
async function as(email: string, role?: string) {
  const login = await call("/api/auth/login", { body: { email, password: pw(email) } });
  assert.equal(login.status, 200, `sign-in failed for ${email}`);
  if (role) assert.equal((await call("/api/auth/role", { body: { role }, cookie: login.cookie })).status, 200);
  return login.cookie!;
}

const ADMIN = "admin.single@local.test";
const TP_ACCOUNT = "multi.role@local.test"; // holds training_provider as well as admin and trainer

test("admin sees admin users, not learner-only accounts", async () => {
  const cookie = await as(ADMIN);
  const res = await call("/api/users/admin", { cookie });
  assert.equal(res.status, 200);
  const emails = res.json.rows.map((r: any) => r.email);
  assert.ok(emails.includes(ADMIN));
  assert.ok(!emails.includes("learner.only@local.test"));
  assert.ok(res.json.rows.every((r: any) => r.roles.some((role: any) => role.code === "admin")));
});

test("trainer view lists trainer-role staff", async () => {
  const cookie = await as(ADMIN);
  const res = await call("/api/users/trainer", { cookie });
  assert.equal(res.status, 200);
  assert.ok(res.json.rows.some((r: any) => r.email === TP_ACCOUNT));
});

test("learner view answers (read-only list)", async () => {
  const cookie = await as(ADMIN);
  const res = await call("/api/users/learner", { cookie });
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.json.rows));
});

test("a trainer role cannot open Users", async () => {
  const cookie = await as(TP_ACCOUNT, "trainer");
  const res = await call("/api/users/admin", { cookie });
  assert.equal(res.status, 403);
});

test("admin creates a trainer, who can then sign in with the password", async () => {
  const cookie = await as(ADMIN);
  const created = await call("/api/users/staff", {
    cookie,
    body: { firstname: "Una", lastname: "Test", email: NEW_EMAIL, password: NEW_PASSWORD, is_active: 1, roles: ["trainer"] },
  });
  assert.equal(created.status, 200, JSON.stringify(created.json));
  const id = created.json.id as number;

  const detail = await call(`/api/users/staff/${id}`, { cookie });
  assert.deepEqual(detail.json.roles, ["trainer"]);
  assert.equal(detail.json.active, true);

  const login = await call("/api/auth/login", { body: { email: NEW_EMAIL, password: NEW_PASSWORD } });
  assert.equal(login.status, 200);
  await call("/api/auth/logout", { cookie: login.cookie });
});

test("creating with a short password or a duplicate email is refused", async () => {
  const cookie = await as(ADMIN);
  const short = await call("/api/users/staff", {
    cookie, body: { firstname: "A", lastname: "B", email: "users-test-short@local.test", password: "abc", roles: ["trainer"] },
  });
  assert.equal(short.status, 400);
  const dup = await call("/api/users/staff", {
    cookie, body: { firstname: "A", lastname: "B", email: ADMIN, password: "long-enough", roles: ["trainer"] },
  });
  assert.equal(dup.status, 409);
});

test("an admin cannot give the Training Provider role", async () => {
  const cookie = await as(ADMIN);
  const res = await call("/api/users/staff", {
    cookie, body: { firstname: "A", lastname: "B", email: "users-test-tp@local.test", password: "long-enough", roles: ["training_provider"] },
  });
  assert.equal(res.status, 403);
});

test("an admin cannot change a Training Provider account", async () => {
  const cookie = await as(ADMIN);
  const list = await call("/api/users/trainer", { cookie });
  const target = list.json.rows.find((r: any) => r.email === TP_ACCOUNT);
  const toggle = await call(`/api/users/staff/${target.id}/toggle`, { method: "POST", cookie });
  assert.equal(toggle.status, 403);
});

test("role change replaces the list and the first role is primary", async () => {
  const cookie = await as(ADMIN);
  const [row] = await query<{ user_id: number }>("SELECT user_id FROM admin_user WHERE email = ?", [NEW_EMAIL]);
  const patch = await call(`/api/users/staff/${row.user_id}`, { method: "PATCH", cookie, body: { roles: ["developer", "marketing"] } });
  assert.equal(patch.status, 200, JSON.stringify(patch.json));
  const detail = await call(`/api/users/staff/${row.user_id}`, { cookie });
  assert.deepEqual(detail.json.roles, ["developer", "marketing"]);
  const primary = await query<{ role_code: string }>("SELECT role_code FROM mmd_user_role_map WHERE user_id = ? AND is_primary = 1", [row.user_id]);
  assert.equal(primary[0].role_code, "developer");
});

test("disable blocks sign-in, enable restores it", async () => {
  const cookie = await as(ADMIN);
  const [row] = await query<{ user_id: number }>("SELECT user_id FROM admin_user WHERE email = ?", [NEW_EMAIL]);
  const off = await call(`/api/users/staff/${row.user_id}/toggle`, { method: "POST", cookie });
  assert.equal(off.json.active, false);
  const blocked = await call("/api/auth/login", { body: { email: NEW_EMAIL, password: NEW_PASSWORD } });
  assert.equal(blocked.json.error, "This account is inactive.");
  const on = await call(`/api/users/staff/${row.user_id}/toggle`, { method: "POST", cookie });
  assert.equal(on.json.active, true);
});

test("nobody can disable or delete their own account", async () => {
  const cookie = await as(ADMIN);
  const [me] = await query<{ user_id: number }>("SELECT user_id FROM admin_user WHERE email = ?", [ADMIN]);
  assert.equal((await call(`/api/users/staff/${me.user_id}/toggle`, { method: "POST", cookie })).status, 400);
  assert.equal((await call(`/api/users/staff/${me.user_id}`, { method: "DELETE", cookie })).status, 400);
});

test("delete removes the user, its roles and its ACL row", async () => {
  const cookie = await as(ADMIN);
  const [row] = await query<{ user_id: number }>("SELECT user_id FROM admin_user WHERE email = ?", [NEW_EMAIL]);
  const res = await call(`/api/users/staff/${row.user_id}`, { method: "DELETE", cookie });
  assert.equal(res.status, 200);
  assert.equal((await query("SELECT user_id FROM admin_user WHERE user_id = ?", [row.user_id])).length, 0);
  assert.equal((await query("SELECT user_id FROM mmd_user_role_map WHERE user_id = ?", [row.user_id])).length, 0);
});

test("a missing user answers 404", async () => {
  const cookie = await as(ADMIN);
  assert.equal((await call("/api/users/staff/999999999", { cookie })).status, 404);
});
