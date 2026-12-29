// Parity check for the lesson quizzes. The same create / update / read calls run through src/quizzes.ts (MySQL) and
// src/pg/quizzesPg.ts (PostgreSQL) against course 880950, which has no catalogue row (quizzes do not need one).
// Quiz IDs differ by database and are replaced before comparing. Quizzes of course 880950 are removed afterwards.
//   node --env-file=.env --import tsx scripts/pg/parity-quizzes.mts
import { q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import * as my from "../../src/quizzes.js";
import * as pgm from "../../src/pg/quizzesPg.js";

const COURSE = 880950;
const OTHER = 880951;

const questions = [
  { id: "q_one", question: "What does a list comprehension return?", options: ["A list", "A tuple", "A set", "A dict"], correct: 0 },
  { id: "", question: "Pick the blank options out", options: ["", "Yes", "No", " "], correct: 2 },
];

async function clean(run: (sql: string, params?: unknown[]) => Promise<unknown>) {
  await run("DELETE FROM mmd_lesson_quiz WHERE product_id IN (?, ?)", [COURSE, OTHER]);
}

function scrub(value: any, key = ""): any {
  if (Array.isArray(value)) return value.map((v) => scrub(v));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = scrub(v, k);
    return out;
  }
  // Quiz IDs are assigned by each database. Question IDs made at random are replaced too.
  if (key === "quizId") return "QUIZ";
  if (key === "id" && typeof value === "string" && /^q\d+_/.test(value)) return "QID";
  return value;
}

type Step = { label: string; run: (lib: "my" | "pg", quizId: { value: number | null }) => Promise<unknown> };
// The PostgreSQL module names its functions with a Pg suffix; this maps them onto the MySQL names.
const pick = (lib: "my" | "pg") => (lib === "my" ? my : {
  saveQuiz: pgm.saveQuizPg,
  getQuiz: pgm.getQuizPg,
});

const steps: Step[] = [
  {
    label: "create a quiz",
    run: async (lib, ctx) => {
      const quiz = await pick(lib).saveQuiz(COURSE, null, "Week 1 check", questions);
      ctx.value = quiz.quizId;
      return quiz;
    },
  },
  {
    label: "read it back",
    run: async (lib, ctx) => pick(lib).getQuiz(COURSE, ctx.value!),
  },
  {
    label: "update the title and one question",
    run: async (lib, ctx) => {
      const next = [{ ...questions[0], question: "Updated question?" }];
      return pick(lib).saveQuiz(COURSE, ctx.value, "", next);
    },
  },
  {
    label: "update a quiz of another course (404)",
    run: async (lib, ctx) => {
      try { return await pick(lib).saveQuiz(OTHER, ctx.value, "x", questions); }
      catch (err) { const e = err as { status?: number; message?: string }; return { error: e.status, message: e.message }; }
    },
  },
  {
    label: "no questions (400)",
    run: async (lib) => {
      try { return await pick(lib).saveQuiz(COURSE, null, "x", []); }
      catch (err) { const e = err as { status?: number; message?: string }; return { error: e.status, message: e.message }; }
    },
  },
  {
    label: "question with one option (400)",
    run: async (lib) => {
      try { return await pick(lib).saveQuiz(COURSE, null, "x", [{ question: "Q", options: ["only"], correct: 0 }]); }
      catch (err) { const e = err as { status?: number; message?: string }; return { error: e.status, message: e.message }; }
    },
  },
  {
    label: "lesson quiz ids of the course",
    run: async (lib) => [...(lib === "my" ? await my.quizIdsOf(COURSE) : await pgm.quizIdsOfPg(COURSE))].length,
  },
  {
    label: "read another course's quiz (null)",
    run: async (lib, ctx) => pick(lib).getQuiz(OTHER, ctx.value!),
  },
];

async function main() {
  await clean((s, p) => q(s, p));
  await clean((s, p) => pq(s, p));
  let failures = 0;
  try {
    const ctxMy = { value: null as number | null };
    const ctxPg = { value: null as number | null };
    for (const step of steps) {
      const a = JSON.stringify(scrub(await step.run("my", ctxMy)));
      const b = JSON.stringify(scrub(await step.run("pg", ctxPg)));
      if (a !== b) {
        failures++;
        console.log(`DIFF ${step.label}\n  mysql:    ${a.slice(0, 400)}\n  postgres: ${b.slice(0, 400)}`);
      } else {
        console.log(`same ${step.label}: ${a.slice(0, 120)}`);
      }
    }
    const [myRow] = await q("SELECT title, questions FROM mmd_lesson_quiz WHERE product_id = ?", [COURSE]);
    const [pgRow] = await pq("SELECT title, questions FROM mmd_lesson_quiz WHERE product_id = ?", [COURSE]);
    console.log(JSON.stringify(scrub(myRow)) === JSON.stringify(scrub(pgRow)) ? "same stored row" : `DIFF stored row ${JSON.stringify(myRow)} vs ${JSON.stringify(pgRow)}`);
    if (JSON.stringify(scrub(myRow)) !== JSON.stringify(scrub(pgRow))) failures++;
  } finally {
    await clean((s, p) => q(s, p));
    await clean((s, p) => pq(s, p));
  }
  console.log(failures ? `${failures} difference(s)` : "parity OK");
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
