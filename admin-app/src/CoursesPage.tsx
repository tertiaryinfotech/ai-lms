// Manage Courses for Advance Safe: the course list with search, an Enabled / Disabled filter, paging, enable / disable,
// and the course editor (basics, short description, course page text, facts, images). Data: the as_course table
// (admin-api sql/pg/advsafe-courses.sql); save rules: admin-api src/pg/coursesPg.ts.
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { ADVSAFE_CATEGORIES, advsafeCoursesApi, coursesApi } from "./api";
import type { AdvsafeCourseDto, AdvsafeCourseInput, CourseListDto, CourseRowDto } from "./api";
import { Pager } from "./Pager";

type Form = Omit<AdvsafeCourseInput, "outcomes" | "outline"> & { outcomes: string; outline: string };

const toForm = (c: AdvsafeCourseDto): Form => ({
  title: c.title, subtitle: c.subtitle, category: c.category, duration: c.duration, enabled: c.enabled,
  code: c.code, fee: c.fee, excerpt: c.excerpt, image: c.image, banner: c.banner, overview: c.overview,
  outcomes: c.outcomes.join("\n"), outline: c.outline.join("\n"),
});

const fromForm = (f: Form): AdvsafeCourseInput => ({
  ...f,
  outcomes: f.outcomes.split("\n").map((x) => x.trim()).filter(Boolean),
  outline: f.outline.split("\n").map((x) => x.trim()).filter(Boolean),
});

export function CoursesPage() {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<CourseListDto | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<AdvsafeCourseDto | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      setData(await coursesApi.list(query, status, page));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load courses.");
    }
  }, [query, status, page]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [query, status]);

  async function openEditor(row: CourseRowDto) {
    setError("");
    setNotice("");
    try {
      const c = await advsafeCoursesApi.get(row.id);
      setEditing(c);
      setForm(toForm(c));
    } catch (err) {
      setError(err instanceof Error ? err.message : "The course could not be opened.");
    }
  }

  async function saveEditor(e: FormEvent) {
    e.preventDefault();
    if (!editing || !form) return;
    setError("");
    setNotice("");
    setSaving(true);
    try {
      const c = await advsafeCoursesApi.save(editing.id, fromForm(form));
      setEditing(c);
      setForm(toForm(c));
      setNotice(`${c.title} is saved.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The course could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function toggle(row: CourseRowDto) {
    const enable = row.status !== "Enabled";
    if (!window.confirm(`${enable ? "Enable" : "Disable"} ${row.name}? ${enable ? "" : "A disabled course is hidden from the storefront."}`.trim())) return;
    setError("");
    setNotice("");
    try {
      const c = await advsafeCoursesApi.get(row.id);
      await advsafeCoursesApi.save(row.id, { ...fromForm(toForm(c)), enabled: enable });
      setNotice(`${row.name} is now ${enable ? "enabled" : "disabled"}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The course could not be changed.");
    }
  }

  const set = (patch: Partial<Form>) => setForm((f) => (f ? { ...f, ...patch } : f));

  return (
    <section>
      <div className="page-head">
        <h1 className="page-title">
          <CourseIcon />
          Manage Courses
        </h1>
      </div>

      <div className="toolbar">
        <input
          className="input search"
          type="search"
          placeholder="Search by course code or title"
          aria-label="Search courses"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select className="input select-sm" aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All status</option>
          <option value="enabled">Enabled</option>
          <option value="disabled">Disabled</option>
        </select>
      </div>

      {notice && <p className="msg-note" role="status">{notice}</p>}
      {error && <p className="msg-error" role="alert">{error}</p>}

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Course</th><th>Category</th><th>Duration</th><th>Status</th><th></th>
            </tr>
          </thead>
          <tbody>
            {data?.rows.map((r) => (
              <tr key={r.id}>
                <td className="strong">{r.name || "—"}</td>
                <td className="muted">{ADVSAFE_CATEGORIES.find((c) => c.slug === r.type)?.name ?? (r.type || "—")}</td>
                <td className="num">{r.duration > 0 ? `${r.duration} day${r.duration === 1 ? "" : "s"}` : "—"}</td>
                <td><span className={r.status === "Enabled" ? "status status-on" : "status"}>{r.status}</span></td>
                <td className="row-end">
                  <button className="btn btn-link" onClick={() => openEditor(r)}>Edit</button>
                  <button className="btn btn-link" onClick={() => toggle(r)}>{r.status === "Enabled" ? "Disable" : "Enable"}</button>
                </td>
              </tr>
            ))}
            {data && data.rows.length === 0 && (
              <tr><td colSpan={5} className="table-empty">No courses match these filters.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {error && !data && <p className="muted small">The course list is not available.</p>}

      {data && <Pager page={data.page} pages={data.pages} total={data.total} nouns={["course", "courses"]} onPage={setPage} />}

      {editing && form && (
        <form className="card reg-detail" style={{ marginTop: 16 }} onSubmit={saveEditor} aria-label="Edit course">
          <div className="page-actions" style={{ justifyContent: "space-between" }}>
            <h2 className="card-title">Edit course</h2>
            <button type="button" className="btn btn-link" onClick={() => setEditing(null)}>Close</button>
          </div>
          <p className="muted small">Address on the storefront: /courses/course/{editing.slug}</p>

          <h3 className="card-subtitle">Basics</h3>
          <div className="grid-2">
            <label className="field-row">
              <span className="field-label">Course title</span>
              <input className="input" value={form.title} maxLength={200} required onChange={(e) => set({ title: e.target.value })} />
            </label>
            <label className="field-row">
              <span className="field-label">Subtitle (shown after the title)</span>
              <input className="input" value={form.subtitle} maxLength={200} onChange={(e) => set({ subtitle: e.target.value })} />
            </label>
            <label className="field-row">
              <span className="field-label">Category</span>
              <select className="input" value={form.category} onChange={(e) => set({ category: e.target.value })}>
                {ADVSAFE_CATEGORIES.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
              </select>
            </label>
            <label className="field-row">
              <span className="field-label">Duration (for example “2 Days”)</span>
              <input className="input" value={form.duration} maxLength={40} onChange={(e) => set({ duration: e.target.value })} />
            </label>
            <label className="field-row">
              <span className="field-label">Course code (optional)</span>
              <input className="input" value={form.code} maxLength={40} onChange={(e) => set({ code: e.target.value })} />
            </label>
            <label className="field-row">
              <span className="field-label">Fee (SGD, incl. GST, optional)</span>
              <input className="input" value={form.fee} maxLength={20} onChange={(e) => set({ fee: e.target.value })} />
            </label>
            <label className="field-row" style={{ gridColumn: "1 / -1" }}>
              <span className="field-label">Shown on the course: {form.enabled ? "Enabled" : "Disabled"}</span>
              <input type="checkbox" checked={form.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
            </label>
          </div>

          <h3 className="card-subtitle">Course card (listing page)</h3>
          <label className="field-row">
            <span className="field-label">Short description ({form.excerpt.length} characters)</span>
            <textarea className="input" rows={3} maxLength={600} value={form.excerpt} onChange={(e) => set({ excerpt: e.target.value })} />
          </label>
          <div className="grid-2">
            <label className="field-row">
              <span className="field-label">Card image (path, for example /images/courses/name.jpg)</span>
              <input className="input" value={form.image} maxLength={300} onChange={(e) => set({ image: e.target.value })} />
            </label>
            <label className="field-row">
              <span className="field-label">Banner image (path)</span>
              <input className="input" value={form.banner} maxLength={300} onChange={(e) => set({ banner: e.target.value })} />
            </label>
          </div>

          <h3 className="card-subtitle">Course page</h3>
          <label className="field-row">
            <span className="field-label">Overview (plain text, one paragraph per blank line)</span>
            <textarea className="input" rows={8} value={form.overview} onChange={(e) => set({ overview: e.target.value })} />
          </label>
          <div className="grid-2">
            <label className="field-row">
              <span className="field-label">Learning outcomes (one per line)</span>
              <textarea className="input" rows={7} value={form.outcomes} onChange={(e) => set({ outcomes: e.target.value })} />
            </label>
            <label className="field-row">
              <span className="field-label">Course outline (one per line)</span>
              <textarea className="input" rows={7} value={form.outline} onChange={(e) => set({ outline: e.target.value })} />
            </label>
          </div>

          <div className="row-end" style={{ marginTop: 12 }}>
            <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Save course"}</button>
          </div>
        </form>
      )}
    </section>
  );
}

const CourseIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" /><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
  </svg>
);
