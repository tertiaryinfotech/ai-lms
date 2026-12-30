// Course registration on our own site (no online payment yet: staff confirm the payment with the learner).
// The class comes from the schedule (?class=<id>). Submits to the admin API, which saves it and emails staff.
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";

const API = "https://advsafe-admin-api.vercel.app";

type PublicClass = { id: number; course_name: string; dates: string[]; venue: string; language: string; fee_excl_gst: string | number | null; enabled: boolean };
type Trainee = { name: string; nric: string; dob: string; email: string; phone: string; citizen: string; race: string; qualification: string; gender: string };

const BLANK: Trainee = { name: "", nric: "", dob: "", email: "", phone: "", citizen: "Singaporean", race: "", qualification: "", gender: "" };
const MAX_TRAINEES = 50;

export function RegisterPage() {
  const [params] = useSearchParams();
  const classId = Number(params.get("class"));
  const [klass, setKlass] = useState<PublicClass | null | undefined>(undefined);
  const [sponsorship, setSponsorship] = useState<"self" | "company">("self");
  const [company, setCompany] = useState({ name: "", uen: "", existing: true });
  const [contact, setContact] = useState({ name: "", email: "", phone: "" });
  const [trainees, setTrainees] = useState<Trainee[]>([{ ...BLANK }]);
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<number | null>(null);

  useEffect(() => {
    fetch(`${API}/api/public/advsafe/classes`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((list: PublicClass[]) => setKlass(list.find((c) => c.id === classId && c.enabled) ?? null))
      .catch(() => setKlass(null));
  }, [classId]);

  function setTrainee(i: number, key: keyof Trainee, value: string) {
    setTrainees((list) => list.map((t, n) => (n === i ? { ...t, [key]: value } : t)));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await fetch(`${API}/api/public/advsafe/registrations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          class_id: classId, sponsorship,
          company_name: company.name, company_uen: company.uen, company_existing: company.existing,
          contact_name: contact.name, contact_email: contact.email, contact_phone: contact.phone,
          trainees, terms,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Could not save the registration. Please try again.");
      setDone(Number(body.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the registration. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (klass === undefined) return <section className="register-page"><p className="muted">Loading the class...</p></section>;
  if (klass === null) {
    return (
      <section className="register-page">
        <h1>Registration</h1>
        <p className="muted">This class is not available for registration. Please <Link to="/courses/schedule">choose another class</Link>.</p>
      </section>
    );
  }
  if (done !== null) {
    return (
      <section className="register-page">
        <h1>Thank you</h1>
        <p>Your registration for <strong>{klass.course_name}</strong> has been received (reference {done}). Our team will contact you to confirm and arrange payment.</p>
        <p><Link to="/courses/schedule">Back to the course schedule</Link></p>
      </section>
    );
  }

  const excl = klass.fee_excl_gst === null || klass.fee_excl_gst === "" ? null : Number(klass.fee_excl_gst);
  return (
    <section className="register-page">
      <h1>Course Registration</h1>
      <div className="register-class">
        <h2>{klass.course_name}</h2>
        <p><strong>Course date(s):</strong> {klass.dates.join("; ")}</p>
        <p><strong>Venue:</strong> {klass.venue} &middot; <strong>Language:</strong> {klass.language}</p>
        {excl !== null && Number.isFinite(excl) && <p><strong>Course fee:</strong> SGD {excl.toFixed(2)} (excl. GST)</p>}
      </div>

      <form onSubmit={submit} className="register-form">
        <fieldset>
          <legend>Registration type</legend>
          <label><input type="radio" name="sponsorship" checked={sponsorship === "self"} onChange={() => setSponsorship("self")} /> Self Sponsored</label>
          <label><input type="radio" name="sponsorship" checked={sponsorship === "company"} onChange={() => setSponsorship("company")} /> Company Sponsored</label>
        </fieldset>

        {sponsorship === "company" && (
          <fieldset>
            <legend>Company details</legend>
            <label>Company name *<input required value={company.name} onChange={(e) => setCompany({ ...company, name: e.target.value })} /></label>
            <label>Company UEN *<input required value={company.uen} onChange={(e) => setCompany({ ...company, uen: e.target.value })} /></label>
            <label><input type="radio" name="existing" checked={company.existing} onChange={() => setCompany({ ...company, existing: true })} /> Existing company</label>
            <label><input type="radio" name="existing" checked={!company.existing} onChange={() => setCompany({ ...company, existing: false })} /> New company</label>
          </fieldset>
        )}

        <fieldset>
          <legend>Contact person</legend>
          <label>Name *<input required value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} /></label>
          <label>Email *<input required type="email" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} /></label>
          <label>Phone *<input required value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} /></label>
        </fieldset>

        {trainees.map((t, i) => (
          <fieldset key={i}>
            <legend>Trainee {i + 1}</legend>
            <label>Name as per NRIC / FIN *<input required value={t.name} onChange={(e) => setTrainee(i, "name", e.target.value)} /></label>
            <label>NRIC / FIN *<input required value={t.nric} onChange={(e) => setTrainee(i, "nric", e.target.value)} /></label>
            <label>Date of birth (dd/mm/yyyy)<input value={t.dob} onChange={(e) => setTrainee(i, "dob", e.target.value)} /></label>
            <label>Email *<input required type="email" value={t.email} onChange={(e) => setTrainee(i, "email", e.target.value)} /></label>
            <label>Mobile *<input required value={t.phone} onChange={(e) => setTrainee(i, "phone", e.target.value)} /></label>
            <label>Citizenship
              <select value={t.citizen} onChange={(e) => setTrainee(i, "citizen", e.target.value)}>
                <option>Singaporean</option><option>Singapore Permanent Resident</option><option>Foreigner</option>
              </select>
            </label>
            <label>Highest qualification<input value={t.qualification} onChange={(e) => setTrainee(i, "qualification", e.target.value)} /></label>
            <label>Gender
              <select value={t.gender} onChange={(e) => setTrainee(i, "gender", e.target.value)}>
                <option value="">Select</option><option>Male</option><option>Female</option>
              </select>
            </label>
            {trainees.length > 1 && (
              <button type="button" className="btn btn-pill" onClick={() => setTrainees((list) => list.filter((_, n) => n !== i))}>Remove trainee {i + 1}</button>
            )}
          </fieldset>
        ))}
        {trainees.length < MAX_TRAINEES && (
          <button type="button" className="btn btn-pill" onClick={() => setTrainees((list) => [...list, { ...BLANK }])}>Add another trainee</button>
        )}

        <label className="register-terms">
          <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
          By registering for this course, I accept the <Link to="/terms-conditions">Terms and Conditions</Link>.
        </label>

        {error && <p role="alert" className="form-error">{error}</p>}
        <button type="submit" className="btn btn-primary btn-pill" disabled={busy || !terms}>{busy ? "Sending..." : "Submit registration"}</button>
      </form>
    </section>
  );
}
