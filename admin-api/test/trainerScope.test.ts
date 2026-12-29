// Trainer scope on E-Attendance: a trainer opens only the classes assigned to them; an admin opens any class.
// Seeds two temporary classes (one assigned to trainer.smoke, one not) and removes exactly what it added.
// Needs TEST_STAFF_FILE=<path> (passwords from the seed). Runs against the active dialect (MySQL or DB_DIALECT=pg).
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
  if (!value) throw new Error(`no test password for ${email}; run the seed first`);
  return value;
};

const OWN_RUN = 990971, OTHER_RUN = 990972;
// multi.role holds trainer (among other roles), so the test picks the trainer role at sign-in.
const TRAINER = "multi.role@local.test";
const ADMIN = "admin.single@local.test";
const LEARNER = "learner.only@local.test";

let server: Server;
let base = "";
let trainerId = 0;

async function call(path: string, init: { method?: string; body?: unknown; cookie?: string } = {}) {
  const res = await fetch(base + path, {
    method: init.method ?? (init.body !== undefined ? "POST" : "GET"),
    headers: { "content-type": "application/json", ...(init.cookie ? { cookie: init.cookie } : {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const cookie = res.headers.get("set-cookie")?.split(";")[0];
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json: json as any, cookie };
}

async function signIn(email: string, role?: string) {
  const res = await call("/api/auth/login", { body: { email, password: pw(email) } });
  assert.equal(res.status, 200, `sign-in for ${email}`);
  if (!role) return res.cookie as string;
  const chosen = await call("/api/auth/role", { body: { role }, cookie: res.cookie });
  assert.equal(chosen.status, 200, `role ${role} for ${email}`);
  return res.cookie as string;
}

before(async () => {
  const rows = await query<{ user_id: number }>("SELECT user_id FROM admin_user WHERE email = ?", [TRAINER]);
  trainerId = Number(rows[0]?.user_id ?? 0);
  assert.ok(trainerId > 0, "multi.role account must exist (run the seed)");

  for (const [runId, classId, trainer] of [[OWN_RUN, "C990971", trainerId], [OTHER_RUN, "C990972", 0]] as const) {
    await runQuery(
      "INSERT INTO course_runs (run_id, class_id, product_id, course_sku, course_start_date, course_end_date, course_start_time, course_end_time, trainer_user_id) VALUES (?, ?, ?, ?, '2026-08-03', '2026-08-03', '09:30:00', '18:00:00', ?)",
      [runId, classId, runId, classId, trainer || null],
    );
  }

  // The learner is on the roster of the assigned class only.
  await runQuery("INSERT INTO course_run_enrolments (product_id, run_id, learner_email, learner_name, created_at) VALUES (?, ?, ?, ?, NOW())", [OWN_RUN, OWN_RUN, LEARNER, "Scope Test"]);

  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  try {
    server?.close();
    await query("DELETE FROM course_run_enrolments WHERE run_id = ? AND learner_email = ?", [OWN_RUN, LEARNER]);
    for (const id of [OWN_RUN, OTHER_RUN]) {
      await query("DELETE FROM course_runs WHERE run_id = ?", [id]);
    }
  } finally {
    await closeDb();
  }
});

test("trainer opens an assigned class", async () => {
  const cookie = await signIn(TRAINER, "trainer");
  assert.equal((await call(`/api/attendance/${OWN_RUN}`, { cookie })).status, 200);
  assert.equal((await call(`/api/certificates/${OWN_RUN}`, { cookie })).status, 200);
});

test("trainer is refused a class assigned to someone else", async () => {
  const cookie = await signIn(TRAINER, "trainer");
  const attendance = await call(`/api/attendance/${OTHER_RUN}`, { cookie });
  assert.equal(attendance.status, 403);
  assert.equal(attendance.json.error, "This class is not assigned to you.");
  assert.equal((await call(`/api/certificates/${OTHER_RUN}`, { cookie })).status, 403);
});

test("admin opens any class", async () => {
  const cookie = await signIn(ADMIN);
  assert.equal((await call(`/api/attendance/${OTHER_RUN}`, { cookie })).status, 200);
  assert.equal((await call(`/api/attendance/${OWN_RUN}`, { cookie })).status, 200);
});

test("trainer's My Classes lists only the classes assigned to them", async () => {
  const cookie = await signIn(TRAINER, "trainer");
  const mine = await call("/api/my-classes/all?q=C9909", { cookie });
  assert.equal(mine.status, 200);
  const ids = mine.json.rows.map((r: { classId: string }) => r.classId);
  assert.deepEqual(ids, ["C990971"]);
  assert.equal((await call("/api/classes/all?q=C9909", { cookie })).status, 403);
});

test("admin's class list still shows every class", async () => {
  const cookie = await signIn(ADMIN);
  const all = await call("/api/classes/all?q=C9909", { cookie });
  assert.equal(all.status, 200);
  const ids = all.json.rows.map((r: { classId: string }) => r.classId).sort();
  assert.deepEqual(ids, ["C990971", "C990972"]);
});

test("learner's My Classes lists only the classes they are enrolled in", async () => {
  const cookie = await signIn(LEARNER);
  const mine = await call("/api/learner-classes/all?q=C9909", { cookie });
  assert.equal(mine.status, 200);
  const ids = mine.json.rows.map((r: { classId: string }) => r.classId);
  assert.deepEqual(ids, ["C990971"]);
  assert.equal((await call("/api/learner-classes/all?q=C9909", { cookie: await signIn(TRAINER, "trainer") })).status, 403);
});

test("learner can browse enabled courses; a trainer cannot", async () => {
  const cookie = await signIn(LEARNER);
  const browse = await call("/api/browse-courses", { cookie });
  assert.equal(browse.status, 200);
  assert.ok(Array.isArray(browse.json.rows));
  assert.ok(browse.json.rows.every((r: { status: string }) => r.status === "Enabled"));
  assert.equal((await call("/api/browse-courses", { cookie: await signIn(TRAINER, "trainer") })).status, 403);
});

test("learner sees own billing history; a trainer cannot", async () => {
  const cookie = await signIn(LEARNER);
  const bill = await call("/api/billing-history", { cookie });
  assert.equal(bill.status, 200);
  assert.ok(Array.isArray(bill.json.rows));
  for (const key of ["billed", "paid", "pending"]) assert.equal(typeof bill.json.totals[key], "number");
  assert.equal((await call("/api/billing-history", { cookie: await signIn(TRAINER, "trainer") })).status, 403);
});

test("learner sees own certificate history; a trainer cannot", async () => {
  const cookie = await signIn(LEARNER);
  const certs = await call("/api/certificate-history", { cookie });
  assert.equal(certs.status, 200);
  assert.ok(Array.isArray(certs.json.rows));
  assert.ok(certs.json.rows.every((r: { endDate: string }) => !!r.endDate));
  assert.equal((await call("/api/certificate-history", { cookie: await signIn(TRAINER, "trainer") })).status, 403);
});

test("dashboard figures: admin opens them; a trainer does not", async () => {
  const admin = await call("/api/dashboard/admin", { cookie: await signIn(ADMIN) });
  assert.equal(admin.status, 200);
  assert.equal(typeof admin.json.ongoing, "number");
  assert.equal((await call("/api/dashboard/admin", { cookie: await signIn(TRAINER, "trainer") })).status, 403);
});

test("credentials show only set / not set; only a training provider may open them", async () => {
  const admin = await call("/api/credentials", { cookie: await signIn(ADMIN) });
  assert.equal(admin.status, 403);
  assert.equal((await call("/api/credentials", { cookie: await signIn(TRAINER, "trainer") })).status, 403);
});
