// Marketing → Form Builder (read only) against the local dev database. Seeds one template with two sections and removes it.
// Runs on MySQL by default and on PostgreSQL with DB_DIALECT=pg.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { countSections } from "../src/formTemplates.js";
import { listFormTemplates } from "../src/routeDb.js";
import { closeDb, insertId, query } from "./support/dialect.js";

const TITLE = "TST form template 990991";
let templateId = 0;

before(async () => {
  const sections = JSON.stringify([
    { title: "A", questions: [{ text: "q1" }, { text: "q2" }] },
    { title: "B", questions: [{ text: "q3" }] },
  ]);
  templateId = await insertId(
    "INSERT INTO mmd_feedback_form_template (title, sections, is_active) VALUES (?, ?, 1)",
    "INSERT INTO mmd_feedback_form_template (title, sections, is_active) VALUES (?, ?, 1) RETURNING template_id",
    [TITLE, sections]);
});

after(async () => {
  await query("DELETE FROM mmd_feedback_form_template WHERE template_id = ?", [templateId]);
  await closeDb();
});

test("form templates show their title, status, section and question counts", async () => {
  const ours = (await listFormTemplates()).find((t) => t.id === templateId);
  assert.ok(ours, "the seeded template is listed");
  assert.equal(ours!.title, TITLE);
  assert.equal(ours!.active, true);
  assert.equal(ours!.sections, 2);
  assert.equal(ours!.questions, 3);
});

test("a malformed template counts as zero rather than breaking the list", () => {
  assert.deepEqual(countSections("not json"), { sections: 0, questions: 0 });
  assert.deepEqual(countSections('{"a":1}'), { sections: 0, questions: 0 });
});
