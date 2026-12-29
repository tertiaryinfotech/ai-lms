// Training Provider → API Summary (read only). Checks the endpoint documentation totals and that each key's status
// matches core_config_data. Sets one key in the dev database only if that key has no row yet, then removes it.
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { apiSummary } from "../src/routeDb.js";
import { closeDb, query } from "./support/dialect.js";

const KEY_PATH = "mmd_company/api/kael_review_key";
let seededKey = false;

after(async () => {
  if (seededKey) await query("DELETE FROM core_config_data WHERE path = ? AND scope = 'default' AND scope_id = 0", [KEY_PATH]);
  await closeDb();
});

test("the summary carries every documented endpoint, each with a title and a description", async () => {
  const s = await apiSummary();
  const endpoints = s.categories.flatMap((c) => c.endpoints);
  assert.equal(endpoints.length, s.endpointTotal);
  assert.equal(endpoints.length, 33, "33 endpoints, as the PHP panel documents them");
  assert.equal(s.categories.length, 6);
  for (const e of endpoints) {
    assert.ok(e.title && e.description && e.method, `endpoint ${e.path} has its fields`);
  }
  const planned = s.categories.find((c) => c.title === "Planned");
  assert.ok(planned && planned.endpoints.every((e) => e.path === "(not built)" && e.authKey === null));
});

test("each key reports Set only when its config row holds a value (no key text is returned)", async () => {
  const [existing] = await query<{ value: string | null }>("SELECT value FROM core_config_data WHERE path = ? AND scope = 'default' AND scope_id = 0", [KEY_PATH]);
  if (!existing) {
    await query("INSERT INTO core_config_data (scope, scope_id, path, value) VALUES ('default', 0, ?, 'TST-SECRET-990986')", [KEY_PATH]);
    seededKey = true;
  }
  const s = await apiSummary();
  const key = s.keys.find((k) => k.configPath === KEY_PATH);
  assert.ok(key, "the Reviews key is listed");
  assert.equal(key!.set, true, "a stored value reads as Set");
  assert.equal(JSON.stringify(s).includes("TST-SECRET-990986") || JSON.stringify(s).includes("0986"), false, "the key text never leaves the server");
});
