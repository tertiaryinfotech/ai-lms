import { createHash, randomBytes } from "node:crypto";

// Staff sign-in sessions. A random token goes to the browser in an HttpOnly cookie; the server keeps only its
// SHA-256 digest. Held in memory: a restart signs everyone out. Fine for local development; move to a shared
// store before deployment.

export const SESSION_COOKIE = "tia_admin";
const SESSION_SECONDS = 8 * 60 * 60; // the PHP admin session lifetime

export type Session = {
  userId: number;
  activeRole: string | null;       // null until a role is chosen (multi-role accounts)
  forcePasswordChange: boolean;
  expires: number;                 // unix seconds
};

const store = new Map<string, Session>();
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const now = () => Math.floor(Date.now() / 1000);

function readCookie(header: string | undefined, name: string): string | null {
  const part = header?.split(/;\s*/).find((p) => p.startsWith(name + "="));
  const value = part?.slice(name.length + 1);
  return value && /^[a-f0-9]{64}$/.test(value) ? value : null;
}

const cookieHeader = (value: string, maxAge: number) =>
  `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;

export function createSession(session: Omit<Session, "expires">): string {
  const token = randomBytes(32).toString("hex");
  store.set(digest(token), { ...session, expires: now() + SESSION_SECONDS });
  return cookieHeader(token, SESSION_SECONDS);
}

export function getSession(cookieHeader: string | undefined): Session | null {
  const token = readCookie(cookieHeader, SESSION_COOKIE);
  if (!token) return null;
  const key = digest(token);
  const session = store.get(key);
  if (!session) return null;
  if (session.expires <= now()) {
    store.delete(key);
    return null;
  }
  return session;
}

export function updateSession(header: string | undefined, patch: Partial<Session>): void {
  const token = readCookie(header, SESSION_COOKIE);
  const session = token ? store.get(digest(token)) : undefined;
  if (session) Object.assign(session, patch);
}

export function endSession(header: string | undefined): string {
  const token = readCookie(header, SESSION_COOKIE);
  if (token) store.delete(digest(token));
  return cookieHeader("", 0);
}
