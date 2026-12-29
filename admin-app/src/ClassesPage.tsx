import { Spinner } from "./Spinner";
// Class lists (All / Ongoing / Upcoming / Completed) and the class page with its roster. Read-only in this step.
// Rules match admin-api src/classes.ts (PHP rolemanager/classes.phtml and class-details.phtml).
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { ApiError, classesApi } from "./api";
import type { ClassDetailDto, ClassListDto, ClassRowDto, ClassState } from "./api";
import { Pager } from "./Pager";
import { ClassForm } from "./ClassForm";
import { usersApi } from "./api";

export type ClassBucket = "all" | "ongoing" | "upcoming" | "completed";

const MODE: Record<number, string> = { 1: "Physical", 2: "Virtual", 3: "Hybrid", 4: "Other" };

const statusClass = (s: ClassState) =>
  s === "Confirmed" ? "status status-on" : s === "Pending" ? "status status-pending" : "status status-cancelled";

/** "2026-12-28" -> "28 Dec 2026"; time "09:00:00" -> "09:00". Empty values show a dash. */
function fmtDate(value: string | null): string {
  if (!value) return "—";
  const d = new Date(`${value}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}
const fmtTime = (value: string | null) => (value ? value.slice(0, 5) : "—");

export function ClassesPage({ bucket, startCreate = false, scope }: { bucket: ClassBucket; startCreate?: boolean; scope?: "trainer" | "learner" }) {
  const mine = scope !== undefined;
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ClassListDto | null>(null);
  const [error, setError] = useState("");
  const [openRunId, setOpenRunId] = useState<number | null>(null);
  const [creating, setCreating] = useState(startCreate && !mine);
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let live = true;
    setError("");
    classesApi.list(bucket, query, page, scope)
      .then((res) => { if (live) setData(res); })
      .catch((err) => { if (live) setError(err instanceof ApiError ? err.message : "Could not load classes."); });
    return () => { live = false; };
  }, [bucket, query, page, reload, scope]);

  if (openRunId !== null) {
    return <ClassDetailView runId={openRunId} onBack={() => setOpenRunId(null)} />;
  }

  return (
    <section>
      <div className="page-head">
        <h1 className="page-title">
          <ClassIcon />
          {data?.title ?? "Classes"}
        </h1>
        {!mine && <button className="btn btn-primary" onClick={() => setCreating(true)}>Create class</button>}
      </div>

      {notice && <p className="msg-note" role="status">{notice}</p>}
      {creating && (
        <ClassForm
          mode="create"
          onClose={() => setCreating(false)}
          onSaved={(message) => { setCreating(false); setNotice(message); setReload((n) => n + 1); }}
        />
      )}

      <div className="toolbar">
        <input
          className="input search"
          type="search"
          placeholder="Search by class ID, course code or title"
          aria-label="Search classes"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setPage(1); }}
        />
      </div>

      {error && <p className="msg-error" role="alert">{error}</p>}

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Class ID</th>
              <th>Course</th>
              <th>Code</th>
              <th>Start</th>
              <th>End</th>
              <th>Time</th>
              <th>Trainer</th>
              <th>Invitation</th>
              <th>Learners</th>
              <th>Status</th>
              {!mine && <th aria-label="Actions" />}
            </tr>
          </thead>
          <tbody>
            {!data && !error && (
              <tr><td colSpan={mine ? 10 : 11}><Spinner /></td></tr>
            )}
            {data && data.rows.length === 0 && (
              <tr><td colSpan={mine ? 10 : 11} className="table-empty">No classes found.</td></tr>
            )}
            {data?.rows.map((r) => <ClassTableRow key={r.runId} row={r} onOpen={mine ? undefined : () => setOpenRunId(r.runId)} />)}
          </tbody>
        </table>
      </div>

      {data && <Pager page={data.page} pages={data.pages} total={data.total} nouns={["class", "classes"]} onPage={setPage} />}
    </section>
  );
}

function ClassTableRow({ row, onOpen }: { row: ClassRowDto; onOpen?: () => void }) {
  return (
    <tr>
      <td className="tabular">{row.classId}</td>
      <td>{row.courseTitle}</td>
      <td className="muted">{row.courseCode}</td>
      <td className="tabular">{fmtDate(row.startDate)}</td>
      <td className="tabular">{fmtDate(row.endDate)}</td>
      <td className="tabular">{fmtTime(row.startTime)}{row.endTime ? ` – ${fmtTime(row.endTime)}` : ""}</td>
      <td>{row.trainer ?? <span className="muted">—</span>}</td>
      <td>
        {row.invitation
          ? <span className="muted">{row.invitation.status[0].toUpperCase() + row.invitation.status.slice(1)}{row.invitation.trainerName ? ` · ${row.invitation.trainerName}` : ""}</span>
          : <span className="muted">—</span>}
      </td>
      <td className="tabular">{row.learners}</td>
      <td><span className={statusClass(row.status)}>{row.status}</span></td>
      {onOpen && <td><button className="btn btn-link" onClick={onOpen}>Details</button></td>}
    </tr>
  );
}

function ClassDetailView({ runId, onBack }: { runId: number; onBack: () => void }) {
  const [data, setData] = useState<ClassDetailDto | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let live = true;
    classesApi.detail(runId)
      .then((res) => { if (live) setData(res); })
      .catch((err) => { if (live) setError(err instanceof ApiError ? err.message : "Could not load the class."); });
    return () => { live = false; };
  }, [runId, reload]);

  return (
    <section>
      <div className="page-head">
        <h1 className="page-title">
          <ClassIcon />
          {data ? `${data.run.classId} · ${data.run.courseTitle}` : "Class"}
        </h1>
        <div className="page-actions">
          {data && <button className="btn" onClick={() => setEditing(true)}>Edit details</button>}
          <button className="btn" onClick={onBack}>Back to classes</button>
        </div>
      </div>

      {notice && <p className="msg-note" role="status">{notice}</p>}
      {editing && data && (
        <ClassForm
          mode="edit"
          run={data.run}
          onClose={() => setEditing(false)}
          onSaved={(message) => { setEditing(false); setNotice(message); setReload((n) => n + 1); }}
        />
      )}
      {error && <p className="msg-error" role="alert">{error}</p>}
      {!data && !error && <Spinner />}

      {data && (
        <>
          <div className="grid-2">
            <Card title="Class">
              <Field label="Status"><span className={statusClass(data.run.status)}>{data.run.status}</span></Field>
              <Field label="Course code">{data.run.courseCode}</Field>
              <Field label="Dates">{fmtDate(data.run.startDate)} – {fmtDate(data.run.endDate)}</Field>
              <Field label="Time">{fmtTime(data.run.startTime)} – {fmtTime(data.run.endTime)}</Field>
              <Field label="Sessions">{data.run.numSessions ?? "—"}</Field>
              <Field label="Type">{MODE[data.run.modeOfTraining] ?? "—"}</Field>
              <Field label="Venue">{data.run.venue || "—"}</Field>
              <Field label="Room">{data.run.room || "—"}</Field>
              <Field label="Virtual link">{data.run.virtualLink ? <span className="break">{data.run.virtualLink}</span> : "—"}</Field>
              <Field label="Registration">{fmtDate(data.run.regOpenDate)} – {fmtDate(data.run.regCloseDate)}</Field>
            </Card>
            <Card title="Trainer">
              {data.trainer
                ? <>
                    <Field label="Name">{data.trainer.name || "—"}</Field>
                    <Field label="Email">{data.trainer.email || "—"}</Field>
                    <Field label="Tel">{data.trainer.tel || "—"}</Field>
                  </>
                : <p className="muted">No trainer yet.</p>}
              <TrainerAssign runId={runId} onAssigned={(message) => { setNotice(message); setReload((n) => n + 1); }} />
            </Card>
          </div>

          <h2 className="section-title">Learners ({data.learners.length})</h2>
          <AddLearner runId={runId} onAdded={(message) => { setNotice(message); setReload((n) => n + 1); }} />
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Name</th><th>Email</th><th>Added</th></tr></thead>
              <tbody>
                {data.learners.length === 0 && <tr><td colSpan={3} className="table-empty">No learners registered yet.</td></tr>}
                {data.learners.map((l) => (
                  <tr key={l.email}><td>{l.name || "—"}</td><td>{l.email}</td><td className="tabular">{l.addedAt}</td></tr>
                ))}
              </tbody>
            </table>
          </div>

          <h2 className="section-title">Trainer invitations</h2>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Trainer</th><th>Email</th><th>Status</th><th>Sent</th><th>Responded</th></tr></thead>
              <tbody>
                {data.invitations.length === 0 && <tr><td colSpan={5} className="table-empty">No invitations sent.</td></tr>}
                {data.invitations.map((i, n) => (
                  <tr key={n}>
                    <td>{i.trainerName}</td><td>{i.trainerEmail}</td>
                    <td>{i.status[0].toUpperCase() + i.status.slice(1)}</td>
                    <td className="tabular">{i.sentAt ?? "—"}</td><td className="tabular">{i.respondedAt ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

/** Staff pick an active trainer account for this class (not a candidate: the class gets this trainer at once). */
function TrainerAssign({ runId, onAssigned }: { runId: number; onAssigned: (message: string) => void }) {
  const [trainers, setTrainers] = useState<{ id: number; name: string }[]>([]);
  const [choice, setChoice] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    usersApi.list("trainer", "", "", 1)
      .then((res) => setTrainers(res.rows.filter((r) => r.active).map((r) => ({ id: r.id, name: r.name }))))
      .catch(() => setTrainers([]));
  }, []);

  async function assign() {
    if (!choice) return;
    setError("");
    setBusy(true);
    try {
      const res = await classesApi.assignTrainer(runId, choice);
      onAssigned(`${res.classId}: ${res.trainer} is now the trainer.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not assign the trainer.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="trainer-assign">
      <label className="field">
        <span className="field-label">Assign a trainer</span>
        <select className="input" value={choice} onChange={(e) => setChoice(Number(e.target.value))}>
          <option value={0}>Choose an active trainer</option>
          {trainers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </label>
      {error && <p className="msg-error" role="alert">{error}</p>}
      <button className="btn" onClick={assign} disabled={!choice || busy}>{busy ? "Assigning…" : "Assign trainer"}</button>
    </div>
  );
}

/** Add a learner who already has a storefront account. New accounts are still created in PHP. */
function AddLearner({ runId, onAdded }: { runId: number; onAdded: (message: string) => void }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await classesApi.addLearner(runId, email, name);
      setEmail("");
      setName("");
      onAdded(`${res.learner} added to ${res.classId}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not add the learner.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={add} className="add-learner">
      <input className="input" type="email" placeholder="Learner email (existing account)" aria-label="Learner email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <input className="input" placeholder="Name on the roster" aria-label="Learner name" value={name} onChange={(e) => setName(e.target.value)} required />
      <button className="btn" type="submit" disabled={busy}>{busy ? "Adding…" : "Add learner"}</button>
      {error && <p className="msg-error" role="alert">{error}</p>}
    </form>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="card">
      <h3 className="card-title">{title}</h3>
      {children}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="field-row">
      <span className="field-label">{label}</span>
      <span className="field-value">{children}</span>
    </div>
  );
}

const ClassIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 19.5V5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2z" /><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H18" />
  </svg>
);
