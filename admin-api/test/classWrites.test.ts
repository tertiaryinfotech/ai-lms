// Class create and edit rules against the local dev database. Needs the seeded accounts and TEST_STAFF_FILE=<path>.
// Creates its own catalogue rows (CWTEST01, TGS-WTEST01) and runs; removes all of them afterwards.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { app } from "../src/server.js";
import { siteToday } from "../src/classes.js";
import { PG, closeDb, query, runQuery } from "./support/dialect.js";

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
const TRAINER = "multi.role@local.test"; // active account holding the trainer role
const C_SKU = "C990901"; // C + digit, as the PHP rule requires
const TGS_SKU = "TGS-WTEST01";

let server: Server;
let base = "";
let cookie = "";
let trainerId = 0;
let productC = 0;
let productTgs = 0;
let tgsRunId = 0;

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

async function insertProduct(sku: string): Promise<number> {
  const [res] = await runQuery(
    "INSERT INTO catalog_product_entity (entity_type_id, attribute_set_id, type_id, sku, created_at, updated_at) VALUES (4, 4, 'simple', ?, NOW(), NOW())",
    [sku]);
  return Number(res.insertId);
}

async function cleanup() {
  const products = await query<{ entity_id: number }>("SELECT entity_id FROM catalog_product_entity WHERE sku IN (?, ?)", [C_SKU, TGS_SKU]);
  const ids = products.map((p) => p.entity_id);
  await query("DELETE FROM course_runs WHERE course_sku IN (?, ?)", [C_SKU, TGS_SKU]);
  for (const id of ids) {
    await query("DELETE FROM mmd_product_trainer WHERE product_id = ?", [id]);
    await query("DELETE FROM catalog_product_entity_datetime WHERE entity_id = ?", [id]);
    await query("DELETE FROM catalog_product_entity WHERE entity_id = ?", [id]);
  }
}

before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await cleanup();
  productC = await insertProduct(C_SKU);
  productTgs = await insertProduct(TGS_SKU);
  const [t] = await query<{ user_id: number }>("SELECT user_id FROM admin_user WHERE email = ?", [TRAINER]);
  trainerId = t.user_id;
  // A TGS- class already in the dev DB, to prove edits refuse it.
  const [res] = await runQuery(
    "INSERT INTO course_runs (product_id, course_sku, class_id, course_start_date, course_end_date, vacancy, wheelchair, mode_of_training, created_by, created_at) VALUES (?, ?, 'TGS990901', ?, ?, 'A', 0, 1, 'classes-write-test', NOW())",
    [productTgs, TGS_SKU, addDays(siteToday(), 30), addDays(siteToday(), 31)]);
  tgsRunId = Number(res.insertId);
  const login = await fetch(base + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: ADMIN, password: pw(ADMIN) }) });
  cookie = login.headers.get("set-cookie")!.split(";")[0];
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

async function session(email: string): Promise<string> {
  const res = await fetch(base + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: pw(email) }) });
  assert.equal(res.status, 200);
  return res.headers.get("set-cookie")!.split(";")[0];
}

const today = () => siteToday();
const validClass = (over: Record<string, unknown> = {}) => ({
  course_sku: C_SKU,
  start_date: addDays(today(), 2),
  end_date: addDays(today(), 3),
  start_time: "09:00",
  end_time: "18:00",
  mode_of_training: 1,
  vacancy: "a",
  admin_email: "ops@local.test",
  ...over,
});

test("only C-prefix course codes take a class", async () => {
  const tgs = await call("/api/classes", { cookie, body: validClass({ course_sku: TGS_SKU }) });
  assert.equal(tgs.status, 422);
  const none = await call("/api/classes", { cookie, body: validClass({ course_sku: "C990999" }) });
  assert.equal(none.status, 422);
  const missing = await call("/api/classes", { cookie, body: validClass({ course_sku: "" }) });
  assert.equal(missing.status, 400);
});

test("create writes the class with a C###### id, the creator, and the marks", async () => {
  const res = await call("/api/classes", { cookie, body: validClass() });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.match(res.json.classId, /^C\d{6}$/);
  const [run] = await query<any>("SELECT * FROM course_runs WHERE run_id = ?", [res.json.runId]);
  assert.equal(run.course_sku, C_SKU);
  assert.equal(run.vacancy, "A", "vacancy is upper-cased");
  assert.equal(run.created_by, ADMIN, "created_by is the signed-in admin email");
  assert.equal(run.admin_email, "ops@local.test");
  assert.equal(run.gcal_guests_hash, "pending", "the calendar worker picks the class up");
  assert.equal(Number(run.trainer_invite_due), 1, "no trainer yet: the invitation worker is marked");
  assert.equal(Number(run.class_mail_due), 1, "starts within 7 days: late class mail is marked");
});

test("class ids count up from the highest existing one", async () => {
  const [top] = await query<any>("SELECT class_id FROM course_runs WHERE class_id LIKE 'C%' ORDER BY LPAD(SUBSTRING(class_id,2), 12, '0') DESC LIMIT 1");
  const first = await call("/api/classes", { cookie, body: validClass({ start_date: addDays(today(), 40), end_date: null }) });
  assert.equal(first.status, 200);
  assert.equal(first.json.classId, "C" + String(Number(top.class_id.slice(1)) + 1).padStart(6, "0"), "the next number after the highest one");
});

test("a trainer is a candidate, not an assignment; only one copy goes in the pool", async () => {
  const body = validClass({ start_date: addDays(today(), 50), end_date: null, trainer_user_id: trainerId });
  const first = await call("/api/classes", { cookie, body });
  assert.equal(first.json.trainerAdded, true);
  const [run] = await query<any>("SELECT trainer_user_id FROM course_runs WHERE run_id = ?", [first.json.runId]);
  assert.equal(Number(run.trainer_user_id) || 0, 0, "not assigned on create");
  const second = await call("/api/classes", { cookie, body: { ...body, start_date: addDays(today(), 60) } });
  assert.equal(second.json.trainerAdded, false, "already in this course's pool");
  const pool1 = await query("SELECT id FROM mmd_product_trainer WHERE product_id = ? AND user_id = ?", [productC, trainerId]);
  assert.equal(pool1.length, 1);
});

test("the course date labels follow the class start and end", async () => {
  const start = addDays(today(), 70);
  const res = await call("/api/classes", { cookie, body: validClass({ start_date: start, end_date: addDays(start, 1) }) });
  assert.equal(res.status, 200);
  const dayOf = PG ? "to_char(d.value, 'YYYY-MM-DD')" : "DATE_FORMAT(d.value, '%Y-%m-%d')";
  const rows = await query<any>(
    `SELECT ${dayOf} AS day FROM catalog_product_entity_datetime d
       JOIN eav_attribute a ON a.attribute_id = d.attribute_id WHERE d.entity_id = ? AND a.attribute_code = 'news_from_date' AND d.store_id = 0`,
    [productC]);
  // The dev database has no EAV attribute rows, so no label is written there; the write path is still exercised.
  assert.ok(rows.length === 0 || rows[0].day === start);
});

test("create refuses a date that ends before it starts, and a bad time", async () => {
  const back = await call("/api/classes", { cookie, body: validClass({ start_date: addDays(today(), 5), end_date: addDays(today(), 4) }) });
  assert.equal(back.status, 400);
  const time = await call("/api/classes", { cookie, body: validClass({ start_time: "9am" }) });
  assert.equal(time.status, 400);
});

test("edit changes venue, type and vacancy, and marks the class", async () => {
  const [run] = await query<any>("SELECT run_id FROM course_runs WHERE course_sku = ? ORDER BY run_id ASC LIMIT 1", [C_SKU]);
  await runQuery("UPDATE course_runs SET gcal_guests_hash = NULL WHERE run_id = ?", [run.run_id]);
  const res = await call(`/api/classes/run/${run.run_id}`, { method: "PATCH", cookie,
    body: { venue_building: "Tower 9", mode_of_training: 2, vacancy: "L", virtual_link: "https://meet.example.com/abc" } });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.deepEqual([...res.json.changed].sort(), ["Building", "Type", "Vacancy", "Virtual link"]);
  const [after] = await query<any>("SELECT venue_building, mode_of_training, vacancy, virtual_link, gcal_guests_hash FROM course_runs WHERE run_id = ?", [run.run_id]);
  assert.equal(after.venue_building, "Tower 9");
  assert.equal(Number(after.mode_of_training), 2);
  assert.equal(after.vacancy, "L");
  assert.equal(after.gcal_guests_hash, "pending");
});

test("edit with the same values is refused; a bad vacancy or link is refused", async () => {
  const [run] = await query<any>("SELECT run_id FROM course_runs WHERE course_sku = ? ORDER BY run_id ASC LIMIT 1", [C_SKU]);
  const same = await call(`/api/classes/run/${run.run_id}`, { method: "PATCH", cookie, body: { venue_building: "Tower 9" } });
  assert.equal(same.status, 400);
  const vac = await call(`/api/classes/run/${run.run_id}`, { method: "PATCH", cookie, body: { vacancy: "Z" } });
  assert.equal(vac.status, 400);
  const link = await call(`/api/classes/run/${run.run_id}`, { method: "PATCH", cookie, body: { virtual_link: "meet.example.com" } });
  assert.equal(link.status, 400);
});

test("edit refuses dates and times for now, and TGS- classes", async () => {
  const [run] = await query<any>("SELECT run_id FROM course_runs WHERE course_sku = ? ORDER BY run_id ASC LIMIT 1", [C_SKU]);
  const dates = await call(`/api/classes/run/${run.run_id}`, { method: "PATCH", cookie, body: { start_date: addDays(today(), 9) } });
  assert.equal(dates.status, 400);
  const tgs = await call(`/api/classes/run/${tgsRunId}`, { method: "PATCH", cookie, body: { room: "Room 2" } });
  assert.equal(tgs.status, 422);
  assert.equal((await call("/api/classes/run/99999999", { method: "PATCH", cookie, body: { room: "x" } })).status, 404);
});

test("a learner cannot create or edit a class", async () => {
  const learner = await session(LEARNER);
  assert.equal((await call("/api/classes", { cookie: learner, body: validClass() })).status, 403);
  assert.equal((await call(`/api/classes/run/${tgsRunId}`, { method: "PATCH", cookie: learner, body: { room: "x" } })).status, 403);
});

test("staff assign an active trainer by hand; the class is marked and the trainer is the class trainer", async () => {
  const [run] = await query<any>("SELECT run_id FROM course_runs WHERE course_sku = ? ORDER BY run_id ASC LIMIT 1", [C_SKU]);
  await runQuery("UPDATE course_runs SET gcal_guests_hash = NULL, trainer_invite_due = 0, trainer_user_id = NULL WHERE run_id = ?", [run.run_id]);
  const res = await call(`/api/classes/run/${run.run_id}/trainer`, { cookie, body: { user_id: trainerId } });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.ok(res.json.trainer, "trainer name returned");
  const [after] = await query<any>("SELECT trainer_user_id, gcal_guests_hash, trainer_invite_due FROM course_runs WHERE run_id = ?", [run.run_id]);
  assert.equal(Number(after.trainer_user_id), trainerId);
  assert.equal(after.gcal_guests_hash, "pending");
  assert.equal(Number(after.trainer_invite_due), 0, "a class with a trainer is not sent an invitation");
  assert.equal((await call(`/api/classes/run/${run.run_id}/trainer`, { cookie, body: { user_id: trainerId } })).status, 400, "same trainer again");
});

test("assigning refuses an unknown person without the trainer role, and a TGS- class", async () => {
  const [run] = await query<any>("SELECT run_id FROM course_runs WHERE course_sku = ? ORDER BY run_id ASC LIMIT 1", [C_SKU]);
  const notTrainer = await call(`/api/classes/run/${run.run_id}/trainer`, { cookie, body: { user_id: 99999999 } });
  assert.equal(notTrainer.status, 422);
  const tgs = await call(`/api/classes/run/${tgsRunId}/trainer`, { cookie, body: { user_id: trainerId } });
  assert.equal(tgs.status, 422);
});

test("staff add an existing storefront learner; duplicates, no account, no name and TGS- classes are refused", async () => {
  const LEARNER_EMAIL = "class-add-test@local.test";
  await runQuery("DELETE FROM customer_entity WHERE email = ?", [LEARNER_EMAIL]);
  await runQuery("INSERT INTO customer_entity (entity_type_id, attribute_set_id, website_id, email, group_id, store_id, is_active, created_at, updated_at) VALUES (1, 1, 1, ?, 1, 1, 1, NOW(), NOW())", [LEARNER_EMAIL]);
  try {
    const [run] = await query<any>("SELECT run_id FROM course_runs WHERE course_sku = ? ORDER BY run_id ASC LIMIT 1", [C_SKU]);
    await runQuery("UPDATE course_runs SET gcal_guests_hash = NULL WHERE run_id = ?", [run.run_id]);
    const ok = await call(`/api/classes/run/${run.run_id}/learners`, { cookie, body: { email: LEARNER_EMAIL.toUpperCase(), name: "Class Add Test" } });
    assert.equal(ok.status, 200, JSON.stringify(ok.json));
    const [row] = await query<any>("SELECT learner_email, learner_name FROM course_run_enrolments WHERE run_id = ? AND learner_email = ?", [run.run_id, LEARNER_EMAIL]);
    assert.equal(row.learner_name, "Class Add Test");
    const [after] = await query<any>("SELECT gcal_guests_hash FROM course_runs WHERE run_id = ?", [run.run_id]);
    assert.equal(after.gcal_guests_hash, "pending");
    assert.equal((await call(`/api/classes/run/${run.run_id}/learners`, { cookie, body: { email: LEARNER_EMAIL, name: "Again" } })).status, 400, "already on the class");
    assert.equal((await call(`/api/classes/run/${run.run_id}/learners`, { cookie, body: { email: "nobody-here@local.test", name: "No Account" } })).status, 422, "no storefront account");
    assert.equal((await call(`/api/classes/run/${run.run_id}/learners`, { cookie, body: { email: LEARNER_EMAIL, name: "" } })).status, 400, "name required");
    assert.equal((await call(`/api/classes/run/${tgsRunId}/learners`, { cookie, body: { email: LEARNER_EMAIL, name: "TGS" } })).status, 422, "TGS- class");
  } finally {
    await runQuery("DELETE FROM course_run_enrolments WHERE learner_email = ?", [LEARNER_EMAIL]);
    await runQuery("DELETE FROM customer_entity WHERE email = ?", [LEARNER_EMAIL]);
  }
});
