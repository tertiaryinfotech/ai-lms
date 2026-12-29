// PostgreSQL port of the lesson quiz reads and writes (src/quizzes.ts). The validation (cleanQuestions) and the limits
// are the MySQL module's; only the SQL differs. Quiz writes touch only mmd_lesson_quiz.
import { pq } from "../pgdb.js";
import { UserError } from "../users.js";
import { cleanQuestions, type QuizDto, type QuizQuestion } from "../quizzes.js";

export async function quizIdsOfPg(productId: number): Promise<Set<number>> {
  const rows = await pq<{ quiz_id: number }>("SELECT quiz_id FROM mmd_lesson_quiz WHERE product_id = ?", [productId]);
  return new Set(rows.map((r) => Number(r.quiz_id)));
}

/** The quiz if it belongs to this course, else null. */
export async function getQuizPg(productId: number, quizId: number): Promise<QuizDto | null> {
  const [row] = await pq<{ quiz_id: number; product_id: number; title: string; questions: string }>(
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
export async function saveQuizPg(productId: number, quizId: number | null, title: unknown, raw: unknown): Promise<QuizDto> {
  const questions = cleanQuestions(raw);
  let clean = String(title ?? "").trim().slice(0, 255);
  if (clean === "") clean = "Quiz";
  const json = JSON.stringify(questions);
  const now = new Date().toISOString().slice(0, 19).replace("T", " ");
  if (quizId !== null) {
    if (!(await getQuizPg(productId, quizId))) throw new UserError(404, "Quiz not found for this course.");
    await pq("UPDATE mmd_lesson_quiz SET title = ?, questions = ?, updated_at = ? WHERE quiz_id = ? AND product_id = ?",
      [clean, json, now, quizId, productId]);
    return { quizId, title: clean, questions };
  }
  const [row] = await pq<{ quiz_id: number }>(
    "INSERT INTO mmd_lesson_quiz (product_id, title, questions, created_at, updated_at) VALUES (?, ?, ?, ?, ?) RETURNING quiz_id",
    [productId, clean, json, now, now]);
  return { quizId: Number(row.quiz_id), title: clean, questions };
}
