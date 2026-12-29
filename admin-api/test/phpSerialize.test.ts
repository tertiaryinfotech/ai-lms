// Pure tests for the PHP serialize() reader (no database).
import { test } from "node:test";
import assert from "node:assert/strict";
import { phpUnserialize } from "../src/phpSerialize.js";

test("reads scalars, strings counted in bytes and nested arrays", () => {
  assert.equal(phpUnserialize("i:42;"), 42);
  assert.equal(phpUnserialize("b:1;"), true);
  assert.equal(phpUnserialize("N;"), null);
  assert.equal(phpUnserialize('s:3:"abc";'), "abc");
  // "é" is two bytes in UTF-8, so the string "héllo" is six bytes.
  assert.equal(phpUnserialize('s:6:"héllo";'), "héllo");
  assert.deepEqual(phpUnserialize('a:2:{i:0;s:1:"x";s:1:"k";b:0;}'), { "0": "x", k: false });
});

test("a hash of options with Course Date values reads back", () => {
  const value = 'a:1:{i:0;a:2:{s:5:"title";s:11:"Course Date";s:6:"values";a:1:{i:0;a:2:{s:10:"reg_course";s:8:"03/15/27";s:9:"is_delete";i:0;}}}}';
  assert.deepEqual(phpUnserialize(value), {
    "0": { title: "Course Date", values: { "0": { reg_course: "03/15/27", is_delete: 0 } } },
  });
});

test("a malformed string gives null instead of throwing", () => {
  assert.equal(phpUnserialize("a:1:{i:0;"), null);
  assert.equal(phpUnserialize("s:9:\"short\";"), null);
  assert.equal(phpUnserialize(""), null);
});
