// Admin Dashboard counts must match the class lists they summarise (same buckets, same rules).
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { adminDashboard, listClasses } from "../src/routeDb.js";
import { closeDb } from "./support/dialect.js";

after(async () => {
  await closeDb();
});

test("dashboard class counts equal the totals of the Ongoing, Upcoming and Completed Classes lists", async () => {
  const d = await adminDashboard();
  assert.match(d.today, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(d.ongoing, (await listClasses("ongoing", {})).total);
  assert.equal(d.upcoming, (await listClasses("upcoming", {})).total);
  assert.equal(d.completed, (await listClasses("completed", {})).total);
  assert.ok(d.learnersOngoing >= 0);
});
