// PostgreSQL port of the Trainer Calendar email addresses (src/calendarEmails.ts). The parsing and the rules are the
// MySQL module's (parseCalendarEmails and UserError are imported); the save runs in one transaction with the trainer
// row locked FOR UPDATE, as in MySQL.

import { pq, pqTx } from "../pgdb.js";
import { UserError } from "../users.js";
import { parseCalendarEmails } from "../calendarEmails.js";

export async function calendarEmailsOfPg(userId: number): Promise<string[]> {
  const rows = await pq<{ email: string }>("SELECT email FROM mmd_trainer_calendar_email WHERE user_id = ? ORDER BY email", [userId]);
  return rows.map((r) => r.email);
}

export async function replaceCalendarEmailsPg(userId: number, value: string, original: string): Promise<string[]> {
  const requested = parseCalendarEmails(value);
  return pqTx(async (tx) => {
    const [primaryRow] = await tx.q<{ email: string }>(
      `SELECT LOWER(TRIM(u.email)) AS email FROM admin_user u
         JOIN mmd_user_role_map r ON r.user_id = u.user_id AND r.role_code = 'trainer'
        WHERE u.user_id = ? FOR UPDATE`,
      [userId],
    );
    if (!primaryRow) throw new UserError(422, "Select an existing MMS trainer.");
    const primary = primaryRow.email;

    const currentRows = await tx.q<{ email: string }>("SELECT email FROM mmd_trainer_calendar_email WHERE user_id = ? ORDER BY email", [userId]);
    if (currentRows.map((r) => r.email).join("\n") !== original) {
      throw new UserError(409, "Calendar email addresses have changed. Reload this page and try again.");
    }

    const emails = requested.filter((email) => email !== primary);
    if (emails.length) {
      const taken = await tx.q(
        `SELECT u.user_id FROM admin_user u
           JOIN mmd_user_role_map r ON r.user_id = u.user_id AND r.role_code = 'trainer'
          WHERE u.user_id <> ? AND LOWER(TRIM(u.email)) = ANY(?)
         UNION
         SELECT user_id FROM mmd_trainer_calendar_email WHERE user_id <> ? AND email = ANY(?)
         LIMIT 1`,
        [userId, emails, userId, emails],
      );
      if (taken.length) throw new UserError(422, "An email address already belongs to another MMS trainer.");
    }

    await tx.q("DELETE FROM mmd_trainer_calendar_email WHERE user_id = ?", [userId]);
    for (const email of emails) {
      await tx.q("INSERT INTO mmd_trainer_calendar_email (email, user_id) VALUES (?, ?)", [email, userId]);
    }
    return emails;
  });
}
