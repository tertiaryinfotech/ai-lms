// Course schedule on our own site, laid out like the client's schedule page: pick a category and a course,
// press Filter, and see each run with its dates, assessment, venue, language and fee. Data: the admin API's
// public routes (courses and classes, from the database). Course pages link here with ?course=<slug>.
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CATEGORIES } from "./data/courses";

const API = "https://advsafe-admin-api.vercel.app";
const GST_RATE = 0.09;

type PublicCourse = { slug: string; title: string; category: string };
type PublicClass = {
  id: number; course_slug: string; course_name: string; dates: string[]; assessment: string[];
  venue: string; language: string; fee_excl_gst: string | number | null; enabled: boolean;
};

const money = (n: number) => n.toFixed(2);

export function SchedulePage() {
  const [params, setParams] = useSearchParams();
  const [courses, setCourses] = useState<PublicCourse[] | null>(null);
  const [classes, setClasses] = useState<PublicClass[] | null>(null);
  const [failed, setFailed] = useState(false);
  const initialCourse = params.get("course") ?? "";
  const [category, setCategory] = useState("");
  const [courseSlug, setCourseSlug] = useState(initialCourse);
  const [applied, setApplied] = useState<{ category: string; course: string } | null>(null);

  useEffect(() => {
    Promise.all([
      fetch(`${API}/api/public/advsafe/courses`).then((r) => (r.ok ? r.json() : Promise.reject())),
      fetch(`${API}/api/public/advsafe/classes`).then((r) => (r.ok ? r.json() : Promise.reject())),
    ])
      .then(([c, k]) => { setCourses(c as PublicCourse[]); setClasses(k as PublicClass[]); })
      .catch(() => setFailed(true));
  }, []);

  // A course link (?course=<slug>) sets the category and shows that course's runs straight away.
  useEffect(() => {
    if (!courses || !initialCourse) return;
    const c = courses.find((x) => x.slug === initialCourse);
    if (c) {
      setCategory(c.category);
      setCourseSlug(c.slug);
      setApplied({ category: c.category, course: c.slug });
    }
  }, [courses, initialCourse]);

  const inCategory = useMemo(() => (courses ?? []).filter((c) => c.category === category), [courses, category]);

  const shown = useMemo(() => {
    if (!applied || !classes || !courses) return [];
    return classes.filter((k) => {
      if (!k.enabled) return false;
      const course = courses.find((c) => c.slug === k.course_slug);
      if (!course || course.category !== applied.category) return false;
      return applied.course ? k.course_slug === applied.course : true;
    });
  }, [applied, classes, courses]);

  function filter() {
    setApplied({ category, course: courseSlug });
    setParams(courseSlug ? { course: courseSlug } : {});
  }

  function clear() {
    setCategory("");
    setCourseSlug("");
    setApplied(null);
    setParams({});
  }

  return (
    <section className="schedule-page">
      <h1>Course Schedule</h1>
      <div className="schedule-filter">
        <label>
          <span>Course category</span>
          <select value={category} onChange={(e) => { setCategory(e.target.value); setCourseSlug(""); }}>
            <option value="">Select Course Category</option>
            {CATEGORIES.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
          </select>
        </label>
        <label>
          <span>Course</span>
          <select value={courseSlug} disabled={!category} onChange={(e) => setCourseSlug(e.target.value)}>
            <option value="">All courses in this category</option>
            {inCategory.map((c) => <option key={c.slug} value={c.slug}>{c.title}</option>)}
          </select>
        </label>
        <button type="button" className="btn btn-primary btn-pill" onClick={filter} disabled={!category}>Filter</button>
        <button type="button" className="btn btn-pill" onClick={clear}>Clear</button>
      </div>

      {failed && <p className="muted">The schedule could not be loaded. Please try again later, or contact us.</p>}
      {!failed && !applied && <p className="muted">Choose a course category and press Filter to see the schedule.</p>}
      {!failed && applied && classes === null && <p className="muted">Loading the schedule...</p>}
      {!failed && applied && classes !== null && shown.length === 0 && <p className="muted">No schedules available for this selection.</p>}

      {shown.map((k) => {
        const excl = k.fee_excl_gst === null || k.fee_excl_gst === "" ? null : Number(k.fee_excl_gst);
        const course = courses?.find((c) => c.slug === k.course_slug);
        return (
          <article key={k.id} className="schedule-card">
            <dl>
              <dt>Course name:</dt><dd><strong>{course?.title ?? k.course_name}</strong></dd>
              <dt>Course date(s):</dt>
              <dd>{k.dates.map((d, i) => <div key={i}>{d}</div>)}</dd>
              {k.assessment.length > 0 && (
                <>
                  <dt>Assessment date(s):</dt>
                  <dd>{k.assessment.map((d, i) => <div key={i}>{d}</div>)}</dd>
                </>
              )}
              <dt>Venue:</dt><dd>{k.venue}</dd>
              <dt>Language:</dt><dd>{k.language}</dd>
            </dl>
            <div className="schedule-fee">
              <span>Course fee:</span>
              {excl !== null && Number.isFinite(excl) && (
                <p>SGD ${money(excl)} (excl. GST) / SGD ${money(excl * (1 + GST_RATE))} (incl. GST {Math.round(GST_RATE * 100)}%)</p>
              )}
              <Link className="btn btn-primary btn-pill" to={`/courses/register?class=${k.id}`}>Register</Link>
            </div>
          </article>
        );
      })}
    </section>
  );
}
