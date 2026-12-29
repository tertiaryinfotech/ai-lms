import { createHash, randomBytes } from "node:crypto";
import { adminState, type Session } from "./adminState.js";

// Staff sign-in sessions. A random token goes to the browser in an HttpOnly cookie; the server keeps only its
// SHA-256 digest. Stored by adminState.ts: in memory locally (a restart signs everyone out), in shared PostgreSQL
// tables on the hosted API.

export type { Session } from "./adminState.js";
export const SESSION_COOKIE = "tia_admin";
const SESSION_SECONDS = 8 * 60 * 60; // the PHP admin session lifetime

const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const now = () => Math.floor(Date.now() / 1000);

function readCookie(header: string | undefined, name: string): string | null {
  const part = header?.split(/;\s*/).find((p) => p.startsWith(name + "="));
  const value = part?.slice(name.length + 1);
  return value && /^[a-f0-9]{64}$/.test(value) ? value : null;
}

const cookieHeader = (value: string, maxAge: number) =>
  `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;

export async function createSession(session: Omit<Session, "expires">): Promise<string> {
  const token = randomBytes(32).toString("hex");
  await adminState().sessionPut(digest(token), { ...session, expires: now() + SESSION_SECONDS });
  return cookieHeader(token, SESSION_SECONDS);
}

export async function getSession(cookieHeader: string | undefined): Promise<Session | null> {
  const token = readCookie(cookieHeader, SESSION_COOKIE);
  if (!token) return null;
  const key = digest(token);
  const session = await adminState().sessionGet(key);
  if (!session) return null;
  if (session.expires <= now()) {
    await adminState().sessionDelete(key);
    return null;
  }
  return session;
}

export async function updateSession(header: string | undefined, patch: Partial<Session>): Promise<void> {
  const token = readCookie(header, SESSION_COOKIE);
  if (token) await adminState().sessionPatch(digest(token), patch);
}

export async function endSession(header: string | undefined): Promise<string> {
  const token = readCookie(header, SESSION_COOKIE);
  if (token) await adminState().sessionDelete(digest(token));
  return cookieHeader("", 0);
}
