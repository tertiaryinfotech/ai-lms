// PostgreSQL storage for staff sign-in state (see adminState.ts). Tables: admin_session, admin_attempt,
// admin_signin_code (sql/pg/admin-state.sql). Every write is one statement, so concurrent requests on different
// serverless instances cannot lose a count.

import { pq } from "../pgdb.js";
import type { AdminState, Challenge, Session } from "../adminState.js";

/** Adds one attempt inside the window (or starts a new window) and returns the count after it. */
async function bump(key: string, seconds: number): Promise<number> {
  const now = Date.now();
  const windowMs = seconds * 1000;
  const rows = await pq<{ attempts: number }>(
    `INSERT INTO admin_attempt (attempt_key, attempts, first_at_ms) VALUES (?, 1, ?)
     ON CONFLICT (attempt_key) DO UPDATE SET
       attempts = CASE WHEN ? - admin_attempt.first_at_ms > ? THEN 1 ELSE admin_attempt.attempts + 1 END,
       first_at_ms = CASE WHEN ? - admin_attempt.first_at_ms > ? THEN ? ELSE admin_attempt.first_at_ms END
     RETURNING attempts`,
    [key, now, now, windowMs, now, windowMs, now],
  );
  return Number(rows[0].attempts);
}

export const adminStatePg: AdminState = {
  async sessionGet(digest) {
    const rows = await pq(
      "SELECT user_id, active_role, force_password_change, expires_at FROM admin_session WHERE token_digest = ?",
      [digest],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      userId: Number(row.user_id),
      activeRole: row.active_role ?? null,
      forcePasswordChange: Boolean(row.force_password_change),
      expires: Number(row.expires_at),
    };
  },
  async sessionPut(digest, session: Session) {
    await pq(
      `INSERT INTO admin_session (token_digest, user_id, active_role, force_password_change, expires_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (token_digest) DO UPDATE SET user_id = EXCLUDED.user_id, active_role = EXCLUDED.active_role,
         force_password_change = EXCLUDED.force_password_change, expires_at = EXCLUDED.expires_at`,
      [digest, session.userId, session.activeRole, session.forcePasswordChange, session.expires],
    );
  },
  async sessionPatch(digest, patch) {
    if (patch.activeRole !== undefined) {
      await pq("UPDATE admin_session SET active_role = ? WHERE token_digest = ?", [patch.activeRole, digest]);
    }
    if (patch.forcePasswordChange !== undefined) {
      await pq("UPDATE admin_session SET force_password_change = ? WHERE token_digest = ?", [patch.forcePasswordChange, digest]);
    }
  },
  async sessionDelete(digest) {
    await pq("DELETE FROM admin_session WHERE token_digest = ?", [digest]);
  },
  async attempt(key, max, seconds) {
    return (await bump(key, seconds)) <= max;
  },
  async locked(key, max, seconds) {
    const rows = await pq("SELECT attempts, first_at_ms FROM admin_attempt WHERE attempt_key = ?", [key]);
    const row = rows[0];
    if (!row || Date.now() - Number(row.first_at_ms) > seconds * 1000) return false;
    return Number(row.attempts) >= max;
  },
  async fail(key, seconds) {
    await bump(key, seconds);
  },
  async clear(key) {
    await pq("DELETE FROM admin_attempt WHERE attempt_key = ?", [key]);
  },
  async challengePut(email, challenge: Challenge) {
    await pq(
      `INSERT INTO admin_signin_code (email, user_id, code_digest, tries, expires_at_ms) VALUES (?, ?, ?, 0, ?)
       ON CONFLICT (email) DO UPDATE SET user_id = EXCLUDED.user_id, code_digest = EXCLUDED.code_digest,
         tries = 0, expires_at_ms = EXCLUDED.expires_at_ms`,
      [email, challenge.userId, challenge.digest, challenge.expires],
    );
  },
  async challengeGet(email) {
    const rows = await pq(
      "SELECT user_id, code_digest, tries, expires_at_ms FROM admin_signin_code WHERE email = ?",
      [email],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      userId: Number(row.user_id),
      digest: row.code_digest,
      tries: Number(row.tries),
      expires: Number(row.expires_at_ms),
    };
  },
  async challengeTry(email) {
    const rows = await pq<{ tries: number }>(
      "UPDATE admin_signin_code SET tries = tries + 1 WHERE email = ? RETURNING tries",
      [email],
    );
    return rows[0] ? Number(rows[0].tries) : 0;
  },
  async challengeDelete(email) {
    await pq("DELETE FROM admin_signin_code WHERE email = ?", [email]);
  },
};
