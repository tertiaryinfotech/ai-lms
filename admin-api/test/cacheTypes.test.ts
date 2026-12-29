// Cache Management list (read only). The setting of a type comes from core_cache_option: 1 = Enabled, 0 = Disabled,
// no row = Not set. The test sets one row for a known type and restores the table exactly as it was.
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { declaredCacheTypes } from "../src/cacheTypes.js";
import { listCacheTypes } from "../src/routeDb.js";
import { closeDb, query } from "./support/dialect.js";

const CODE = "mmdsys";
let hadRow = false;
let savedValue = 0;

before(async () => {
  const rows = await query<{ value: number }>("SELECT value FROM core_cache_option WHERE code = ?", [CODE]);
  hadRow = rows.length > 0;
  savedValue = Number(rows[0]?.value ?? 0);
});

after(async () => {
  if (hadRow) await query("UPDATE core_cache_option SET value = ? WHERE code = ?", [savedValue, CODE]);
  else await query("DELETE FROM core_cache_option WHERE code = ?", [CODE]);
  await closeDb();
});

test("the declared cache types come from the module config files", () => {
  const types = declaredCacheTypes();
  assert.ok(types.has("config"));
  assert.ok(types.has("mmd_fpc"));
  assert.equal(types.get("config")!.label, "Configuration");
});

test("a type with no saved row is Not set, and a saved row shows Enabled or Disabled", async () => {
  await query("DELETE FROM core_cache_option WHERE code = ?", [CODE]);
  let row = (await listCacheTypes()).find((r) => r.code === CODE);
  assert.ok(row);
  assert.equal(row!.setting, "Not set");

  await query("INSERT INTO core_cache_option (code, value) VALUES (?, 0)", [CODE]);
  row = (await listCacheTypes()).find((r) => r.code === CODE);
  assert.equal(row!.setting, "Disabled");

  await query("UPDATE core_cache_option SET value = 1 WHERE code = ?", [CODE]);
  row = (await listCacheTypes()).find((r) => r.code === CODE);
  assert.equal(row!.setting, "Enabled");
});

test("the search matches the type code or label", async () => {
  const hit = await listCacheTypes({ q: "Full Page" });
  assert.ok(hit.some((r) => r.code === "mmd_fpc"));
  const miss = await listCacheTypes({ q: "no-such-cache-xyz" });
  assert.equal(miss.length, 0);
});
