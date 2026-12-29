// Admin Calendar rules against the local dev database. Needs TEST_STAFF_FILE=<path>. Uses its own C990902 fixtures.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { app } from "../src/server.js";
import { siteToday } from "../src/classes.js";
import { closeDb, query, runQuery } from "./support/dialect.js";

const passwords = new Map<string, string>();
for (const line of readFileSync(process.env.TEST_STAFF_FILE ?? "", "utf8").split("\n")) {
  const [email, password] = line.split("\t");
  if (email && password) passwords.set(email, password);
}
const pw = (email: string) => passwords.get(email) ?? (() => { throw new Error(`no test password for ${email}`); })();
const SKU = "C990902";
const addDays = (day: string, n: number) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

let server: Server;
let base = "";
let cookie = "";
let learnerCookie = "";
let withLearners = 0;
let noLearners = 0;
const today = siteToday();
const start = addDays(today, 100);
const end = addDays(start, 2);

async function cleanup() {
  const runs = await query<{ run_id: number }>("SELECT run_id FROM course_runs WHERE course_sku = ?", [SKU]);
  for (const { run_id } of runs) {
    await query("DELETE FROM course_run_enrolments WHERE run_id = ?", [run_id]);
    await query("DELETE FROM course_runs WHERE run_id = ?", [run_id]);
  }
  await query("DELETE FROM catalog_product_entity WHERE sku = ?", [SKU]);
}

before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await cleanup();
  await runQuery("INSERT INTO catalog_product_entity (entity_type_id, attribute_set_id, type_id, sku, created_at, updated_at) VALUES (4,4,'simple',?,NOW(),NOW())", [SKU]);
  const [p] = await query<{ entity_id: number }>("SELECT entity_id FROM catalog_product_entity WHERE sku = ?", [SKU]);
  const mk = async (cid: string, from: string, to: string) => (await runQuery(
    "INSERT INTO course_runs (product_id, course_sku, class_id, course_start_date, course_end_date, course_start_time, course_end_time, vacancy, wheelchair, mode_of_training, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'A', 0, 1, 'calendar-test', NOW())",
    [p.entity_id, SKU, cid, start, end, from, to]))[0].insertId as number;
  withLearners = await mk("CCAL0001", "09:00:00", "13:00:00");
  noLearners = await mk("CCAL0002", "14:00:00", "16:00:00");
  await runQuery("INSERT INTO course_run_enrolments (product_id, run_id, learner_email, learner_name, created_at) VALUES (?, ?, 'cal-learner@local.test', 'Cal Learner', NOW())", [p.entity_id, withLearners]);
  cookie = await session("admin.single@local.test");
  learnerCookie = await session("learner.only@local.test");
});

after(async () => {
  await cleanup();
  server.close();
  await closeDb();
});

async function session(email: string): Promise<string> {
  const res = await fetch(base + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: pw(email) }) });
  assert.equal(res.status, 200);
  return res.headers.get("set-cookie")!.split(";")[0];
}

async function get(path: string, c: string) {
  const res = await fetch(base + path, { headers: { cookie: c } });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as any };
}

test("a class with learners shows one chip per class day; an empty class is left out", async () => {
  const res = await get(`/api/calendar?start=${start}&end=${end}`, cookie);
  assert.equal(res.status, 200);
  const mine = res.json.days.filter((d: any) => d.runId === withLearners);
  assert.deepEqual(mine.map((d: any) => d.date), [start, addDays(start, 1), end]);
  assert.equal(mine[0].start, "09:00");
  assert.equal(mine[2].dayNumber, 3);
  assert.ok(!res.json.days.some((d: any) => d.runId === noLearners), "no learners: not on the calendar");
  const cls = res.json.classes.find((c: any) => c.runId === withLearners);
  assert.equal(cls.enrolled, 1);
  assert.equal(cls.mode, "Classroom");
});

test("a range can be narrowed and a range over 62 days or reversed is refused", async () => {
  const one = await get(`/api/calendar?start=${start}&end=${start}`, cookie);
  assert.equal(one.json.days.filter((d: any) => d.runId === withLearners).length, 1);
  assert.equal((await get(`/api/calendar?start=${start}&end=${addDays(start, 70)}`, cookie)).status, 400);
  assert.equal((await get(`/api/calendar?start=${end}&end=${start}`, cookie)).status, 400);
  assert.equal((await get(`/api/calendar?start=bad&end=${end}`, cookie)).status, 400);
});

test("a learner gets the learner calendar (not the admin one), and no session is refused", async () => {
  const res = await get(`/api/calendar?start=${start}&end=${end}`, learnerCookie);
  assert.equal(res.status, 200);
  assert.ok(res.json.classes.every((c: any) => c.status === "Confirmed"), "learner sees confirmed classes only");
  assert.equal((await get(`/api/calendar?start=${start}&end=${end}`, "")).status, 401);
});

async function trainerSession(): Promise<string> {
  const login = await fetch(base + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "multi.role@local.test", password: pw("multi.role@local.test") }) });
  assert.equal(login.status, 200);
  const c = login.headers.get("set-cookie")!.split(";")[0];
  const role = await fetch(base + "/api/auth/role", { method: "POST", headers: { "content-type": "application/json", cookie: c }, body: JSON.stringify({ role: "trainer" }) });
  assert.equal(role.status, 200);
  return c;
}

test("trainer and learner views show only classes they are on, confirmed only; holidays are listed", async () => {
  const [trainer] = await query<{ user_id: number }>("SELECT user_id FROM admin_user WHERE email = 'multi.role@local.test'");
  // Assign the trainer to the class with learners; add the learner account to it.
  await runQuery("UPDATE course_runs SET trainer_user_id = ? WHERE run_id = ?", [trainer.user_id, withLearners]);
  const [p] = await query<{ product_id: number }>("SELECT product_id FROM course_runs WHERE run_id = ?", [withLearners]);
  await runQuery("INSERT INTO course_run_enrolments (product_id, run_id, learner_email, learner_name, created_at) SELECT ?, ?, 'learner.only@local.test', 'Learner Only', NOW() FROM (SELECT 1 AS one) x WHERE NOT EXISTS (SELECT 1 FROM course_run_enrolments WHERE product_id = ? AND run_id = ? AND learner_email = 'learner.only@local.test')", [p.product_id, withLearners, p.product_id, withLearners]);

  const tCookie = await trainerSession();
  const tRes = await get(`/api/calendar?start=${start}&end=${end}`, tCookie);
  assert.equal(tRes.status, 200);
  assert.ok(tRes.json.classes.some((c: any) => c.runId === withLearners), "trainer sees their class");
  assert.ok(!tRes.json.classes.some((c: any) => c.runId === noLearners), "not theirs");

  const lRes = await get(`/api/calendar?start=${start}&end=${end}`, learnerCookie);
  assert.equal(lRes.status, 200, "learner.only is a learner");
  const mine = lRes.json.classes.find((c: any) => c.runId === withLearners);
  assert.ok(mine, "learner sees the class they are registered on");
  assert.equal(mine.status, "Confirmed");

  const holi = await get(`/api/calendar?start=2027-04-30&end=2027-05-02`, cookie);
  assert.ok(holi.json.holidays.some((h: any) => h.date === "2027-05-01" && h.name === "Labour Day"));
});
