import { useState } from "react";
import type { FormEvent } from "react";
import { api, ApiError } from "./api";

type Mode = "code" | "password";

/** Staff sign-in: email plus an emailed code (the PHP default), or email plus password. */
export function LoginPage({ onSignedIn }: { onSignedIn: () => void }) {
  const [mode, setMode] = useState<Mode>("code");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function sendCode(e: FormEvent) {
    e.preventDefault();
    return run(async () => {
      const res = await api.sendCode(email);
      setCodeSent(true);
      setNote(res.message);
    });
  }

  function verifyCode(e: FormEvent) {
    e.preventDefault();
    return run(async () => {
      await api.verifyCode(email, code);
      onSignedIn();
    });
  }

  function signInPassword(e: FormEvent) {
    e.preventDefault();
    return run(async () => {
      await api.login(email, password);
      onSignedIn();
    });
  }

  return (
    <div className="login-wrap">
      <div className="login-card">
        <h1>Admin sign-in</h1>
        <p className="sub">Advance Safe Consultants — staff only</p>

        <div className="theme-switch" role="group" aria-label="Sign-in method" style={{ marginBottom: 16 }}>
          <button type="button" aria-pressed={mode === "code"} onClick={() => { setMode("code"); setError(""); }}>Email code</button>
          <button type="button" aria-pressed={mode === "password"} onClick={() => { setMode("password"); setError(""); }}>Password</button>
        </div>

        {mode === "code" && !codeSent && (
          <form className="stack" onSubmit={sendCode}>
            <div className="field">
              <label htmlFor="email">Work email</label>
              <input id="email" className="input" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <button className="btn btn-primary" disabled={busy}>Email me a code</button>
          </form>
        )}

        {mode === "code" && codeSent && (
          <form className="stack" onSubmit={verifyCode}>
            <p className="msg-note">{note}</p>
            <div className="field">
              <label htmlFor="code">6-digit code</label>
              <input id="code" className="input" inputMode="numeric" autoComplete="one-time-code" required maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} />
            </div>
            <div className="row-end">
              <button type="button" className="btn-link btn" onClick={() => { setCodeSent(false); setCode(""); setError(""); }}>Use a different email</button>
              <button className="btn btn-primary" disabled={busy}>Sign in</button>
            </div>
          </form>
        )}

        {mode === "password" && (
          <form className="stack" onSubmit={signInPassword}>
            <div className="field">
              <label htmlFor="email-pw">Work email</label>
              <input id="email-pw" className="input" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="password">Password</label>
              <input id="password" className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <button className="btn btn-primary" disabled={busy}>Sign in</button>
          </form>
        )}

        <p className="msg-error" role="alert">{error}</p>
      </div>
    </div>
  );
}
