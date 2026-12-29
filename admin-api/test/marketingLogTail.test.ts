// System → Cron Jobs → marketing pipeline log tail (read only). Uses a temporary file, so the real log is never touched.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { marketingLogTail, MARKETING_LOG_LINES } from "../src/cronJobs.js";

test("the last 30 lines of the log are returned, and the path is not", () => {
  const dir = mkdtempSync(join(tmpdir(), "mkt-log-test-"));
  try {
    const file = join(dir, "marketing-cron.log");
    const lines = Array.from({ length: 40 }, (_, i) => `line ${i + 1}`);
    writeFileSync(file, lines.join("\n") + "\n");
    const tail = marketingLogTail(file);
    assert.equal(tail.found, true);
    assert.equal(tail.lines.length, MARKETING_LOG_LINES);
    assert.equal(tail.lines[0], "line 11");
    assert.equal(tail.lines[tail.lines.length - 1], "line 40");
    assert.deepEqual(Object.keys(tail).sort(), ["found", "lines"], "no server path in the response");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a missing log is reported as not found, with no lines", () => {
  const dir = mkdtempSync(join(tmpdir(), "mkt-log-test-"));
  try {
    const tail = marketingLogTail(join(dir, "absent.log"));
    assert.deepEqual(tail, { found: false, lines: [] });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
