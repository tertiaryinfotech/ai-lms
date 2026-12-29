// Manage Courses: the course catalogue with search, an Enabled / Disabled filter, paging, enable / disable and the
// Overview editor (title, price, duration, level; the course code is read only) and Description (HTML, lesson marker kept).
// Rules and data: admin-api src/courses.ts.
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { coursesApi } from "./api";
import type { CourseDetailDto, CourseListDto, CourseRowDto, LessonStateDto } from "./api";
import { LessonEditor } from "./LessonEditor";
import { Pager } from "./Pager";

type Form = { name: string; price: string; duration: string; levelId: string };

// Canonical funding badges (CourseImage Helper getAllBadges order).
const BADGE_NAMES = [
  "WSQ", "CASL", "SkillsFuture Credit", "PSEA", "UTAP", "IBF", "HRDF", "SFEC", "Absentee Payroll", "MCES", "Free AI Subscription",
] as const;

const money = (n: number) => n.toLocaleString("en-SG", { style: "currency", currency: "SGD" });

export function CoursesPage() {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<CourseListDto | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<CourseDetailDto | null>(null);
  const [form, setForm] = useState<Form>({ name: "", price: "", duration: "", levelId: "" });
  const [saving, setSaving] = useState(false);
  const [desc, setDesc] = useState<{ body: string; hasLesson: boolean }>({ body: "", hasLesson: false });
  const [savingDesc, setSavingDesc] = useState(false);
  const [badgeChoice, setBadgeChoice] = useState<string[]>([]);
  const [savingBadges, setSavingBadges] = useState(false);
  const [seo, setSeo] = useState<{ metaTitle: string; metaDescription: string; metaKeyword: string }>({ metaTitle: "", metaDescription: "", metaKeyword: "" });
  const [seoWarnings, setSeoWarnings] = useState<string[]>([]);
  const [lesson, setLesson] = useState<LessonStateDto | null>(null);
  const [savingSeo, setSavingSeo] = useState(false);

  async function saveSeo() {
    if (!editing) return;
    setError("");
    setNotice("");
    setSavingSeo(true);
    try {
      const r = await coursesApi.saveSeo(editing.id, seo);
      setSeo({ metaTitle: r.metaTitle, metaDescription: r.metaDescription, metaKeyword: r.metaKeyword });
      setSeoWarnings(r.warnings);
      setNotice(`The SEO fields of ${editing.sku} are saved.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The SEO fields could not be saved.");
    } finally {
      setSavingSeo(false);
    }
  }

  async function saveBadges() {
    if (!editing) return;
    setError("");
    setNotice("");
    setSavingBadges(true);
    try {
      const r = await coursesApi.saveBadges(editing.id, badgeChoice);
      setBadgeChoice(r.badges);
      setNotice(`The badges of ${editing.sku} are saved.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The badges could not be saved.");
    } finally {
      setSavingBadges(false);
    }
  }

  async function openEditor(row: CourseRowDto) {
    setError("");
    setNotice("");
    try {
      const [d, ds, bs, sd, ls] = await Promise.all([coursesApi.detail(row.id), coursesApi.description(row.id), coursesApi.badges(row.id), coursesApi.seo(row.id), coursesApi.lesson(row.id)]);
      setSeo(sd);
      setLesson(ls);
      setSeoWarnings([]);
      setEditing(d);
      setDesc(ds);
      setBadgeChoice(bs.badges);
      setForm({ name: d.name, price: String(d.price), duration: String(d.duration), levelId: d.levelId === null ? "" : String(d.levelId) });
    } catch (err) {
      setError(err instanceof Error ? err.message : "The course could not be opened.");
    }
  }

  async function saveEditor(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setError("");
    setNotice("");
    setSaving(true);
    try {
      const d = await coursesApi.saveOverview(editing.id, {
        name: form.name,
        price: Number(form.price),
        duration: Number(form.duration),
        levelId: form.levelId === "" ? null : Number(form.levelId),
      });
      setEditing(d);
      setNotice(`${d.sku} is saved.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The course could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function saveDescription() {
    if (!editing) return;
    setError("");
    setNotice("");
    setSavingDesc(true);
    try {
      const d = await coursesApi.saveDescription(editing.id, desc.body);
      setDesc(d);
      setNotice(`The description of ${editing.sku} is saved.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The description could not be saved.");
    } finally {
      setSavingDesc(false);
    }
  }

  async function toggle(row: CourseRowDto) {
    const enable = row.status !== "Enabled";
    const verb = enable ? "enable" : "disable";
    if (!window.confirm(`${enable ? "Enable" : "Disable"} ${row.sku} ${row.name}? ${enable ? "" : "A disabled course is hidden from the storefront."}`.trim())) return;
    setError("");
    setNotice("");
    try {
      await coursesApi.setEnabled(row.id, enable);
      setNotice(`${row.sku} is now ${enable ? "enabled" : "disabled"}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : `The course could not be ${verb}d.`);
    }
  }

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
              <th>Course code</th><th>Course</th><th>Type</th><th>Level</th><th>Duration</th><th>Price</th><th>Status</th><th></th>
            </tr>
          </thead>
          <tbody>
            {data?.rows.map((r) => (
              <tr key={r.id}>
                <td className="strong">{r.sku || "—"}</td>
                <td>{r.name || "—"}</td>
                <td className="muted">{r.type || "—"}</td>
                <td className="muted">{r.level || "—"}</td>
                <td className="num">{r.duration > 0 ? `${r.duration} h` : "—"}</td>
                <td className="num">{money(r.price)}</td>
                <td><span className={r.status === "Enabled" ? "status status-on" : "status"}>{r.status}</span></td>
                <td className="row-end">
                  <button className="btn btn-link" onClick={() => openEditor(r)}>Edit</button>
                  <button className="btn btn-link" onClick={() => toggle(r)}>{r.status === "Enabled" ? "Disable" : "Enable"}</button>
                </td>
              </tr>
            ))}
            {data && data.rows.length === 0 && (
              <tr><td colSpan={8} className="table-empty">No courses match these filters.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {error && !data && <p className="muted small">The course list is not available.</p>}

      {data && <Pager page={data.page} pages={data.pages} total={data.total} nouns={["course", "courses"]} onPage={setPage} />}

      {editing && (
        <form className="card reg-detail" style={{ marginTop: 16 }} onSubmit={saveEditor} aria-label="Edit course">
          <div className="page-actions" style={{ justifyContent: "space-between" }}>
            <h2 className="card-title">Edit course {editing.sku}</h2>
            <button type="button" className="btn btn-link" onClick={() => setEditing(null)}>Close</button>
          </div>
          <p className="muted small">The course code cannot be changed here: classes and the TMS link by it.</p>
          <fieldset style={{ border: 0, padding: 0, margin: "0 0 12px" }}>
            <legend className="field-label" style={{ marginBottom: 6 }}>Badges</legend>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 16px" }}>
              {BADGE_NAMES.map((b) => (
                <label key={b} style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                  <input type="checkbox" checked={badgeChoice.includes(b)} onChange={(e) => setBadgeChoice(e.target.checked ? [...badgeChoice, b] : badgeChoice.filter((x) => x !== b))} />
                  {b}
                </label>
              ))}
            </div>
            <div className="row-end" style={{ marginTop: 8 }}>
              <button className="btn btn-primary" type="button" disabled={savingBadges} onClick={saveBadges}>{savingBadges ? "Saving…" : "Save badges"}</button>
            </div>
          </fieldset>
          <div className="grid-2">
            <label className="field-row">
              <span className="field-label">Course title</span>
              <input className="input" value={form.name} maxLength={255} required onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>
            <div className="field-row">
              <span className="field-label">Course code</span>
              <span className="field-value">{editing.sku}</span>
            </div>
            <label className="field-row">
              <span className="field-label">Price (SGD)</span>
              <input className="input" type="number" min="0" step="0.01" required value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
            </label>
            <label className="field-row">
              <span className="field-label">Duration (hours)</span>
              <input className="input" type="number" min="0" max="1000" step="0.5" required value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })} />
            </label>
            <label className="field-row">
              <span className="field-label">Level</span>
              <select className="input" value={form.levelId} onChange={(e) => setForm({ ...form, levelId: e.target.value })}>
                <option value="">Not set</option>
                {editing.levelOptions.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
            </label>
          </div>
          <div className="row-end" style={{ marginTop: 12 }}>
            <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Save course"}</button>
          </div>
        </form>
      )}

      {editing && (
        <section className="card reg-detail" style={{ marginTop: 16 }} aria-label="Search engine (SEO)">
          <h2 className="card-title">Search engine (SEO)</h2>
          <p className="muted small">The title gets the funding prefix and the store name when saved, as the storefront shows it.</p>
          <div className="grid-2">
            <label className="field-row">
              <span className="field-label">Meta title</span>
              <input className="input" value={seo.metaTitle} onChange={(e) => setSeo({ ...seo, metaTitle: e.target.value })} />
            </label>
            <label className="field-row">
              <span className="field-label">Meta keywords</span>
              <input className="input" value={seo.metaKeyword} onChange={(e) => setSeo({ ...seo, metaKeyword: e.target.value })} />
            </label>
            <label className="field-row" style={{ gridColumn: "1 / -1" }}>
              <span className="field-label">Meta description ({seo.metaDescription.length} characters)</span>
              <textarea className="input" rows={3} value={seo.metaDescription} onChange={(e) => setSeo({ ...seo, metaDescription: e.target.value })} />
            </label>
          </div>
          {seoWarnings.map((w) => <p key={w} className="msg-note" role="status">{w}</p>)}
          <div className="row-end" style={{ marginTop: 12 }}>
            <button className="btn btn-primary" type="button" disabled={savingSeo} onClick={saveSeo}>{savingSeo ? "Saving…" : "Save SEO"}</button>
          </div>
        </section>
      )}

      {editing && lesson && (
        <section className="card reg-detail" style={{ marginTop: 16 }}>
          <LessonEditor
            key={editing.id}
            courseId={editing.id}
            initial={lesson}
            onNotice={(m) => setNotice(m)}
            onError={(m) => setError(m)}
          />
        </section>
      )}

      {editing && (
        <section className="card reg-detail" style={{ marginTop: 16 }} aria-label="Course description">
          <h2 className="card-title">Description</h2>
          <p className="muted small">
            HTML of the course description. {desc.hasLesson ? "The lesson outline is kept as it is; it is not changed by this box." : "This course has no lesson outline."}
          </p>
          <textarea
            className="input"
            rows={12}
            aria-label="Description HTML"
            style={{ width: "100%", fontFamily: "monospace" }}
            value={desc.body}
            onChange={(e) => setDesc({ ...desc, body: e.target.value })}
          />
          <div className="row-end" style={{ marginTop: 12 }}>
            <button className="btn btn-primary" type="button" disabled={savingDesc} onClick={saveDescription}>{savingDesc ? "Saving…" : "Save description"}</button>
          </div>
        </section>
      )}
    </section>
  );
}

const CourseIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" /><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
  </svg>
);
