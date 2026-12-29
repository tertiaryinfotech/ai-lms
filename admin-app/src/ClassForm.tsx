// Create class and edit class details (admin-api classWrites.ts). Dates and times are only set on create;
// editing them is not built yet and is shown read-only here.
import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { ApiError, classesApi, usersApi } from "./api";
import type { ClassCreateDto, ClassDetailDto, ClassEditDto } from "./api";

type Run = ClassDetailDto["run"];
type Props =
  | { mode: "create"; onClose: () => void; onSaved: (message: string) => void }
  | { mode: "edit"; run: Run; onClose: () => void; onSaved: (message: string) => void };

const MODES: [number, string][] = [[1, "Physical"], [2, "Virtual"], [3, "Hybrid"], [4, "Other"]];

type Form = ClassEditDto & { course_sku: string; start_date: string; end_date: string; start_time: string; end_time: string; trainer_user_id: number };

const blank: Form = {
  course_sku: "", start_date: "", end_date: "", start_time: "", end_time: "", trainer_user_id: 0,
  venue_block: "", venue_street: "", venue_building: "", venue_floor: "", venue_unit: "", postal_code: "", room: "",
  reg_open_date: "", reg_close_date: "", wheelchair: false, mode_of_training: 1, admin_email: "", virtual_link: "", vacancy: "A",
};

function fromRun(run: Run): Form {
  return {
    ...blank,
    course_sku: run.courseCode,
    start_date: run.startDate, end_date: run.endDate ?? "",
    start_time: run.startTime?.slice(0, 5) ?? "", end_time: run.endTime?.slice(0, 5) ?? "",
    venue_block: run.venueBlock, venue_street: run.venueStreet, venue_building: run.venueBuilding,
    venue_floor: run.venueFloor, venue_unit: run.venueUnit, postal_code: run.postalCode, room: run.room,
    reg_open_date: run.regOpenDate ?? "", reg_close_date: run.regCloseDate ?? "",
    wheelchair: run.wheelchair, mode_of_training: run.modeOfTraining || 1, admin_email: run.adminEmail,
    virtual_link: run.virtualLink, vacancy: run.vacancy || "A",
  };
}

export function ClassForm(props: Props) {
  const editing = props.mode === "edit";
  const [form, setForm] = useState<Form>(() => (props.mode === "edit" ? fromRun(props.run) : blank));
  const [trainers, setTrainers] = useState<{ id: number; name: string }[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (editing) return;
    usersApi.list("trainer", "", "", 1)
      .then((res) => setTrainers(res.rows.filter((r) => r.active).map((r) => ({ id: r.id, name: r.name }))))
      .catch(() => setTrainers([]));
  }, [editing]);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));
  const text = (key: keyof Form) => ({ value: String(form[key] ?? ""), onChange: (e: { target: { value: string } }) => set(key, e.target.value as never) });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      if (props.mode === "create") {
        const res = await classesApi.create(form as ClassCreateDto);
        let message = `Class ${res.classId} created.`;
        if (res.trainerRequested) {
          message += res.trainerAdded
            ? " The trainer is a candidate for this course; send the invitation from Assign Trainer."
            : " The trainer was not added (already a candidate, or not an active trainer).";
        }
        props.onSaved(message);
      } else {
        // Dates and times are not sent on edit: the API refuses them until that step is built.
        const { course_sku, start_date, end_date, start_time, end_time, trainer_user_id, ...editable } = form;
        const res = await classesApi.update(props.run.runId, editable);
        props.onSaved(`${res.classId} saved: ${res.changed.join(", ")}.`);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-scrim" role="presentation" onClick={props.onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="class-form-title" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2 id="class-form-title">{editing ? `Edit ${props.run.classId}` : "Create class"}</h2>
          <button className="btn-link btn" onClick={props.onClose} aria-label="Close">Close</button>
        </div>
        <form onSubmit={submit} className="form-stack">
          {!editing && (
            <>
              <Field label="Course code (C-prefix, e.g. C010)">
                <input className="input" required {...text("course_sku")} />
              </Field>
              <div className="grid-2">
                <Field label="Start date"><input className="input" type="date" required {...text("start_date")} /></Field>
                <Field label="End date"><input className="input" type="date" {...text("end_date")} /></Field>
                <Field label="Start time"><input className="input" type="time" {...text("start_time")} /></Field>
                <Field label="End time"><input className="input" type="time" {...text("end_time")} /></Field>
              </div>
            </>
          )}
          {editing && (
            <p className="msg-note">Dates and times: {form.start_date}{form.end_date ? ` to ${form.end_date}` : ""}
              {form.start_time ? `, ${form.start_time}${form.end_time ? `–${form.end_time}` : ""}` : ""}. Changing them is not available here yet.</p>
          )}

          <div className="grid-2">
            <Field label="Registration opens"><input className="input" type="date" {...text("reg_open_date")} /></Field>
            <Field label="Registration closes"><input className="input" type="date" {...text("reg_close_date")} /></Field>
            <Field label="Type">
              <select className="input" {...{ value: form.mode_of_training, onChange: (e: { target: { value: string } }) => set("mode_of_training", Number(e.target.value)) }}>
                {MODES.map(([n, label]) => <option key={n} value={n}>{label}</option>)}
              </select>
            </Field>
            <Field label="Vacancy">
              <select className="input" {...text("vacancy")}>
                <option value="A">Available</option><option value="L">Limited</option><option value="F">Full</option>
              </select>
            </Field>
          </div>

          <div className="grid-2">
            <Field label="Block"><input className="input" {...text("venue_block")} /></Field>
            <Field label="Street"><input className="input" {...text("venue_street")} /></Field>
            <Field label="Building"><input className="input" {...text("venue_building")} /></Field>
            <Field label="Postal code"><input className="input" {...text("postal_code")} /></Field>
            <Field label="Floor"><input className="input" {...text("venue_floor")} /></Field>
            <Field label="Unit"><input className="input" {...text("venue_unit")} /></Field>
            <Field label="Room"><input className="input" {...text("room")} /></Field>
            <Field label="Admin email"><input className="input" type="email" {...text("admin_email")} /></Field>
          </div>
          <Field label="Virtual link (http or https)"><input className="input" type="url" {...text("virtual_link")} /></Field>
          <label className="check">
            <input type="checkbox" checked={form.wheelchair} onChange={(e) => set("wheelchair", e.target.checked)} />
            <span>Wheelchair accessible venue</span>
          </label>

          {!editing && (
            <Field label="Trainer (added as a candidate, not assigned)">
              <select className="input" value={form.trainer_user_id} onChange={(e) => set("trainer_user_id", Number(e.target.value))}>
                <option value={0}>No trainer for now</option>
                {trainers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Field>
          )}

          {error && <p className="msg-error" role="alert">{error}</p>}
          <div className="form-actions">
            <button type="button" className="btn" onClick={props.onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? "Saving…" : editing ? "Save details" : "Create class"}</button>
          </div>
        </form>
      </div>
    </div>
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
