// Account menu pages (ai-mms My Profile and Help and Support). My Profile edits the signed-in user's own first and
// last name and own password (current password required). The rest of the ai-mms profile is not here yet: its
// fields have no storage in the React admin. Data: admin-api src/profile.ts, /api/me.
import { useState } from "react";
import type { FormEvent } from "react";
import { ApiError, profileApi } from "./api";
import type { Me } from "./api";

export function ProfilePage({ me }: { me: Me }) {
  const [firstname, setFirstname] = useState(() => (me.user?.name ?? "").split(" ")[0] ?? "");
  const [lastname, setLastname] = useState(() => (me.user?.name ?? "").split(" ").slice(1).join(" "));
  const [nameMsg, setNameMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function saveName(e: FormEvent) {
    e.preventDefault();
    setNameMsg(null);
    try {
      await profileApi.saveName(firstname, lastname);
      setNameMsg({ ok: true, text: "Saved. The new name shows in the menu after you reload the page." });
    } catch (err) {
      setNameMsg({ ok: false, text: err instanceof ApiError ? err.message : "Could not save the name." });
    }
  }

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    setPwMsg(null);
    if (next !== confirm) { setPwMsg({ ok: false, text: "The new passwords do not match." }); return; }
    try {
      await profileApi.changePassword(current, next);
      setCurrent(""); setNext(""); setConfirm("");
      setPwMsg({ ok: true, text: "Password changed." });
    } catch (err) {
      setPwMsg({ ok: false, text: err instanceof ApiError ? err.message : "Could not change the password." });
    }
  }

  return (
    <section aria-label="My Profile">
      <h2 className="card-title">My Profile</h2>

      <div className="card" style={{ maxWidth: 560, marginBottom: 14 }}>
        <dl style={{ display: "grid", gridTemplateColumns: "160px 1fr", gap: "10px 16px", margin: 0 }}>
          <dt className="muted">Email</dt>
          <dd style={{ margin: 0 }}>{me.user?.email ?? "—"}</dd>
          <dt className="muted">Roles</dt>
          <dd style={{ margin: 0 }}>{me.roles.map((r) => r.label).join(", ") || "—"}</dd>
        </dl>
      </div>

      <form className="card" style={{ maxWidth: 560, marginBottom: 14 }} onSubmit={saveName}>
        <h3 className="card-title">Name</h3>
        <div style={{ display: "grid", gridTemplateColumns: "160px 1fr", gap: "10px 16px", alignItems: "center" }}>
          <label htmlFor="pf-first" className="muted">First name</label>
          <input id="pf-first" className="input" value={firstname} onChange={(e) => setFirstname(e.target.value)} required />
          <label htmlFor="pf-last" className="muted">Last name</label>
          <input id="pf-last" className="input" value={lastname} onChange={(e) => setLastname(e.target.value)} required />
        </div>
        {nameMsg && <p className={nameMsg.ok ? "msg-note" : "msg-error"} role="status">{nameMsg.text}</p>}
        <div style={{ marginTop: 12 }}><button className="btn btn-primary" type="submit">Save name</button></div>
      </form>

      <form className="card" style={{ maxWidth: 560 }} onSubmit={changePassword}>
        <h3 className="card-title">Change password</h3>
        <div style={{ display: "grid", gridTemplateColumns: "160px 1fr", gap: "10px 16px", alignItems: "center" }}>
          <label htmlFor="pf-current" className="muted">Current password</label>
          <input id="pf-current" className="input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
          <label htmlFor="pf-new" className="muted">New password</label>
          <input id="pf-new" className="input" type="password" autoComplete="new-password" minLength={7} value={next} onChange={(e) => setNext(e.target.value)} required />
          <label htmlFor="pf-confirm" className="muted">Confirm new password</label>
          <input id="pf-confirm" className="input" type="password" autoComplete="new-password" minLength={7} value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
        </div>
        {pwMsg && <p className={pwMsg.ok ? "msg-note" : "msg-error"} role="status">{pwMsg.text}</p>}
        <div style={{ marginTop: 12 }}><button className="btn btn-primary" type="submit">Change password</button></div>
      </form>

      <p className="muted small" style={{ marginTop: 14 }}>The rest of the ai-mms profile (bio, trainer profile, certifications, photo and personal details) is not in the React admin yet.</p>
    </section>
  );
}

export function HelpSupportPage() {
  return (
    <section aria-label="Help and Support">
      <h2 className="card-title">Help &amp; Support</h2>
      <div className="card" style={{ maxWidth: 560 }}>
        <dl style={{ display: "grid", gridTemplateColumns: "160px 1fr", gap: "10px 16px", margin: 0 }}>
          <dt className="muted">Opening hours</dt>
          <dd style={{ margin: 0 }}>Mon — Fri, 9:00 AM — 6:00 PM</dd>
          <dt className="muted">Support email</dt>
          <dd style={{ margin: 0 }}><a href="mailto:enquiry@tertiaryinfotech.com">enquiry@tertiaryinfotech.com</a></dd>
        </dl>
      </div>
      <p className="muted small" style={{ marginTop: 14 }}>The ticket form from ai-mms is not copied: it does not save tickets there either.</p>
    </section>
  );
}
