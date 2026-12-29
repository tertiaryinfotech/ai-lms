// Quiz editor for a Lesson quiz: up to 15 questions, 2 to 4 options each, one correct option. Saved to mmd_lesson_quiz
// through admin-api (quizzes.ts). Questions and answers never go into the course description.
import { useState } from "react";
import { coursesApi } from "./api";
import type { QuizDto, QuizQuestionDto } from "./api";

const MAX_QUESTIONS = 15;
const OPTION_ROWS = 4;

type Draft = { id?: string; question: string; options: string[]; correct: number };

function blankQuestion(): Draft {
  return { question: "", options: ["", "", "", ""], correct: 0 };
}

function toDraft(q: QuizQuestionDto): Draft {
  const options = [...q.options];
  while (options.length < OPTION_ROWS) options.push("");
  return { id: q.id, question: q.question, options, correct: q.correct };
}

export function QuizEditor({ courseId, quizId, initial, onSaved, onClose, onError }: {
  courseId: number;
  quizId: number | null;
  initial: QuizDto | null;
  onSaved: (quiz: QuizDto) => void;
  onClose: () => void;
  onError: (message: string) => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [questions, setQuestions] = useState<Draft[]>(initial?.questions.length ? initial.questions.map(toDraft) : [blankQuestion()]);
  const [saving, setSaving] = useState(false);

  const setQ = (i: number, next: Draft) => setQuestions(questions.map((q, n) => (n === i ? next : q)));

  async function save() {
    setSaving(true);
    const payload = {
      title,
      questions: questions.map((q) => ({ id: q.id, question: q.question, options: q.options, correct: q.correct })),
    };
    try {
      const saved = quizId === null
        ? await coursesApi.createQuiz(courseId, payload)
        : await coursesApi.saveQuiz(courseId, quizId, payload);
      onSaved(saved);
    } catch (err) {
      onError(err instanceof Error ? err.message : "The quiz could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-label="Quiz editor" className="card" style={{ marginTop: 12, padding: 12 }}>
      <div className="row-end" style={{ gap: 8 }}>
        <input className="input" aria-label="Quiz title" placeholder="Quiz title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <button type="button" className="btn btn-link" onClick={onClose}>Close</button>
      </div>

      {questions.map((q, i) => (
        <div key={i} style={{ borderTop: "1px solid var(--b1)", paddingTop: 10, marginTop: 10 }}>
          <div className="row-end" style={{ gap: 8 }}>
            <span className="muted small">Question {i + 1}</span>
            <input className="input" aria-label={`Question ${i + 1} text`} placeholder="Question" value={q.question}
              onChange={(e) => setQ(i, { ...q, question: e.target.value })} />
            <button type="button" className="btn btn-link" disabled={questions.length === 1}
              onClick={() => setQuestions(questions.filter((_, n) => n !== i))}>Remove question</button>
          </div>
          {q.options.map((opt, oi) => (
            <div key={oi} className="row-end" style={{ gap: 8, marginLeft: 16, marginTop: 6 }}>
              <input type="radio" name={`correct-${i}`} aria-label={`Question ${i + 1} correct option ${oi + 1}`}
                checked={q.correct === oi} onChange={() => setQ(i, { ...q, correct: oi })} />
              <input className="input" aria-label={`Question ${i + 1} option ${oi + 1}`} placeholder={`Option ${oi + 1}`} value={opt}
                onChange={(e) => setQ(i, { ...q, options: q.options.map((x, n) => (n === oi ? e.target.value : x)) })} />
            </div>
          ))}
          <p className="muted small" style={{ marginLeft: 16, marginTop: 4 }}>Two to four options; tick the correct one. Blank options are ignored.</p>
        </div>
      ))}

      <div className="row-end" style={{ marginTop: 10, gap: 8 }}>
        <button type="button" className="btn btn-link" disabled={questions.length >= MAX_QUESTIONS}
          onClick={() => setQuestions([...questions, blankQuestion()])}>Add question</button>
        <button type="button" className="btn btn-primary" disabled={saving} onClick={save}>{saving ? "Saving…" : "Save quiz"}</button>
      </div>
    </section>
  );
}
