// Sign-in rules against the local dev database (run after scripts/seed-test-staff.mjs).
// Passwords come from the seed's password file: TEST_STAFF_FILE=<path>. Nothing is printed.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { app } from "../src/server.js";
import { PG, closeDb, query, runQuery } from "./support/dialect.js";

const passwords = new Map<string, string>();
for (const line of readFileSync(process.env.TEST_STAFF_FILE ?? "", "utf8").split("\n")) {
  const [email, password] = line.split("\t");
  if (email && password) passwords.set(email, password);
}
const pw = (email: string) => {
  const value = passwords.get(email);
  assert.ok(value, `no test password for ${email}; run the seed first`);
  return value;
};

let server: Server;
let base = "";

before(async () => {
  // PostgreSQL keeps attempt counts between runs (shared store), so clear the test accounts' counts first.
  if (PG) await query("DELETE FROM admin_attempt WHERE attempt_key LIKE ?", ["%@local.test"]);
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  server.close();
  // The lockout test leaves test accounts locked; PostgreSQL keeps that, so clear it for the other test files.
  if (PG) await query("DELETE FROM admin_attempt WHERE attempt_key LIKE ?", ["%@local.test"]);
  await closeDb();
});

async function call(path: string, init: { method?: string; body?: unknown; cookie?: string } = {}) {
  const res = await fetch(base + path, {
    method: init.method ?? (init.body !== undefined || path.endsWith("/logout") ? "POST" : "GET"),
    headers: {
      "content-type": "application/json",
      ...(init.cookie ? { cookie: init.cookie } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const setCookie = res.headers.get("set-cookie");
  const cookie = setCookie?.split(";")[0];
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json: json as any, cookie };
}

async function signIn(email: string, password = pw(email)) {
  return call("/api/auth/login", { body: { email, password } });
}

test("single-role admin signs in and gets the admin sidebar", async () => {
  const login = await signIn("admin.single@local.test");
  assert.equal(login.status, 200);
  assert.ok(login.cookie?.startsWith("tia_admin="));

  const me = await call("/api/auth/me", { cookie: login.cookie });
  assert.equal(me.status, 200);
  assert.equal(me.json.activeRole, "admin");
  assert.equal(me.json.needsRoleSelect, false);
  assert.deepEqual(me.json.roles, [{ code: "admin", label: "Admin" }]);

  const nav = await call("/api/nav", { cookie: login.cookie });
  assert.equal(nav.status, 200);
  assert.equal(nav.json.role, "admin");
  assert.ok(nav.json.sections.some((s: any) => s.label === "Class Management"));
  await call("/api/auth/logout", { cookie: login.cookie });
});

test("wrong password and unknown email get the same answer", async () => {
  const wrong = await call("/api/auth/login", { body: { email: "admin.single@local.test", password: "not-it" } });
  const unknown = await call("/api/auth/login", { body: { email: "nobody@local.test", password: "not-it" } });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.equal(wrong.json.error, "Username or password is not correct.");
  assert.equal(unknown.json.error, wrong.json.error);
});

test("sign-in takes email only", async () => {
  const res = await call("/api/auth/login", { body: { email: "admin", password: pw("admin.single@local.test") } });
  assert.equal(res.status, 401);
});

test("email match ignores case", async () => {
  const res = await signIn("ADMIN.Single@Local.Test", pw("admin.single@local.test"));
  assert.equal(res.status, 200);
  await call("/api/auth/logout", { cookie: res.cookie });
});

test("multi-role user must choose a role before using the sidebar", async () => {
  const login = await signIn("multi.role@local.test");
  assert.equal(login.status, 200);

  const me = await call("/api/auth/me", { cookie: login.cookie });
  assert.equal(me.json.activeRole, null);
  assert.equal(me.json.needsRoleSelect, true);
  assert.deepEqual(me.json.roles.map((r: any) => r.code), ["trainer", "admin", "training_provider"]);

  const blocked = await call("/api/nav", { cookie: login.cookie });
  assert.equal(blocked.status, 409);

  const notHeld = await call("/api/auth/role", { body: { role: "developer" }, cookie: login.cookie });
  assert.equal(notHeld.status, 403);

  const chosen = await call("/api/auth/role", { body: { role: "trainer" }, cookie: login.cookie });
  assert.equal(chosen.status, 200);
  const nav = await call("/api/nav", { cookie: login.cookie });
  assert.equal(nav.json.role, "trainer");
  assert.ok(nav.json.sections.some((s: any) => s.label === "Tools"));
  assert.ok(!nav.json.sections.some((s: any) => s.label === "Class Management"), "trainer must not see admin menus");
  await call("/api/auth/logout", { cookie: login.cookie });
});

test("learner-only account gets the learner menu", async () => {
  const login = await signIn("learner.only@local.test");
  assert.equal(login.status, 200);
  const nav = await call("/api/nav", { cookie: login.cookie });
  assert.equal(nav.json.role, "learner");
  await call("/api/auth/logout", { cookie: login.cookie });
});

test("inactive account is refused with the PHP message", async () => {
  const res = await signIn("inactive@local.test");
  assert.equal(res.status, 401);
  assert.equal(res.json.error, "This account is inactive.");
});

test("account with no staff role is refused", async () => {
  const res = await signIn("no.role@local.test");
  assert.equal(res.status, 401);
  assert.equal(res.json.error, "Access denied.");
});

test("forced password change blocks the sidebar until changed", async () => {
  const login = await signIn("forced.change@local.test");
  assert.equal(login.status, 200);
  const me = await call("/api/auth/me", { cookie: login.cookie });
  assert.equal(me.json.forcePasswordChange, true);
  const nav = await call("/api/nav", { cookie: login.cookie });
  assert.equal(nav.status, 403);
  await call("/api/auth/logout", { cookie: login.cookie });
});

test("sign-in code: the same reply for known and unknown emails", async () => {
  const known = await call("/api/auth/code/send", { body: { email: "admin.single@local.test" } });
  const unknown = await call("/api/auth/code/send", { body: { email: "nobody2@local.test" } });
  assert.equal(known.status, 200);
  assert.equal(unknown.status, 200);
  assert.equal(known.json.message, unknown.json.message);
});

test("sign-in code: a wrong code is refused", async () => {
  const res = await call("/api/auth/code/verify", { body: { email: "admin.single@local.test", code: "000000" } });
  assert.equal(res.status, 401);
});

test("ten wrong passwords lock the email for 15 minutes", async () => {
  const email = "learner.only@local.test";
  for (let i = 0; i < 10; i++) {
    await call("/api/auth/login", { body: { email, password: "wrong-" + i } });
  }
  const locked = await call("/api/auth/login", { body: { email, password: pw(email) } });
  assert.equal(locked.status, 401);
  assert.match(locked.json.error, /Too many failed sign-in attempts/);
});

test("logout ends the session", async () => {
  const login = await signIn("admin.single@local.test");
  await call("/api/auth/logout", { cookie: login.cookie });
  const me = await call("/api/auth/me", { cookie: login.cookie });
  assert.equal(me.status, 401);
});
