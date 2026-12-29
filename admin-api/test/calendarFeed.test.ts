// Calendar slice 4 additions against the local dev database: TMS handover sessions and status, the trainer's legacy
// email match, and the signed ICS feed. Needs the seeded accounts, TEST_STAFF_FILE, nothing else.
// Creates two products (C990906, C990907), two classes, a handover link, a trainer option row; removes them afterwards.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { app } from "../src/server.js";
import { calendarFor } from "../src/routeDb.js";
import { feedPath, signatureMatches } from "../src/ics.js";
import { buildIcs, feedAllowed } from "../src/routeDb.js";
import { siteToday } from "../src/classes.js";
import { closeDb, query, runQuery } from "./support/dialect.js";

const TRAINER = "multi.role@local.test";
const LEARNER_A = "feed.learner.a@calendar.test";
const LEARNER_B = "feed.learner.b@calendar.test";
const LEARNER_ONLY = "learner.only@local.test";
const SECRET = "feed-test-secret";

let server: Server;
let base = "";
let trainerId = 0;
let trainerEmail = "";
let runA = 0;
let runB = 0;
let learnerOnlyId = 0;

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

async function product(sku: string): Promise<number> {
  const [p] = await query<{ entity_id: number }>("SELECT entity_id FROM catalog_product_entity WHERE sku = ?", [sku]);
  if (p) return p.entity_id;
  const [res] = await runQuery(
    "INSERT INTO catalog_product_entity (entity_type_id, attribute_set_id, type_id, sku, created_at, updated_at) VALUES (4, 4, 'simple', ?, NOW(), NOW())", [sku]);
  return Number(res.insertId);
}

async function run(classId: string, productId: number, start: string, end: string, trainerUser: number, trainerOption: number): Promise<number> {
  const [res] = await runQuery(
    "INSERT INTO course_runs (product_id, course_sku, class_id, course_start_date, course_end_date, course_start_time, course_end_time, vacancy, wheelchair, mode_of_training, trainer_user_id, trainer_option_id, created_by, created_at) VALUES (?, ?, ?, ?, ?, '09:00:00', '17:00:00', 'A', 0, 1, ?, ?, 'feed-test', NOW())",
    [productId, classId, classId, start, end, trainerUser, trainerOption]);
  return Number(res.insertId);
}

before(async () => {
  process.env.CALENDAR_FEED_SECRET = SECRET;
  process.env.SITE_TIMEZONE = "Asia/Singapore";
  const [t] = await query<{ user_id: number; email: string }>("SELECT user_id, email FROM admin_user WHERE email = ?", [TRAINER]);
  trainerId = t.user_id;
  trainerEmail = t.email;
  const [lo] = await query<{ user_id: number }>("SELECT user_id FROM admin_user WHERE email = ?", [LEARNER_ONLY]);
  learnerOnlyId = lo.user_id;

  const today = siteToday();
  const pA = await product("C990906");
  const pB = await product("C990907");
  runA = await run("C990906", pA, addDays(today, 10), addDays(today, 11), trainerId, 0);
  runB = await run("C990907", pB, addDays(today, 20), addDays(today, 20), 0, 990907);
  await runQuery("INSERT INTO course_run_enrolments (product_id, run_id, learner_email, learner_name, created_at) VALUES (?, ?, ?, 'Feed A', NOW())", [pA, runA, LEARNER_A]);
  await runQuery("INSERT INTO course_run_enrolments (product_id, run_id, learner_email, learner_name, created_at) VALUES (?, ?, ?, 'Feed B', NOW())", [pB, runB, LEARNER_B]);
  // Handover sessions for class A: two days, with the TMS times.
  const sessions = [
    { date: addDays(today, 10), start_time: "09:00:00", end_time: "12:00:00" },
    { date: addDays(today, 11), start_time: "13:00:00", end_time: "17:00:00" },
  ];
  await runQuery(
    "INSERT INTO mmd_tms_run_link (provider_id, source_run_key, run_id, course_code, revision, snapshot_hash, active, sessions_json, synced_at) VALUES (1, ?, ?, 'C990906', 1, 'feed-test', 1, ?, NOW())",
    [`feed-test-${runA}`, runA, JSON.stringify(sessions)]);
  // Legacy trainer link: a courses_trainers option row carrying the trainer's email.
  await runQuery(
    "INSERT INTO courses_trainers (relation_id, email, profile_image, status, title) VALUES (990907, ?, '', 1, 'feed-test')", [trainerEmail]);

  server = createServer(app);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  delete process.env.CALENDAR_FEED_SECRET;
  server.close();
  await query("DELETE FROM mmd_tms_run_link WHERE run_id = ?", [runA]);
  await query("DELETE FROM course_run_enrolments WHERE run_id IN (?, ?)", [runA, runB]);
  await query("DELETE FROM course_runs WHERE class_id IN ('C990906', 'C990907')");
  await query("DELETE FROM courses_trainers WHERE relation_id = 990907 AND title = 'feed-test'");
  await query("DELETE FROM catalog_product_entity WHERE sku IN ('C990906', 'C990907')");
  await closeDb();
});

test("the handover sessions set the class days and their times", async () => {
  const today = siteToday();
  const cal = await calendarFor({ mode: "trainer", userId: trainerId, email: trainerEmail }, addDays(today, 9), addDays(today, 12));
  const days = cal.days.filter((d) => d.runId === runA).sort((a, b) => a.date.localeCompare(b.date));
  assert.deepEqual(days.map((d) => [d.date, d.start, d.end, d.dayNumber]), [
    [addDays(today, 10), "09:00", "12:00", 1],
    [addDays(today, 11), "13:00", "17:00", 2],
  ]);
});

test("a trainer named only by the legacy courses_trainers email sees the class", async () => {
  const today = siteToday();
  const cal = await calendarFor({ mode: "trainer", userId: trainerId, email: trainerEmail }, addDays(today, 19), addDays(today, 21));
  assert.ok(cal.classes.some((c) => c.classId === "C990907"), "class B is on the trainer's calendar");
});

test("a TMS-switched-off handover makes the class Cancelled on the trainer's calendar", async () => {
  const today = siteToday();
  await query("UPDATE mmd_tms_run_link SET active = 0 WHERE run_id = ?", [runA]);
  try {
    const cal = await calendarFor({ mode: "trainer", userId: trainerId, email: trainerEmail }, addDays(today, 9), addDays(today, 12));
    assert.equal(cal.classes.find((c) => c.runId === runA)?.status, "Cancelled");
  } finally {
    await query("UPDATE mmd_tms_run_link SET active = 1 WHERE run_id = ?", [runA]);
  }
});

test("the ICS feed has one event per class day at the site's local time, in UTC", async () => {
  const today = siteToday();
  const ics = await buildIcs(trainerId, "trainer", trainerEmail);
  assert.ok(ics.startsWith("BEGIN:VCALENDAR"));
  assert.ok(ics.trimEnd().endsWith("END:VCALENDAR"));
  const day1 = addDays(today, 10).replace(/-/g, "");
  // 09:00 in Singapore (UTC+8) is 01:00 UTC the same day.
  assert.ok(ics.includes(`UID:class-${runA}-${day1}@`), "day 1 event");
  assert.ok(ics.includes(`DTSTART:${day1}T010000Z`), "09:00 Singapore is 01:00 UTC");
  assert.ok(ics.includes("SUMMARY:C990906 · "), "class summary");
  assert.ok(ics.includes("(Day 1/2)") && ics.includes("(Day 2/2)"), "day numbers");
});

test("the feed link is signed, and a wrong signature is refused over HTTP", async () => {
  const path = feedPath(trainerId, "trainer");
  assert.ok(path.startsWith(`/api/calendar/ics/u/${trainerId}/m/trainer/k/`));
  assert.ok(signatureMatches(trainerId, "trainer", path.split("/k/")[1]));
  assert.ok(!signatureMatches(trainerId, "trainer", "0".repeat(32)));

  const bad = await fetch(`${base}/api/calendar/ics/u/${trainerId}/m/trainer/k/${"0".repeat(32)}`);
  assert.equal(bad.status, 403);
  const good = await fetch(base + path);
  assert.equal(good.status, 200);
  assert.match(good.headers.get("content-type") ?? "", /text\/calendar/);
  assert.ok((await good.text()).includes("BEGIN:VCALENDAR"));
});

test("a feed is refused when the account no longer holds the role", async () => {
  assert.equal(await feedAllowed(learnerOnlyId, "trainer"), null);
  assert.ok(await feedAllowed(trainerId, "trainer"));
});
