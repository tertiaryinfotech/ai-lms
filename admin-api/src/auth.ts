// Staff sign-in for /adminlogin. Rules follow the PHP admin:
//  - email only (never a username box; CLAUDE.md "Admin login is email-only")
//  - password sign-in, or a 6-digit code emailed to the account (the PHP staff default)
//  - the account must be active and hold at least one staff role
//  - 10 failed password attempts for an email lock it for 15 minutes
//  - an account with a forced password change gets no access until it is changed
//  - several roles: the user picks one (PHP role-select); a single role applies at once

import { randomInt, createHash, timingSafeEqual } from "node:crypto";
import { mysqlAuthStore, type AuthStore, type StaffRow } from "./authData.js";
import { verifyPassword } from "./passwords.js";
import { ROLE_LABELS, isRoleCode, sortRoles, type RoleCode } from "./roles.js";
import { allowAttempt, clearFailures, isLocked, recordFailure } from "./throttle.js";
import { createSession, updateSession, type Session } from "./sessions.js";
import { adminState } from "./adminState.js";
import { sendStaffCode } from "./mail.js";

export const WRONG_PASSWORD = "Username or password is not correct.";
export const LOCKED = "Too many failed sign-in attempts. Please wait 15 minutes, or sign in with an email code.";
const LOCK_MAX = 10;
const LOCK_SECONDS = 15 * 60;
const CODE_SECONDS = 10 * 60;
const CODE_MAX_TRIES = 5;

/** The database the sign-in reads from (MySQL until the route switch). */
let store: AuthStore = mysqlAuthStore;
export function useAuthStore(next: AuthStore) {
  store = next;
}

const normaliseEmail = (value: unknown) => (typeof value === "string" ? value.trim().toLowerCase() : "");
const looksLikeEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

function findStaff(email: string): Promise<StaffRow | null> {
  return store.findStaff(email);
}

async function rolesOf(userId: number): Promise<RoleCode[]> {
  return sortRoles((await store.roleCodes(userId)).filter(isRoleCode));
}

type LoginOutcome =
  | { ok: true; cookie: string }
  | { ok: false; message: string };

/** Build the session for a verified staff row, after the account and role checks. */
async function openSession(staff: StaffRow): Promise<LoginOutcome> {
  if (!staff.is_active) return { ok: false, message: "This account is inactive." };
  const roles = await rolesOf(staff.user_id);
  if (roles.length === 0) return { ok: false, message: "Access denied." };
  const session: Omit<Session, "expires"> = {
    userId: staff.user_id,
    activeRole: roles.length === 1 ? roles[0] : null,
    forcePasswordChange: Boolean(staff.mmd_force_password_change),
  };
  return { ok: true, cookie: await createSession(session) };
}

export async function signInWithPassword(emailInput: unknown, password: unknown): Promise<LoginOutcome> {
  const email = normaliseEmail(emailInput);
  if (!looksLikeEmail(email) || typeof password !== "string" || password === "") {
    return { ok: false, message: WRONG_PASSWORD };
  }
  if (await isLocked(`pw:${email}`, LOCK_MAX, LOCK_SECONDS)) return { ok: false, message: LOCKED };

  const staff = await findStaff(email);
  const valid = staff ? await verifyPassword(password, staff.password) : await verifyPassword(password, null);
  if (!staff || !valid) {
    await recordFailure(`pw:${email}`, LOCK_SECONDS);
    return { ok: false, message: WRONG_PASSWORD };
  }
  await clearFailures(`pw:${email}`);
  return openSession(staff);
}

// One-time codes: email -> hashed code, owner and tries. Stored by adminState.ts.
const codeDigest = (code: string) => createHash("sha256").update(code).digest("hex");

/** Always answers the same way, so the reply does not reveal whether the email has an account. */
export async function sendSignInCode(emailInput: unknown): Promise<{ ok: boolean; message: string }> {
  const email = normaliseEmail(emailInput);
  const generic = "If an account exists with this email, a code has been sent.";
  if (!looksLikeEmail(email)) return { ok: false, message: "Please enter a valid email address." };
  if (!(await allowAttempt(`otp:${email}`, 3, LOCK_SECONDS))) {
    return { ok: false, message: "Too many attempts. Please try again later." };
  }
  const staff = await findStaff(email);
  if (staff?.is_active && (await rolesOf(staff.user_id)).length > 0) {
    const code = randomInt(1_000_000).toString().padStart(6, "0");
    await adminState().challengePut(email, { userId: staff.user_id, digest: codeDigest(code), tries: 0, expires: Date.now() + CODE_SECONDS * 1000 });
    await sendStaffCode(email, staff.firstname ?? "", code);
  }
  return { ok: true, message: generic };
}

export async function signInWithCode(emailInput: unknown, codeInput: unknown): Promise<LoginOutcome> {
  const email = normaliseEmail(emailInput);
  const code = typeof codeInput === "string" ? codeInput.replace(/\D/g, "") : "";
  const bad = { ok: false as const, message: "Invalid code. Please try again." };
  const challenge = await adminState().challengeGet(email);
  if (!challenge || challenge.expires < Date.now() || code.length !== 6) return bad;
  const tries = await adminState().challengeTry(email);
  if (tries > CODE_MAX_TRIES) {
    await adminState().challengeDelete(email);
    return bad;
  }
  const a = Buffer.from(challenge.digest);
  const b = Buffer.from(codeDigest(code));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return bad;
  await adminState().challengeDelete(email);
  const staff = await store.staffById(challenge.userId);
  return staff ? openSession(staff) : bad;
}

/** Shape the signed-in user for the browser. */
export async function describeSession(session: Session) {
  const staff = await store.staffById(session.userId);
  const roles = await rolesOf(session.userId);
  return {
    user: staff
      ? { id: staff.user_id, name: [staff.firstname, staff.lastname].filter(Boolean).join(" ") || staff.email, email: staff.email }
      : null,
    roles: roles.map((code) => ({ code, label: ROLE_LABELS[code] })),
    activeRole: session.activeRole,
    needsRoleSelect: session.activeRole === null && roles.length > 1,
    forcePasswordChange: session.forcePasswordChange,
  };
}

/** Switch the active role. Only a role the user actually holds is accepted. */
export async function chooseRole(session: Session, cookieHeader: string | undefined, role: unknown): Promise<boolean> {
  if (!isRoleCode(role)) return false;
  const roles = await rolesOf(session.userId);
  if (!roles.includes(role)) return false;
  await updateSession(cookieHeader, { activeRole: role });
  return true;
}
