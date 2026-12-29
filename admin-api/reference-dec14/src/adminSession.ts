// Staff (admin) sign-in sessions for /adminlogin: a cookie per browser, the session row keyed by its SHA-256
// digest, and short-lived one-time codes. Port of the staff login's OTP / password sessions (MMD_OtpLogin +
// MMD_EmailLogin). Kept in var/react-rewrite/admin.sqlite, next to the learner store.

import { createHash, randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { localData } from "./storefrontState.js";

export const ADMIN_SESSION = "react_admin";
export const ADMIN_CHALLENGE = "react_admin_challenge";
const sessionAge = 8 * 60 * 60;   // 8 hours, like the admin session lifetime
const challengeAge = 10 * 60;     // OTP valid for 10 minutes

mkdirSync(localData, { recursive: true });
const db = new DatabaseSync(join(localData, "admin.sqlite"));
db.exec(`
  CREATE TABLE IF NOT EXISTS admin_session (digest TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS admin_challenge (digest TEXT PRIMARY KEY, user_id INTEGER NOT NULL, proof TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0, expires INTEGER NOT NULL);
`);

const now = () => Math.floor(Date.now() / 1000);
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const token = () => randomBytes(32).toString("hex");

function readCookie(header: string | undefined, name: string) {
  const value = header?.split(/;\s*/).find((part) => part.startsWith(name + "="))?.split("=")[1];
  return value && /^[a-f0-9]{64}$/.test(value) ? value : null;
}
const cookie = (name: string, value: string, age: number) => `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}`;

export function readAdminSession(header: string | undefined) {
  const key = readCookie(header, ADMIN_SESSION);
  if (!key) return null;
  const row = db.prepare("SELECT user_id FROM admin_session WHERE digest = ? AND expires > ?").get(digest(key), now());
  return row ? Number(row.user_id) : null;
}

export function startAdminSession(userId: number) {
  const key = token();
  db.prepare("INSERT INTO admin_session (digest, user_id, expires) VALUES (?, ?, ?)").run(digest(key), userId, now() + sessionAge);
  return cookie(ADMIN_SESSION, key, sessionAge);
}

export function endAdminSession(header: string | undefined) {
  const key = readCookie(header, ADMIN_SESSION);
  if (key) db.prepare("DELETE FROM admin_session WHERE digest = ?").run(digest(key));
  return cookie(ADMIN_SESSION, "", 0);
}

/** Issue a one-time code for a staff user; the cookie links the code to this browser. */
export function startAdminChallenge(userId: number, code: string) {
  const key = token();
  db.prepare("DELETE FROM admin_challenge WHERE expires <= ?").run(now());
  db.prepare("INSERT INTO admin_challenge (digest, user_id, proof, attempts, expires) VALUES (?, ?, ?, 0, ?)")
    .run(digest(key), userId, digest(key + code), now() + challengeAge);
  return cookie(ADMIN_CHALLENGE, key, challengeAge);
}

export function discardAdminChallenge(header: string | undefined) {
  const key = readCookie(header, ADMIN_CHALLENGE);
  if (key) db.prepare("DELETE FROM admin_challenge WHERE digest = ?").run(digest(key));
}

/** Check a code. Five wrong guesses use up the code. */
export function consumeAdminChallenge(header: string | undefined, code: string): number | null {
  const key = readCookie(header, ADMIN_CHALLENGE);
  if (!key) return null;
  const identity = digest(key);
  const row = db.prepare("UPDATE admin_challenge SET attempts = attempts + 1 WHERE digest = ? AND expires > ? AND attempts < 5 RETURNING user_id")
    .get(identity, now());
  if (!row) return null;
  const used = db.prepare("DELETE FROM admin_challenge WHERE digest = ? AND proof = ?").run(identity, digest(key + code));
  return used.changes === 1 ? Number(row.user_id) : null;
}
