// Pure tests for the Course Date parser (no database).
import { test } from "node:test";
import assert from "node:assert/strict";
import { courseDayList, parseCourseDate } from "../src/courseDates.js";

test("single dates and the usual label forms", () => {
  assert.deepEqual(parseCourseDate("20 May 2026"), ["2026-05-20", "2026-05-20"]);
  assert.deepEqual(parseCourseDate("20/05/2026"), ["2026-05-20", "2026-05-20"]);
  assert.deepEqual(parseCourseDate("2026-05-20"), ["2026-05-20", "2026-05-20"]);
  assert.deepEqual(parseCourseDate("20 May 2026 (Wed) evening"), ["2026-05-20", "2026-05-20"]);
  assert.deepEqual(parseCourseDate("20 May 2026 [Zoom only]"), ["2026-05-20", "2026-05-20"]);
});

test("slash, hyphen, dot and ampersand day pairs in one month", () => {
  assert.deepEqual(parseCourseDate("20/21 May 2026"), ["2026-05-20", "2026-05-21"]);
  assert.deepEqual(parseCourseDate("15-18 Jul 2019"), ["2019-07-15", "2019-07-18"]);
  assert.deepEqual(parseCourseDate("21.22 Feb 2019"), ["2019-02-21", "2019-02-22"]);
  assert.deepEqual(parseCourseDate("4 & 11 July 2015"), ["2015-07-04", "2015-07-11"]);
});

test("cross-month and cross-year ranges", () => {
  assert.deepEqual(parseCourseDate("30 Nov / 1 Dec 2023"), ["2023-11-30", "2023-12-01"]);
  assert.deepEqual(parseCourseDate("30 Dec / 6 Jan 2027"), ["2026-12-30", "2027-01-06"], "a pair that wraps past December starts the year before");
  assert.deepEqual(parseCourseDate("28 Dec 2026 - 1 Jan 2027"), ["2026-12-28", "2027-01-01"]);
});

test("an impossible day or an unknown month gives null", () => {
  assert.equal(parseCourseDate("31 Feb 2026"), null);
  assert.equal(parseCourseDate("5 Blah 2026"), null);
  assert.equal(parseCourseDate("not a date"), null);
});

test("the day list is read from the raw text and must start on the class start date", () => {
  assert.deepEqual(courseDayList("18/19/25/26 Jul 2026", "2026-07-18"), ["2026-07-18", "2026-07-19", "2026-07-25", "2026-07-26"]);
  assert.equal(courseDayList("18/19/25/26 Jul 2026", "2026-07-19"), null, "the first day must be the start date");
  assert.equal(courseDayList("18-19 Jul 2026", "2026-07-18"), null, "a hyphen range is not a day list");
  assert.deepEqual(courseDayList("18/19 Feb 2026", "2026-02-18"), ["2026-02-18", "2026-02-19"]);
  assert.equal(courseDayList("18/18 Feb 2026", "2026-02-18"), null, "a repeated day is not a list");
});
