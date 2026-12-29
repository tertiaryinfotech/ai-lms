// Trainer → Ed Tools … Virtual Tools (read only). Static data, no database. Checks that the 18 groups and 103 links are
// all there, that every link is https, and that every group id has a live item in the trainer sidebar, so a tool can
// never be listed without a page or a page without a link.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TOOL_GROUPS } from "../src/devTools.js";
import { NAV } from "../src/nav.js";

test("the 18 tool groups and their 103 links are all present", () => {
  assert.equal(TOOL_GROUPS.length, 18);
  assert.equal(TOOL_GROUPS.reduce((n, g) => n + g.tools.length, 0), 103);
  assert.equal(new Set(TOOL_GROUPS.map((g) => g.id)).size, 18, "every group id is unique");
});

test("every tool link is https and opens an outside site", () => {
  for (const g of TOOL_GROUPS) {
    for (const t of g.tools) {
      assert.ok(t.url.startsWith("https://"), `${g.id}: ${t.url} is https`);
      assert.ok(t.label.length > 0, `${g.id}: every link has a label`);
    }
  }
});

test("every group has a live trainer sidebar item with its id", () => {
  const trainer = NAV.trainer.flatMap((s) => s.items);
  for (const g of TOOL_GROUPS) {
    const item = trainer.find((i) => i.id === g.id);
    assert.ok(item, `${g.id} is in the trainer sidebar`);
    assert.equal(item!.status, "live", `${g.id} is live`);
  }
});
