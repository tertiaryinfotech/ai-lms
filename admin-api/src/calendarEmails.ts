// Trainer Calendar email addresses: the alternate addresses an MMS trainer's Google Calendar may use
// (PHP MMD_RoleManager_Model_TrainerCalendarEmails::replace, RolemanagementController::saveCalendarEmailsAction).
// Rules kept from PHP:
//  - the list is typed one per line or separated by commas; each is trimmed, lowercased and must be a valid
//    email of at most 128 characters; duplicates are dropped and the list is sorted
//  - only an existing trainer-role account can own addresses; the primary login email is never stored as an alias
//  - the list the user saw (`original`) must still be the stored list, or the save is refused (someone else changed it)
//  - an address may not belong to another trainer, either as their login email or as one of their aliases
//  - the save replaces the whole list in one transaction; the trainer row is locked FOR UPDATE while it runs

import { pool, q } from "./db.js";
import { UserError } from "./users.js";

const MAX_LENGTH = 128;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalise(raw: string): string {
  const email = raw.trim().toLowerCase();
  if (email.length > MAX_LENGTH || !EMAIL.test(email)) {
    throw new UserError(422, "Enter valid email addresses of up to 128 characters.");
  }
  return email;
}

/** The alternate Calendar addresses of one trainer, sorted. */
export async function calendarEmailsOf(userId: number): Promise<string[]> {
  const rows = await q<{ email: string }>(
    "SELECT email FROM mmd_trainer_calendar_email WHERE user_id = ? ORDER BY email",
    [userId],
  );
  return rows.map((r) => r.email);
}

/** Parse the textarea value: one address per line or comma-separated, unique and sorted. */
export function parseCalendarEmails(value: string): string[] {
  const emails = value
    .split(/[\r\n,]+/)
    .filter((part) => part.trim() !== "")
    .map(normalise);
  return [...new Set(emails)].sort();
}

/** Replace a trainer's Calendar addresses. `original` is the list the user last saw, one per line. */
export async function replaceCalendarEmails(userId: number, value: string, original: string): Promise<string[]> {
  const requested = parseCalendarEmails(value);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [primaryRows] = await conn.query<any[]>(
      `SELECT LOWER(TRIM(u.email)) AS email FROM admin_user u
         JOIN mmd_user_role_map r ON r.user_id = u.user_id AND r.role_code = 'trainer'
        WHERE u.user_id = ? FOR UPDATE`,
      [userId],
    );
    if (!primaryRows.length) throw new UserError(422, "Select an existing MMS trainer.");
    const primary: string = primaryRows[0].email;

    const [currentRows] = await conn.query<any[]>(
      "SELECT email FROM mmd_trainer_calendar_email WHERE user_id = ? ORDER BY email",
      [userId],
    );
    const current = currentRows.map((r) => r.email as string);
    if (current.join("\n") !== original) {
      throw new UserError(409, "Calendar email addresses have changed. Reload this page and try again.");
    }

    const emails = requested.filter((email) => email !== primary);
    if (emails.length) {
      const [taken] = await conn.query<any[]>(
        `SELECT u.user_id FROM admin_user u
           JOIN mmd_user_role_map r ON r.user_id = u.user_id AND r.role_code = 'trainer'
          WHERE u.user_id <> ? AND LOWER(TRIM(u.email)) IN (?)
         UNION
         SELECT user_id FROM mmd_trainer_calendar_email WHERE user_id <> ? AND email IN (?)
         LIMIT 1`,
        [userId, emails, userId, emails],
      );
      if (taken.length) throw new UserError(422, "An email address already belongs to another MMS trainer.");
    }

    await conn.query("DELETE FROM mmd_trainer_calendar_email WHERE user_id = ?", [userId]);
    for (const email of emails) {
      await conn.query("INSERT INTO mmd_trainer_calendar_email (email, user_id) VALUES (?, ?)", [email, userId]);
    }
    await conn.commit();
    return emails;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
