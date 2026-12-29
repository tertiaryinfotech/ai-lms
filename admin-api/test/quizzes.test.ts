// Lesson quizzes (mmd_lesson_quiz) against the local dev database. Seeds two products (C990940, C990941) and removes
// exactly the quiz rows and products it added.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cleanQuestions } from "../src/quizzes.js";
import { getQuiz, saveQuiz, updateLesson } from "../src/routeDb.js";
import { UserError } from "../src/users.js";
import { closeDb, query, runQuery } from "./support/dialect.js";

let typeId = 0;
let attrId = 0;
let addedAttr = false;
let addedType = false;
const productIds: number[] = [];

async function product(sku: string): Promise<number> {
  const [p] = await runQuery(
    "INSERT INTO catalog_product_entity (entity_type_id, attribute_set_id, type_id, sku, has_options, required_options, created_at, updated_at) VALUES (?, 0, 'simple', ?, 0, 0, NOW(), NOW())",
    [typeId, sku]);
  const id = Number(p.insertId);
  productIds.push(id);
  return id;
}

const ONE = [{ question: "2 + 2?", options: ["3", "4"], correct: 1 }];

before(async () => {
  const types = await query<{ entity_type_id: number }>("SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'catalog_product'");
  typeId = types[0]?.entity_type_id ?? 0;
  if (!typeId) {
    const [t] = await runQuery("INSERT INTO eav_entity_type (entity_type_code, entity_model, attribute_model, entity_table, increment_model, entity_attribute_collection) VALUES ('catalog_product','catalog/product','catalog/resource_eav_attribute','catalog/product','','catalog/product_attribute_collection')");
    typeId = Number(t.insertId);
    addedType = true;
  }
  const found = await query<{ attribute_id: number }>("SELECT attribute_id FROM eav_attribute WHERE entity_type_id = ? AND attribute_code = 'description'", [typeId]);
  if (found.length) attrId = found[0].attribute_id;
  else {
    const [a] = await runQuery("INSERT INTO eav_attribute (entity_type_id, attribute_code, backend_type, frontend_input) VALUES (?, 'description', 'text', 'textarea')", [typeId]);
    attrId = Number(a.insertId);
    addedAttr = true;
  }
});

after(async () => {
  for (const id of productIds) {
    await query("DELETE FROM mmd_lesson_quiz WHERE product_id = ?", [id]);
    await query("DELETE FROM catalog_product_entity_text WHERE entity_id = ?", [id]);
    await query("DELETE FROM catalog_product_entity WHERE entity_id = ?", [id]);
  }
  if (addedAttr) await query("DELETE FROM eav_attribute WHERE attribute_id = ?", [attrId]);
  if (addedType) await query("DELETE FROM eav_entity_type WHERE entity_type_code = 'catalog_product'");
  await closeDb();
});

const withWrites = async (fn: () => Promise<void>) => {
  const saved = process.env.COURSE_WRITES;
  process.env.COURSE_WRITES = "1";
  try { await fn(); } finally {
    if (saved === undefined) delete process.env.COURSE_WRITES; else process.env.COURSE_WRITES = saved;
  }
};

const badRequest = (message: string) => (e: unknown) => e instanceof UserError && e.status === 400 && e.message === message;

test("cleanQuestions keeps the PHP editor's rules and messages", () => {
  assert.throws(() => cleanQuestions([]), badRequest("Add at least one question."));
  assert.throws(() => cleanQuestions(Array.from({ length: 16 }, () => ONE[0])), badRequest("A quiz has at most 15 questions."));
  assert.throws(() => cleanQuestions([{ question: " ", options: ["a", "b"], correct: 0 }]), badRequest("Question 1 has no text."));
  assert.throws(() => cleanQuestions([{ question: "Q", options: ["a"], correct: 0 }]), badRequest("Question 1 needs 2 to 4 options."));
  assert.throws(() => cleanQuestions([{ question: "Q", options: ["a", "b"], correct: -1 }]), badRequest("Question 1: select the correct answer."));
  // Blank options are skipped and the correct index follows the compacted list.
  const [c] = cleanQuestions([{ question: "Q", options: ["", "x", "y"], correct: 2 }]);
  assert.deepEqual(c.options, ["x", "y"]);
  assert.equal(c.correct, 1);
});

test("a quiz is created, read back and updated for its own course only", async () => {
  const id = await product("C990940");
  const other = await product("C990941");
  const created = await saveQuiz(id, null, "Check", ONE);
  assert.equal(created.title, "Check");
  assert.equal(created.questions[0].correct, 1);
  assert.deepEqual((await getQuiz(id, created.quizId))?.questions.map((x) => x.question), ["2 + 2?"]);
  assert.equal(await getQuiz(other, created.quizId), null, "another course cannot read it");

  const updated = await saveQuiz(id, created.quizId, "Check again", [{ question: "3 + 3?", options: ["5", "6"], correct: 1 }]);
  assert.equal(updated.title, "Check again");
  assert.equal((await getQuiz(id, created.quizId))?.questions[0].question, "3 + 3?");

  await assert.rejects(saveQuiz(other, created.quizId, "Hijack", ONE), (e: unknown) => e instanceof UserError && e.status === 404);
});

test("a lesson cannot link a quiz that is not in its course", async () => {
  const id = await product("C990942");
  await query("INSERT INTO catalog_product_entity_text (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, '<p>Body</p>')", [typeId, attrId, id]);
  const foreign = await saveQuiz(await product("C990943"), null, "Elsewhere", ONE);
  await withWrites(async () => {
    await assert.rejects(
      updateLesson(id, [{ title: "T", subsecs: [{ title: "S", links: [{ type: "qz", qid: foreign.quizId, title: "Q" }] }] }]),
      (e: unknown) => e instanceof UserError && e.status === 400,
    );
  });
});
