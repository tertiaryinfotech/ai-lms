import { useState } from "react";
import type { FormEvent } from "react";
import { api, ApiError } from "./api";

type Mode = "code" | "password";

/** Two sign-in screens, as on the Tertiary site: /learnerlogin and /adminlogin. */
export function loginVariant(): "learner" | "admin" {
  return window.location.pathname.startsWith("/learnerlogin") ? "learner" : "admin";
}

const COPY = {
  admin: {
    tag: "Staff portal",
    title: "Welcome to the Advance Safe Management System",
    intro: "One place to run your training business: courses, class schedules, learner registrations, trainers, certificates and the numbers behind them.",
    heading: "Sign in to the staff portal",
    features: [
      ["Courses and schedules", "Create and edit courses, class dates and schedule templates."],
      ["Classes, rosters and attendance", "Every registration becomes a class roster; mark attendance and assign trainers."],
      ["Learner registrations", "Track sign-ups, payments and invoices."],
      ["Certificates", "Issued and emailed when a confirmed class completes."],
      ["Dashboard and insights", "Sign-ups by week and month, popular courses and search terms."],
    ],
    google: true,
  },
  learner: {
    tag: "Learner portal",
    title: "Welcome to your learner portal",
    intro: "See your classes, attendance, certificates and billing history in one place.",
    heading: "Sign in to the learner portal",
    features: [
      ["My classes", "Your confirmed classes, dates and class details."],
      ["Browse courses", "Find courses and check upcoming dates."],
      ["Attendance and feedback", "Mark your attendance and complete class surveys."],
      ["Certificates", "Download the certificates you have earned."],
      ["Billing history", "Your registrations and invoices."],
    ],
    google: false,
  },
} as const;

/** Staff and learner sign-in, in the layout and behaviour of the ai-mms admin login. */
export function LoginPage({ onSignedIn }: { onSignedIn: () => void }) {
  const variant = loginVariant();
  const copy = COPY[variant];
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

  function switchMode() {
    setMode(mode === "code" ? "password" : "code");
    setCodeSent(false);
    setCode("");
    setError("");
  }

  return (
    <div className="auth-page">
      <aside className="auth-left">
        <div className="auth-logo"><img src="/advance-safe-logo.png" alt="Advance Safe Consultants" /></div>
        <p className="auth-tag">{copy.tag}</p>
        <h1 className="auth-title">{copy.title}</h1>
        <p className="auth-intro">{copy.intro}</p>
        <div className="auth-features">
          <p className="auth-features-head">What you can do here</p>
          {copy.features.map(([name, text]) => (
            <div key={name} className="auth-feature">
              <strong>{name}</strong>
              <span>{text}</span>
            </div>
          ))}
        </div>
        <p className="auth-powered">Powered by Advance Safe Consultants Pte Ltd</p>
      </aside>

      <main className="auth-right">
        <div className="auth-form">
          <p className="auth-welcome">Welcome back</p>
          <h2>{copy.heading}</h2>

          {mode === "code" && !codeSent && (
            <form className="auth-stack" onSubmit={sendCode}>
              <p className="auth-sub">Enter your email and we&rsquo;ll send you a one-time code — no password needed.</p>
              {copy.google && (
                <>
                  <button type="button" className="auth-google" disabled title="Google sign-in is not set up yet">
                    Sign in with Google (not set up yet)
                  </button>
                  <p className="auth-or"><span>OR</span></p>
                </>
              )}
              <label className="auth-label" htmlFor="email">Email</label>
              <input id="email" className="auth-input" type="email" autoComplete="username" placeholder="Enter your email address" required value={email} onChange={(e) => setEmail(e.target.value)} />
              <button className="auth-primary" disabled={busy}>Send OTP</button>
            </form>
          )}

          {mode === "code" && codeSent && (
            <form className="auth-stack" onSubmit={verifyCode}>
              <p className="auth-sub">{note}</p>
              <label className="auth-label" htmlFor="code">6-digit code</label>
              <input id="code" className="auth-input" inputMode="numeric" autoComplete="one-time-code" required maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} />
              <button className="auth-primary" disabled={busy}>Verify &amp; log in</button>
              <button type="button" className="auth-link" onClick={() => { setCodeSent(false); setCode(""); setError(""); }}>Use a different email</button>
            </form>
          )}

          {mode === "password" && (
            <form className="auth-stack" onSubmit={signInPassword}>
              <p className="auth-sub">Sign in with your email and password.</p>
              <label className="auth-label" htmlFor="email-pw">Email</label>
              <input id="email-pw" className="auth-input" type="email" autoComplete="username" placeholder="Enter your email address" required value={email} onChange={(e) => setEmail(e.target.value)} />
              <label className="auth-label" htmlFor="password">Password</label>
              <input id="password" className="auth-input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
              <button className="auth-primary" disabled={busy}>Sign in</button>
            </form>
          )}

          <p className="auth-alt">
            <button type="button" className="auth-link" onClick={switchMode}>
              {mode === "code" ? "Login with password instead" : "Login with OTP instead"}
            </button>
          </p>

          <p className="auth-error" role="alert">{error}</p>

          <div className="auth-footer">
            <a href="https://advsafe-site.vercel.app/privacy-policy">Privacy Policy</a>
            <a href="https://advsafe-site.vercel.app/terms-conditions">Terms &amp; Conditions</a>
            <a href="https://advsafe-site.vercel.app/">Advance Safe</a>
          </div>
        </div>
      </main>
    </div>
  );
}
