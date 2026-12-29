// Lesson quizzes (mmd_lesson_quiz). Questions and correct answers live here only, never in the course description.
// Port of LessonQuiz Helper Data cleanQuestions / saveQuiz / getQuiz, with the same limits and messages.
// Quiz writes touch only mmd_lesson_quiz, not the catalogue, so they are not behind the COURSE_WRITES switch.
import { pool, q } from "./db.js";
import { UserError } from "./users.js";

export const MAX_QUESTIONS = 15;
export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 4;

export type QuizQuestion = { id: string; question: string; options: string[]; correct: number };
export type QuizDto = { quizId: number; title: string; questions: QuizQuestion[] };

/** Validate and normalise questions as the PHP editor does. Throws UserError (400) with the same messages. */
export function cleanQuestions(raw: unknown): QuizQuestion[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new UserError(400, "Add at least one question.");
  if (raw.length > MAX_QUESTIONS) throw new UserError(400, `A quiz has at most ${MAX_QUESTIONS} questions.`);
  return raw.map((item: any, i: number): QuizQuestion => {
    const n = i + 1;
    const text = typeof item?.question === "string" ? item.question.trim() : "";
    if (text === "") throw new UserError(400, `Question ${n} has no text.`);
    const want = Number.isFinite(Number(item?.correct)) ? Math.trunc(Number(item.correct)) : 0;
    const given: unknown[] = Array.isArray(item?.options) ? item.options : [];
    const options: string[] = [];
    let correct = -1;
    given.forEach((opt, oi) => {
      const s = String(opt ?? "").trim();
      if (s === "") return;
      if (oi === want) correct = options.length;
      options.push(s.slice(0, 500));
    });
    if (options.length < MIN_OPTIONS || options.length > MAX_OPTIONS) {
      throw new UserError(400, `Question ${n} needs ${MIN_OPTIONS} to ${MAX_OPTIONS} options.`);
    }
    if (correct < 0) throw new UserError(400, `Question ${n}: select the correct answer.`);
    const id = typeof item?.id === "string" && /^[A-Za-z0-9_]{1,40}$/.test(item.id) ? item.id : `q${n}_${randomSuffix()}`;
    return { id, question: text.slice(0, 1000), options, correct };
  });
}

function randomSuffix(): string {
  return Math.random().toString(36).slice(2, 8).padEnd(6, "0");
}

/** The quiz if it belongs to this course, else null. */
export async function getQuiz(productId: number, quizId: number): Promise<QuizDto | null> {
  const [row] = await q<{ quiz_id: number; product_id: number; title: string; questions: string }>(
    "SELECT quiz_id, product_id, title, questions FROM mmd_lesson_quiz WHERE quiz_id = ?", [quizId]);
  if (!row || Number(row.product_id) !== productId) return null;
  let questions: QuizQuestion[] = [];
  try {
    const parsed = JSON.parse(row.questions);
    if (Array.isArray(parsed)) questions = parsed;
  } catch { questions = []; }
  return { quizId: Number(row.quiz_id), title: row.title ?? "", questions };
}

/** Create (quizId null) or update a quiz of this course. Returns the saved quiz. */
export async function saveQuiz(productId: number, quizId: number | null, title: unknown, raw: unknown): Promise<QuizDto> {
  const questions = cleanQuestions(raw);
  let clean = String(title ?? "").trim().slice(0, 255);
  if (clean === "") clean = "Quiz";
  const json = JSON.stringify(questions);
  const now = new Date().toISOString().slice(0, 19).replace("T", " ");
  if (quizId !== null) {
    if (!(await getQuiz(productId, quizId))) throw new UserError(404, "Quiz not found for this course.");
    await q("UPDATE mmd_lesson_quiz SET title = ?, questions = ?, updated_at = ? WHERE quiz_id = ? AND product_id = ?",
      [clean, json, now, quizId, productId]);
    return { quizId, title: clean, questions };
  }
  const [res] = await pool.query<any>(
    "INSERT INTO mmd_lesson_quiz (product_id, title, questions, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
    [productId, clean, json, now, now]);
  return { quizId: Number(res.insertId), title: clean, questions };
}

/** The ids of this course's quizzes, for checking a lesson's quiz links. */
export async function quizIdsOf(productId: number): Promise<Set<number>> {
  const rows = await q<{ quiz_id: number }>("SELECT quiz_id FROM mmd_lesson_quiz WHERE product_id = ?", [productId]);
  return new Set(rows.map((r) => Number(r.quiz_id)));
}
