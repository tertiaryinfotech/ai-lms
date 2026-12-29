// Lesson outline for a course: topics > sub topics > links (Web, Document, Activity, YouTube, Quiz). Quizzes are built
// here with QuizEditor and stored in mmd_lesson_quiz; the outline keeps only the quiz id. Saved as the LSN_DATA marker
// (admin-api courses.ts).
import { useState } from "react";
import { coursesApi } from "./api";
import type { LessonLinkDto, LessonStateDto, LessonTopicDto, QuizDto } from "./api";
import { QuizEditor } from "./QuizEditor";

const LINK_LABELS: Record<Exclude<LessonLinkDto["type"], "qz">, string> = {
  web: "Web", doc: "Document", act: "Activity", yt: "YouTube",
};

type QuizTarget = {
  topic: number;
  sub: number;
  quizId: number | null;
  initial: QuizDto | null;
};

export function LessonEditor({ courseId, initial, onNotice, onError }: {
  courseId: number;
  initial: LessonStateDto;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [topics, setTopics] = useState<LessonTopicDto[]>(initial.topics);
  const [saving, setSaving] = useState(false);
  const [quizTarget, setQuizTarget] = useState<QuizTarget | null>(null);

  const setTopic = (i: number, next: LessonTopicDto) => setTopics(topics.map((t, n) => (n === i ? next : t)));

  async function save() {
    setSaving(true);
    try {
      const r = await coursesApi.saveLesson(courseId, topics);
      setTopics(r.topics);
      onNotice("The lesson is saved.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "The lesson could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function openQuiz(topic: number, sub: number, qid: number) {
    try {
      const quiz = await coursesApi.quiz(courseId, qid);
      setQuizTarget({ topic, sub, quizId: qid, initial: quiz });
    } catch (err) {
      onError(err instanceof Error ? err.message : "The quiz could not be opened.");
    }
  }

  // A saved quiz: a new one is added to its sub topic as a link; an edited one keeps its place and takes the new title.
  function quizSaved(quiz: QuizDto) {
    if (!quizTarget) return;
    const { topic, sub, quizId } = quizTarget;
    setTopics(topics.map((t, i) => {
      if (i !== topic && quizId === null) return t;
      return {
        ...t,
        subsecs: t.subsecs.map((s, j) => {
          if (quizId === null) {
            if (i !== topic || j !== sub) return s;
            return { ...s, links: [...s.links, { type: "qz" as const, qid: quiz.quizId, title: quiz.title }] };
          }
          return { ...s, links: s.links.map((l) => (l.type === "qz" && l.qid === quizId ? { ...l, title: quiz.title } : l)) };
        }),
      };
    }));
    setQuizTarget(null);
    onNotice(quizId === null ? "The quiz is added to the sub topic. Save the lesson to keep it." : "The quiz is saved.");
  }

  if (initial.legacy) {
    return (
      <section aria-label="Lesson">
        <h2 className="card-title">Lesson</h2>
        <p className="muted small">This course has its outline in the older format. Edit it in the PHP Lesson builder; this editor does not change it.</p>
      </section>
    );
  }

  return (
    <section aria-label="Lesson">
      <h2 className="card-title">Lesson</h2>
      <p className="muted small">Topics, sub topics, links and quizzes. Save the lesson to keep changes to the outline.</p>

      {topics.length === 0 && <p className="muted small">No topics yet.</p>}

      {topics.map((t, i) => (
        <div key={i} className="lesson-topic" style={{ borderTop: "1px solid var(--b1)", paddingTop: 10, marginTop: 10 }}>
          <div className="row-end" style={{ gap: 8 }}>
            <input className="input" aria-label={`Topic ${i + 1} title`} placeholder="Topic title" value={t.title}
              onChange={(e) => setTopic(i, { ...t, title: e.target.value })} />
            <button type="button" className="btn btn-link" onClick={() => setTopics(topics.filter((_, n) => n !== i))}>Remove topic</button>
          </div>

          {t.subsecs.map((s, j) => (
            <div key={j} style={{ marginLeft: 16, marginTop: 8 }}>
              <div className="row-end" style={{ gap: 8 }}>
                <input className="input" aria-label={`Sub topic ${i + 1}.${j + 1} title`} placeholder="Sub topic title" value={s.title}
                  onChange={(e) => setTopic(i, { ...t, subsecs: t.subsecs.map((x, n) => (n === j ? { ...x, title: e.target.value } : x)) })} />
                <button type="button" className="btn btn-link" onClick={() => setTopic(i, { ...t, subsecs: t.subsecs.filter((_, n) => n !== j) })}>Remove sub topic</button>
              </div>

              {s.links.map((l, k) => {
                const setLink = (next: LessonLinkDto) => setTopic(i, {
                  ...t,
                  subsecs: t.subsecs.map((x, n) => (n === j ? { ...x, links: x.links.map((y, m) => (m === k ? next : y)) } : x)),
                });
                const removeLink = () => setTopic(i, {
                  ...t,
                  subsecs: t.subsecs.map((x, n) => (n === j ? { ...x, links: x.links.filter((_, m) => m !== k) } : x)),
                });
                return (
                  <div key={k} className="row-end" style={{ gap: 8, marginLeft: 16, marginTop: 6 }}>
                    {l.type === "qz" ? (
                      <>
                        <span className="muted small">Quiz {l.qid} {l.title ? `· ${l.title}` : ""}</span>
                        <button type="button" className="btn btn-link" onClick={() => openQuiz(i, j, l.qid ?? 0)}>Edit quiz</button>
                      </>
                    ) : (
                      <>
                        <select className="input select-sm" aria-label="Link type" value={l.type}
                          onChange={(e) => setLink({ ...l, type: e.target.value as LessonLinkDto["type"] })}>
                          {(Object.keys(LINK_LABELS) as (keyof typeof LINK_LABELS)[]).map((key) => (
                            <option key={key} value={key}>{LINK_LABELS[key]}</option>
                          ))}
                        </select>
                        <input className="input" aria-label="Link title" placeholder="Link title" value={l.title ?? ""}
                          onChange={(e) => setLink({ ...l, title: e.target.value })} />
                        <input className="input" aria-label="Link address" placeholder="https://" value={l.url ?? ""}
                          onChange={(e) => setLink({ ...l, url: e.target.value })} />
                      </>
                    )}
                    <button type="button" className="btn btn-link" onClick={removeLink}>Remove link</button>
                  </div>
                );
              })}

              {quizTarget && quizTarget.topic === i && quizTarget.sub === j && (
                <QuizEditor
                  courseId={courseId}
                  quizId={quizTarget.quizId}
                  initial={quizTarget.initial}
                  onSaved={quizSaved}
                  onClose={() => setQuizTarget(null)}
                  onError={onError}
                />
              )}

              <div className="row-end" style={{ marginTop: 6, gap: 8 }}>
                <button type="button" className="btn btn-link" onClick={() => setTopic(i, {
                  ...t,
                  subsecs: t.subsecs.map((x, n) => (n === j ? { ...x, links: [...x.links, { type: "web", title: "", url: "https://" }] } : x)),
                })}>Add link</button>
                <button type="button" className="btn btn-link" onClick={() => setQuizTarget({ topic: i, sub: j, quizId: null, initial: null })}>Add quiz</button>
              </div>
            </div>
          ))}

          <div className="row-end" style={{ marginTop: 6 }}>
            <button type="button" className="btn btn-link" onClick={() => setTopic(i, { ...t, subsecs: [...t.subsecs, { title: "", links: [] }] })}>Add sub topic</button>
          </div>
        </div>
      ))}

      <div className="row-end" style={{ marginTop: 12, gap: 8 }}>
        <button type="button" className="btn btn-link" onClick={() => setTopics([...topics, { title: "", subsecs: [] }])}>Add topic</button>
        <button type="button" className="btn btn-primary" disabled={saving} onClick={save}>{saving ? "Saving…" : "Save lesson"}</button>
      </div>
    </section>
  );
}
