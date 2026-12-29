// System → Manage Currency → Symbols (read only) against the local dev database. Stores one custom symbol in the default
// scope, reads it back, then puts the previous value (or removes the row) exactly as it was.
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { currencySymbols } from "../src/routeDb.js";
import { closeDb, query } from "./support/dialect.js";

const PATH = "currency/options/customsymbol";
let before0: string | null | undefined;

before(async () => {
  const [row] = await query<{ value: string | null }>("SELECT value FROM core_config_data WHERE scope = 'default' AND scope_id = 0 AND path = ?", [PATH]);
  before0 = row ? row.value : undefined;
  // a PHP-serialized array: { "TST": "T$" } ("T$" is two bytes)
  const value = 'a:1:{s:3:"TST";s:2:"T$";}';
  await query("DELETE FROM core_config_data WHERE scope = 'default' AND scope_id = 0 AND path = ?", [PATH]);
  await query("INSERT INTO core_config_data (scope, scope_id, path, value) VALUES ('default', 0, ?, ?)", [PATH, value]);
});

after(async () => {
  await query("DELETE FROM core_config_data WHERE scope = 'default' AND scope_id = 0 AND path = ?", [PATH]);
  if (before0 !== undefined) {
    await query("INSERT INTO core_config_data (scope, scope_id, path, value) VALUES ('default', 0, ?, ?)", [PATH, before0]);
  }
  await closeDb();
});

test("custom currency symbols are read from the serialized config value", async () => {
  const rows = await currencySymbols();
  assert.deepEqual(rows, [{ code: "TST", symbol: "T$" }]);
});
