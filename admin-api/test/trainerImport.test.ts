// Trainer import against a local fake LMS and the local dev database. Needs the seeded accounts and nothing else.
// Creates accounts @import.test and gives learner.only the trainer role for one test; removes all of it afterwards.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { fetchLmsTrainers, splitName } from "../src/trainerImport.js";
import { importTrainers } from "../src/routeDb.js";
import { closeDb, query, runQuery } from "./support/dialect.js";

const LEARNER = "learner.only@local.test";
const NEW_EMAIL = "new.trainer@import.test";
const NEW_ADMIN = "new.admin@import.test";
const NEW_LEARNER_ONLY = "lms-learner@import.test";

let server: Server;
let base = "";
let learnerId = 0;
let mode: "ok" | "unauthorised" = "ok";

const payload = [
  { email: NEW_EMAIL, full_name: "Ng Mei Ling Jane", roles: ["Trainer", "Admin"], account_status: "active", tel: "91234567" },
  { email: NEW_ADMIN, full_name: "Solo", roles: ["Admin"], account_status: "inactive" },
  { email: LEARNER, full_name: "Learner Only", roles: ["Trainer"], account_status: "active" },
  { email: "not-an-email", full_name: "Bad" },
  { email: NEW_LEARNER_ONLY, full_name: "Only Learner", roles: ["Learner"], account_status: "active" },
];

async function idOf(email: string): Promise<number> {
  const rows = await query<{ user_id: number }>("SELECT user_id FROM admin_user WHERE email = ?", [email]);
  return rows[0]?.user_id ?? 0;
}

async function rolesOf(userId: number) {
  return query<{ role_code: string; is_primary: number }>(
    "SELECT role_code, is_primary FROM mmd_user_role_map WHERE user_id = ? ORDER BY role_code", [userId]);
}

before(async () => {
  learnerId = await idOf(LEARNER);
  server = createServer((req, res) => {
    const ok = req.headers["x-api-key"] === "import-test-key" && mode === "ok";
    res.writeHead(ok ? 200 : 401, { "content-type": "application/json" });
    res.end(JSON.stringify(ok ? { success: true, data: payload } : { success: false, error: "Invalid API key" }));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

after(async () => {
  delete process.env.TRAINER_IMPORT_LMS_URL;
  delete process.env.TRAINER_IMPORT_API_KEY;
  server.close();
  const ids = [await idOf(NEW_EMAIL), await idOf(NEW_ADMIN), await idOf(NEW_LEARNER_ONLY)].filter(Boolean);
  for (const id of ids) {
    await query("DELETE FROM admin_role WHERE user_id = ? AND role_type = 'U'", [id]);
    await query("DELETE FROM mmd_user_role_map WHERE user_id = ?", [id]);
    await query("DELETE FROM admin_user WHERE user_id = ?", [id]);
  }
  if (learnerId) await query("DELETE FROM mmd_user_role_map WHERE user_id = ? AND role_code = 'trainer'", [learnerId]);
  await closeDb();
});

test("names split at the first space; one word gets '-'", () => {
  assert.deepEqual(splitName("Ng Mei Ling Jane"), ["Ng", "Mei Ling Jane"]);
  assert.deepEqual(splitName("Solo"), ["Solo", "-"]);
});

test("no LMS URL or key: the fetch refuses to run", async () => {
  delete process.env.TRAINER_IMPORT_LMS_URL;
  delete process.env.TRAINER_IMPORT_API_KEY;
  await assert.rejects(fetchLmsTrainers(), /not configured/);
});

test("a wrong key is reported with the LMS message", async () => {
  process.env.TRAINER_IMPORT_LMS_URL = base;
  process.env.TRAINER_IMPORT_API_KEY = "wrong";
  await assert.rejects(fetchLmsTrainers(), /Invalid API key/);
});

test("import creates new accounts with mapped roles and the highest role as primary", async () => {
  process.env.TRAINER_IMPORT_LMS_URL = `${base}/`;
  process.env.TRAINER_IMPORT_API_KEY = "import-test-key";
  const list = await fetchLmsTrainers();
  assert.equal(list.length, payload.length);

  const summary = await importTrainers(list);
  assert.equal(summary.fetched, 5);
  assert.equal(summary.created, 3);
  assert.equal(summary.errors, 0);
  assert.equal(summary.skipped, 1); // the bad email only; learner.only gets the trainer role instead
  assert.equal(summary.rolesAdded, 5); // new Trainer+Admin (2), new Admin (1), learner.only trainer (1), new Learner (1)

  const id = await idOf(NEW_EMAIL);
  const [au] = await query<{ firstname: string; lastname: string; is_active: number; tel: string }>(
    "SELECT firstname, lastname, is_active, tel FROM admin_user WHERE user_id = ?", [id]);
  assert.equal(au.firstname, "Ng");
  assert.equal(au.lastname, "Mei Ling Jane");
  assert.equal(au.is_active, 1);
  assert.equal(au.tel, "91234567");
  assert.deepEqual(await rolesOf(id), [
    { role_code: "admin", is_primary: 1 },
    { role_code: "trainer", is_primary: 0 },
  ]);

  const inactive = await idOf(NEW_ADMIN);
  const [solo] = await query<{ is_active: number }>("SELECT is_active FROM admin_user WHERE user_id = ?", [inactive]);
  assert.equal(solo.is_active, 0);
});

test("an existing account only gets the trainer role; its other roles are kept", async () => {
  const roles = await rolesOf(learnerId);
  assert.ok(roles.some((r) => r.role_code === "learner"), "learner role still there");
  assert.ok(roles.some((r) => r.role_code === "trainer"), "trainer role added");
  assert.equal(roles.find((r) => r.role_code === "trainer")!.is_primary, 0);
});

test("a second run creates no accounts; a third run adds nothing", async () => {
  const again = await importTrainers(payload);
  assert.equal(again.created, 0);
  // NEW_ADMIN and NEW_LEARNER_ONLY were not trainers yet, so the same rule adds the trainer role to them.
  assert.equal(again.rolesAdded, 2);
  const third = await importTrainers(payload);
  assert.equal(third.created, 0);
  assert.equal(third.rolesAdded, 0);
});
