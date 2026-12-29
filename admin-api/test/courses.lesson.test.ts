// Course lesson outline (Edit Course > Lesson) against the local dev database. Seeds catalogue metadata and three
// products (C990933 with an outline, C990934 with a legacy outline, C990935 plain) and removes exactly what it added.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { getLesson, updateLesson } from "../src/routeDb.js";
import { saveQuiz } from "../src/routeDb.js";
import { UserError } from "../src/users.js";
import { closeDb, query, runQuery } from "./support/dialect.js";

let addedType = false;
const addedAttrs: number[] = [];
const productIds: number[] = [];
let typeId = 0;
let attrId = 0;

async function product(sku: string, description: string | null): Promise<number> {
  const [p] = await runQuery(
    "INSERT INTO catalog_product_entity (entity_type_id, attribute_set_id, type_id, sku, has_options, required_options, created_at, updated_at) VALUES (?, 0, 'simple', ?, 0, 0, NOW(), NOW())",
    [typeId, sku]);
  const id = Number(p.insertId);
  productIds.push(id);
  if (description !== null) {
    await runQuery("INSERT INTO catalog_product_entity_text (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (?, ?, 0, ?, ?)", [typeId, attrId, id, description]);
  }
  return id;
}

const OUTLINE = '<!-- LSN_DATA: [{"title":"Topic one","subsecs":[{"title":"Sub a","links":[{"type":"web","title":"Docs","url":"https://example.com/docs"}]}]}] -->';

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
    addedAttrs.push(attrId);
  }
});

after(async () => {
  for (const id of productIds) {
    await query("DELETE FROM catalog_product_entity_text WHERE entity_id = ?", [id]);
    await query("DELETE FROM mmd_lesson_quiz WHERE product_id = ?", [id]);
    await query("DELETE FROM catalog_product_entity WHERE entity_id = ?", [id]);
  }
  for (const id of addedAttrs) await query("DELETE FROM eav_attribute WHERE attribute_id = ?", [id]);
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

test("the outline is read from the marker and the lesson round-trips with the body kept", async () => {
  const id = await product("C990933", `${OUTLINE}\n<p>Body text</p>`);
  const read = await getLesson(id);
  assert.equal(read?.legacy, false);
  assert.equal(read?.topics[0].title, "Topic one");
  const quiz = await saveQuiz(id, null, "Check", [
    { question: "2 + 2?", options: ["3", "4"], correct: 1 },
  ]);
  await withWrites(async () => {
    const topics = [
      { title: "Topic one", subsecs: [{ title: "Sub a", links: [
        { type: "web" as const, title: "Docs", url: "https://example.com/docs" },
        { type: "yt" as const, title: "Intro", url: "https://www.youtube.com/watch?v=abc" },
        { type: "qz" as const, qid: quiz.quizId, title: "Check" },
      ] }] },
      { title: "Topic two", subsecs: [] },
    ];
    const saved = await updateLesson(id, topics);
    assert.deepEqual(saved.topics, topics);
    const [row] = await query<{ value: string }>("SELECT value FROM catalog_product_entity_text WHERE entity_id = ?", [id]);
    assert.ok(row.value.startsWith("<!-- LSN_DATA: ["), "the marker is at the top");
    assert.ok(row.value.endsWith("<p>Body text</p>"), "the body text is kept");
    assert.equal(/<!--\s*LSN_DATA:\s*(\[.*?\])\s*-->/s.exec(row.value) !== null, true, "the storefront regex still finds it");
    assert.deepEqual((await getLesson(id))?.topics, topics);
  });
});

test("an empty lesson removes the marker and keeps the body", async () => {
  const id = await product("C990935", `${OUTLINE}\n<p>Keep me</p>`);
  await withWrites(async () => {
    await updateLesson(id, []);
    const [row] = await query<{ value: string }>("SELECT value FROM catalog_product_entity_text WHERE entity_id = ?", [id]);
    assert.equal(row.value, "<p>Keep me</p>");
  });
});

test("the save refuses bad links, comment markers and a quiz without its quiz id", async () => {
  const id = await product("C990936", null);
  await withWrites(async () => {
    const bad = (topics: unknown) => assert.rejects(updateLesson(id, topics), (e: unknown) => e instanceof UserError && e.status === 400);
    await bad([{ title: "x -->", subsecs: [] }]);
    await bad([{ title: "T", subsecs: [{ title: "S", links: [{ type: "web", title: "L", url: "javascript:alert(1)" }] }] }]);
    await bad([{ title: "T", subsecs: [{ title: "S", links: [{ type: "bogus", title: "L", url: "https://x.test" }] }] }]);
    await bad([{ title: "T", subsecs: [{ title: "S", links: [{ type: "qz", title: "Q" }] }] }]);
    await bad([{ title: "", subsecs: [] }]);
  });
});

test("an older-format outline is shown as legacy and is not changed by the editor", async () => {
  const id = await product("C990934", "<strong>Topic 1</strong><em>Part a</em>");
  assert.equal((await getLesson(id))?.legacy, true);
  await withWrites(async () => {
    await assert.rejects(updateLesson(id, []), (e: unknown) => e instanceof UserError && e.status === 409);
  });
});

test("the lesson save stays off without the write switch", async () => {
  const id = await product("C990937", null);
  const saved = process.env.COURSE_WRITES;
  delete process.env.COURSE_WRITES;
  try {
    await assert.rejects(updateLesson(id, []), (e: unknown) => e instanceof UserError && e.status === 503);
  } finally {
    if (saved !== undefined) process.env.COURSE_WRITES = saved;
  }
});

test("a course with no description row yet can be given a lesson", async () => {
  const id = await product("C990938", null);
  await withWrites(async () => {
    const topics = [{ title: "First", subsecs: [{ title: "Part", links: [{ type: "web" as const, title: "Docs", url: "https://example.com/docs" }] }] }];
    const saved = await updateLesson(id, topics);
    assert.deepEqual(saved.topics, topics);
    assert.deepEqual((await getLesson(id))?.topics, topics);
  });
});

test("a course id that does not exist reports course not found, not a missing attribute", async () => {
  await withWrites(async () => {
    await assert.rejects(updateLesson(987654321, []), (e: unknown) => e instanceof UserError && e.status === 404);
  });
});
