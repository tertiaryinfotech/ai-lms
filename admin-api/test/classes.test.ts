// Class lists and roster rules against the local dev database. Needs the seeded accounts
// (scripts/seed-test-staff.mjs) and TEST_STAFF_FILE=<path>. Creates and removes its own runs (created_by = classes-test).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { app } from "../src/server.js";
import { classStatus, siteToday } from "../src/classes.js";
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

const ADMIN = "admin.single@local.test";
const LEARNER = "learner.only@local.test";
const TAG = "classes-test";
const TEST_PRODUCT = 990001; // no catalog row: the list shows "(deleted product)", which is fine for these rules

let server: Server;
let base = "";
const ids: Record<string, number> = {};

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

async function insertRun(key: string, start: string, end: string, classId: string, trainerUserId: number | null) {
  const [res] = await runQuery(
    `INSERT INTO course_runs (product_id, course_sku, class_id, course_start_date, course_end_date,
        trainer_user_id, vacancy, wheelchair, mode_of_training, created_by, created_at)
     VALUES (?, 'CTEST01', ?, ?, ?, ?, 'Y', 0, 0, ?, NOW())`,
    [TEST_PRODUCT, classId, start, end, trainerUserId, TAG],
  );
  ids[key] = Number(res.insertId);
}

async function enrol(runKey: string, email: string, name: string) {
  await runQuery(
    `INSERT INTO course_run_enrolments (product_id, run_id, learner_email, learner_name, learner_nric, created_at)
     VALUES (?, ?, ?, ?, 'S1234567D', NOW())`,
    [TEST_PRODUCT, ids[runKey], email, name],
  );
}

async function cleanup() {
  const runs = await query<{ run_id: number }>("SELECT run_id FROM course_runs WHERE created_by = ?", [TAG]);
  for (const { run_id } of runs) {
    await query("DELETE FROM course_run_enrolments WHERE run_id = ?", [run_id]);
    await query("DELETE FROM course_run_trainer_invitations WHERE run_id = ?", [run_id]);
    await query("DELETE FROM course_runs WHERE run_id = ?", [run_id]);
  }
}

before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await cleanup();

  const today = siteToday();
  const [admin] = await query<{ user_id: number }>("SELECT user_id FROM admin_user WHERE email = ?", [ADMIN]);
  await insertRun("ongoing", addDays(today, -2), addDays(today, 2), "CTST-ONGOING", admin.user_id);
  await enrol("ongoing", "class-learner-a@local.test", "Learner A");
  await insertRun("upcoming", addDays(today, 10), addDays(today, 12), "CTST-UPCOMING", null);
  await enrol("upcoming", "class-learner-b@local.test", "Learner B");
  await insertRun("empty-past", addDays(today, -5), addDays(today, -3), "CTST-EMPTYPAST", null);
  await insertRun("empty-future", addDays(today, 20), addDays(today, 21), "CTST-EMPTYFUT", null);
  await insertRun("done", addDays(today, -10), addDays(today, -8), "CTST-DONE", null);
  await enrol("done", "class-learner-c@local.test", "Learner C");
});

after(async () => {
  await cleanup();
  server.close();
  await closeDb();
});

async function call(path: string, init: { method?: string; body?: unknown; cookie?: string } = {}) {
  const res = await fetch(base + path, {
    method: init.method ?? (init.body !== undefined ? "POST" : "GET"),
    headers: { "content-type": "application/json", ...(init.cookie ? { cookie: init.cookie } : {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as any };
}

// Sign in and keep the session cookie.
async function session(email: string): Promise<string> {
  const res = await fetch(base + "/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: pw(email) }),
  });
  assert.equal(res.status, 200, `sign-in failed for ${email}`);
  return res.headers.get("set-cookie")!.split(";")[0];
}

const rowFor = (json: any, runKey: string) => json.rows.find((r: any) => r.runId === ids[runKey]);

test("status rules match the PHP classStatus", () => {
  assert.equal(classStatus(true, 3, "2020-01-01", "2026-01-01"), "Confirmed");
  assert.equal(classStatus(false, 3, "2020-01-01", "2026-01-01"), "Pending");
  assert.equal(classStatus(false, 0, "2030-01-01", "2026-01-01"), "Pending");
  assert.equal(classStatus(false, 0, "2025-01-01", "2026-01-01"), "Cancelled");
  assert.equal(classStatus(true, 0, "2026-01-01", "2026-01-01"), "Cancelled");
  assert.equal(classStatus(true, 0, null, "2026-01-01"), "Pending");
});

test("buckets split on the site date and keep their order", async () => {
  const cookie = await session(ADMIN);
  const upcoming = await call("/api/classes/upcoming", { cookie });
  assert.equal(upcoming.status, 200);
  assert.ok(rowFor(upcoming.json, "upcoming"));
  assert.ok(rowFor(upcoming.json, "empty-future"));
  assert.ok(!rowFor(upcoming.json, "ongoing"));
  const dates = upcoming.json.rows.map((r: any) => r.startDate);
  assert.deepEqual([...dates].sort(), dates, "upcoming runs soonest first");

  const ongoing = await call("/api/classes/ongoing", { cookie });
  assert.ok(rowFor(ongoing.json, "ongoing"));
  assert.ok(!rowFor(ongoing.json, "done"));

  const completed = await call("/api/classes/completed", { cookie });
  assert.ok(rowFor(completed.json, "done"));
  assert.ok(rowFor(completed.json, "empty-past"));
  assert.ok(!rowFor(completed.json, "ongoing"));
});

test("statuses: confirmed with trainer and learners, pending with learners but no trainer, cancelled when empty and past", async () => {
  const cookie = await session(ADMIN);
  const ongoing = await call("/api/classes/ongoing", { cookie });
  const a = rowFor(ongoing.json, "ongoing");
  assert.equal(a.status, "Confirmed");
  assert.equal(a.learners, 1);
  assert.ok(a.trainer, "trainer name shown");

  const upcoming = await call("/api/classes/upcoming", { cookie });
  assert.equal(rowFor(upcoming.json, "upcoming").status, "Pending");
  assert.equal(rowFor(upcoming.json, "empty-future").status, "Pending");

  const completed = await call("/api/classes/completed", { cookie });
  assert.equal(rowFor(completed.json, "empty-past").status, "Cancelled");
  assert.equal(rowFor(completed.json, "done").status, "Pending", "learner present, no trainer");
});

test("search by class code narrows the list and is escaped", async () => {
  const cookie = await session(ADMIN);
  const hit = await call(`/api/classes/all?q=${encodeURIComponent(`CTST-UPCOMING`)}`, { cookie });
  assert.equal(hit.status, 200);
  assert.ok(hit.json.rows.some((r: any) => r.runId === ids["upcoming"]));
  assert.ok(hit.json.rows.every((r: any) => r.classId.includes("CTST-UPCOMING") || r.courseCode.includes("CTST-UPCOMING") || r.courseTitle.includes("CTST-UPCOMING")));
  const wildcard = await call(`/api/classes/all?q=${encodeURIComponent("%")}`, { cookie });
  assert.equal(wildcard.json.rows.length, 0, "a bare % matches nothing");
});

test("page past the end clamps to the last page; unknown bucket is 404", async () => {
  const cookie = await session(ADMIN);
  const res = await call("/api/classes/all?page=99999", { cookie });
  assert.equal(res.status, 200);
  assert.equal(res.json.page, res.json.pages);
  assert.equal((await call("/api/classes/archived", { cookie })).status, 404);
});

test("roster shows name and email and never the NRIC", async () => {
  const cookie = await session(ADMIN);
  const res = await call(`/api/classes/run/${ids["ongoing"]}`, { cookie });
  assert.equal(res.status, 200);
  assert.equal(res.json.run.status, "Confirmed");
  assert.deepEqual(res.json.learners.map((l: any) => l.email), ["class-learner-a@local.test"]);
  assert.equal(JSON.stringify(res.json).includes("S1234567D"), false, "NRIC must not leave the API");
  assert.ok(res.json.trainer?.email, "trainer email shown");
});

test("unknown or invalid class id is 404", async () => {
  const cookie = await session(ADMIN);
  assert.equal((await call("/api/classes/run/99999999", { cookie })).status, 404);
  assert.equal((await call("/api/classes/run/abc", { cookie })).status, 404);
});

test("a learner cannot open the class lists", async () => {
  const cookie = await session(LEARNER);
  assert.equal((await call("/api/classes/all", { cookie })).status, 403);
});

test("no session is 401", async () => {
  assert.equal((await call("/api/classes/all")).status, 401);
});
