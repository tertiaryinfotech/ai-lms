import { useCallback, useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { ApiError, usersApi } from "./api";
import { Pager } from "./Pager";
import type { StaffDetailDto, UserList, UserRowDto } from "./api";

export type UsersView = "admin" | "trainer" | "learner";

const TITLES: Record<UsersView, string> = {
  admin: "Admin Users",
  trainer: "Manage Trainers",
  learner: "Manage Learners",
};

/** Users pages. `canManage` is false for learners (read-only list) and for the view-only case. */
export function UsersPage({ view, actorId, isTrainingProvider }: { view: UsersView; actorId: number; isTrainingProvider: boolean }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<UserList | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<{ id: number | null } | null>(null);
  const [addingLearner, setAddingLearner] = useState(false);
  const manage = view !== "learner";

  const load = useCallback(async () => {
    setError("");
    try {
      setData(await usersApi.list(view, query, status, page));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load users.");
    }
  }, [view, query, status, page]);

  useEffect(() => {
    load();
  }, [load]);

  // A new view or a new search starts at page one.
  useEffect(() => { setPage(1); }, [view, query, status]);

  async function act(action: () => Promise<unknown>, done: string) {
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(done);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
    }
  }

  async function importFromLms() {
    setError("");
    setNotice("");
    try {
      const s = await usersApi.importFromLms();
      setNotice(`Import done: ${s.created} accounts created, ${s.rolesAdded} roles added, ${s.skipped} skipped, ${s.errors} errors.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The import could not run.");
    }
  }

  return (
    <section>
      <div className="page-head">
        <h1 className="page-title">
          <UsersIcon />
          {TITLES[view]}
        </h1>
        <div className="row-end">
          {view === "trainer" && <button className="btn" onClick={importFromLms}>Import from LMS</button>}
          {manage && (
            <button className="btn btn-primary" onClick={() => setEditing({ id: null })}>
              Add {view === "trainer" ? "trainer" : "user"}
            </button>
          )}
          {view === "learner" && <button className="btn btn-primary" onClick={() => setAddingLearner(true)}>Add learner</button>}
        </div>
      </div>

      {data && (
        <div className="kpi-row">
          <Kpi label="Total" value={data.kpis.total} />
          <Kpi label="Active" value={data.kpis.active} />
          <Kpi label="Disabled" value={data.kpis.inactive} />
        </div>
      )}

      <div className="toolbar">
        <input
          className="input search"
          type="search"
          placeholder="Search by name or email"
          aria-label="Search users"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select className="input select-sm" aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All status</option>
          <option value="1">Active</option>
          <option value="0">Disabled</option>
        </select>
      </div>

      {notice && <p className="msg-note" role="status">{notice}</p>}
      {error && <p className="msg-error" role="alert">{error}</p>}

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Full name</th>
              <th>Email</th>
              {view !== "learner" && <th>Tel</th>}
              <th>Created</th>
              <th>Roles</th>
              <th>Status</th>
              {manage && <th className="actions-col">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {data?.rows.map((u) => (
              <UserTableRow
                key={u.id}
                row={u}
                view={view}
                isSelf={u.id === actorId}
                canManage={manage}
                onEdit={() => setEditing({ id: u.id })}
                onToggle={() => act(() => usersApi.toggle(u.id), u.active ? "User disabled." : "User enabled.")}
                onDelete={() => {
                  if (!window.confirm(`Delete ${u.name || u.email}? This cannot be undone.`)) return;
                  act(() => usersApi.remove(u.id), "User deleted.");
                }}
              />
            ))}
            {data && data.rows.length === 0 && (
              <tr><td colSpan={manage ? 7 : 6} className="table-empty">No users match these filters.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {data && <Pager page={data.page} pages={data.pages} total={data.total} nouns={["user", "users"]} onPage={setPage} />}

      {editing && (
        <UserForm
          view={view}
          id={editing.id}
          isTrainingProvider={isTrainingProvider}
          onClose={() => setEditing(null)}
          onSaved={async (msg) => {
            setEditing(null);
            setNotice(msg);
            await load();
          }}
        />
      )}

      {addingLearner && (
        <LearnerForm
          onClose={() => setAddingLearner(false)}
          onSaved={async (msg) => {
            setAddingLearner(false);
            setNotice(msg);
            await load();
          }}
        />
      )}
    </section>
  );
}

function UserTableRow({ row, isSelf, canManage, onEdit, onToggle, onDelete }: {
  row: UserRowDto; view: UsersView; isSelf: boolean; canManage: boolean;
  onEdit: () => void; onToggle: () => void; onDelete: () => void;
}) {
  return (
    <tr>
      <td className="strong">{row.name || "(no name)"}</td>
      <td className="muted">{row.email}</td>
      {canManage && <td className="muted">{row.tel || "—"}</td>}
      <td className="muted num">{row.created || "—"}</td>
      <td>
        <div className="chips">
          {row.roles.map((r) => <span key={r.code} className="chip">{r.label}</span>)}
        </div>
      </td>
      <td>
        <span className={"status " + (row.active ? "status-on" : "status-off")}>{row.active ? "Active" : "Disabled"}</span>
      </td>
      {canManage && (
        <td className="actions-col">
          {isSelf ? (
            <span className="muted small">your account</span>
          ) : (
            <div className="row-actions">
              <IconButton label="Edit" onClick={onEdit}><PencilIcon /></IconButton>
              <IconButton label={row.active ? "Disable" : "Enable"} onClick={onToggle}><PowerIcon /></IconButton>
              <IconButton label="Delete" onClick={onDelete}><TrashIcon /></IconButton>
            </div>
          )}
        </td>
      )}
    </tr>
  );
}

function Kpi({ label, value }: { label: string; value: number }) {
  return (
    <div className="kpi">
      <span className="kpi-label">{label}</span>
      <span className="kpi-value">{value.toLocaleString("en-US")}</span>
    </div>
  );
}

type FormState = {
  firstname: string; lastname: string; email: string; password: string; active: boolean; roles: string[];
};

/** Create (id null) or edit a staff user. Learners are not edited here. */
function UserForm({ view, id, isTrainingProvider, onClose, onSaved }: {
  view: UsersView; id: number | null; isTrainingProvider: boolean; onClose: () => void; onSaved: (msg: string) => void;
}) {
  const [detail, setDetail] = useState<StaffDetailDto | null>(null);
  const [form, setForm] = useState<FormState>({ firstname: "", lastname: "", email: "", password: "", active: true, roles: view === "trainer" ? ["trainer"] : view === "admin" ? ["admin"] : [] });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (id === null) return;
    usersApi.detail(id).then((d) => {
      setDetail(d);
      setForm({ firstname: d.firstname, lastname: d.lastname, email: d.email, password: "", active: d.active, roles: d.roles });
    }).catch((err) => setError(err instanceof Error ? err.message : "Could not load the user."));
  }, [id]);

  const roleOptions = detail?.staffRoles ?? [
    { code: "trainer", label: "Trainer" }, { code: "developer", label: "Developer" }, { code: "marketing", label: "Marketing" },
    { code: "admin", label: "Admin" }, { code: "training_provider", label: "Training Provider" },
  ];

  function toggleRole(code: string) {
    setForm((f) => ({ ...f, roles: f.roles.includes(code) ? f.roles.filter((r) => r !== code) : [...f.roles, code] }));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const body = {
        firstname: form.firstname, lastname: form.lastname, email: form.email,
        is_active: form.active ? (1 as const) : (0 as const), roles: form.roles,
      };
      if (id === null) {
        await usersApi.create({ ...body, password: form.password });
        onSaved("User created.");
      } else {
        await usersApi.update(id, form.password ? { ...body, password: form.password } : body);
        onSaved("User saved.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-scrim" role="presentation" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="user-form-title" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2 id="user-form-title">{id === null ? "New user" : "Edit user"}</h2>
          <button className="btn-link btn" onClick={onClose} aria-label="Close">Close</button>
        </div>
        <form className="stack" onSubmit={submit}>
          <div className="grid-2">
            <Field label="First name"><input className="input" required value={form.firstname} onChange={(e) => setForm({ ...form, firstname: e.target.value })} /></Field>
            <Field label="Last name"><input className="input" required value={form.lastname} onChange={(e) => setForm({ ...form, lastname: e.target.value })} /></Field>
          </div>
          <Field label="Email (sign-in)"><input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label={id === null ? "Password (at least 7 characters)" : "New password (leave blank to keep)"}>
            <input className="input" type="password" autoComplete="new-password" required={id === null} minLength={form.password ? 7 : undefined} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </Field>
          <fieldset className="roles-fieldset">
            <legend>Roles (the first ticked role is the main one)</legend>
            <div className="roles-grid">
              {roleOptions.map((r) => {
                const superRole = r.code === "training_provider";
                const locked = superRole && !isTrainingProvider;
                return (
                  <label key={r.code} className={"check" + (locked ? " is-disabled" : "")} title={locked ? "Only a Training Provider can give this role" : undefined}>
                    <input type="checkbox" checked={form.roles.includes(r.code)} disabled={locked} onChange={() => toggleRole(r.code)} />
                    <span>{r.label}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <label className="check">
            <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
            <span>Active (can sign in)</span>
          </label>
          {error && <p className="msg-error" role="alert">{error}</p>}
          <div className="row-end">
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" disabled={busy || form.roles.length === 0}>{busy ? "Saving…" : "Save"}</button>
          </div>
        </form>
        {detail && id !== null && detail.roles.includes("trainer") && <CalendarEmails id={id} />}
        {detail && <p className="muted small" style={{ marginTop: 10 }}>User #{detail.id}</p>}
      </div>
    </div>
  );
}

/** A new learner account: the learner signs in later by emailed code, so no password is asked for. */
function LearnerForm({ onClose, onSaved }: { onClose: () => void; onSaved: (msg: string) => void }) {
  const [form, setForm] = useState({ firstname: "", lastname: "", email: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await usersApi.createLearner(form);
      onSaved("Learner created. A welcome email was sent.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the learner.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-scrim" role="presentation" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="learner-form-title" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2 id="learner-form-title">New learner</h2>
          <button className="btn-link btn" onClick={onClose} aria-label="Close">Close</button>
        </div>
        <form className="stack" onSubmit={submit}>
          <div className="grid-2">
            <Field label="First name"><input className="input" required value={form.firstname} onChange={(e) => setForm({ ...form, firstname: e.target.value })} /></Field>
            <Field label="Last name"><input className="input" required value={form.lastname} onChange={(e) => setForm({ ...form, lastname: e.target.value })} /></Field>
          </div>
          <Field label="Email (sign-in)"><input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          {error && <p className="msg-error" role="alert">{error}</p>}
          <div className="row-end">
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Create learner"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

/** Alternate Google Calendar addresses of a trainer; saved on its own, as the PHP form does. */
function CalendarEmails({ id }: { id: number }) {
  const [text, setText] = useState("");
  const [original, setOriginal] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    usersApi.calendarEmails(id).then((d) => {
      const joined = d.emails.join("\n");
      setText(joined);
      setOriginal(joined);
    }).catch((err) => setError(err instanceof Error ? err.message : "Could not load the Calendar emails."));
  }, [id]);

  async function save(e: FormEvent) {
    e.preventDefault();
    setMsg("");
    setError("");
    setBusy(true);
    try {
      const saved = await usersApi.saveCalendarEmails(id, text, original);
      const joined = saved.emails.join("\n");
      setText(joined);
      setOriginal(joined);
      setMsg("Calendar emails saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the Calendar emails.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack calendar-emails" onSubmit={save} style={{ marginTop: 14 }}>
      <Field label="Trainer Calendar email addresses (one per line or comma-separated)">
        <textarea className="input" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      <p className="muted small">Alternate Google Calendar addresses of this trainer. The login email is not needed here.</p>
      {msg && <p className="muted small" role="status">{msg}</p>}
      {error && <p className="msg-error" role="alert">{error}</p>}
      <div className="row-end">
        <button className="btn" disabled={busy}>{busy ? "Saving…" : "Save Calendar emails"}</button>
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
    </label>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button className="icon-btn" title={label} aria-label={label} onClick={onClick}>{children}</button>
  );
}

const svg = (children: ReactNode) => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const PencilIcon = () => svg(<><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" /></>);
const PowerIcon = () => svg(<><path d="M18.36 6.64a9 9 0 1 1-12.73 0" /><line x1="12" y1="2" x2="12" y2="12" /></>);
const TrashIcon = () => svg(<><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6M14 11v6" /></>);
const UsersIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="9" cy="8" r="4" /><path d="M2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1" /><path d="M16 3.1a4 4 0 0 1 0 7.8" /><path d="M22 21v-1a6 6 0 0 0-4-5.6" />
  </svg>
);
