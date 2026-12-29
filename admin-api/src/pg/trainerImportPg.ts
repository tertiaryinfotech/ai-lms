// PostgreSQL port of the trainer import (src/trainerImport.ts). The LMS call, the name split, the role mapping and the
// counting are the MySQL module's; each trainer is written in its own transaction (pqTx), and the role rows go through the
// PostgreSQL role writer (usersWritesPg.writeRoles), so the ACL row follows the primary role as on MySQL.

import { pqTx } from "../pgdb.js";
import { randomPassword, hashPassword } from "../passwords.js";
import { writeRoles } from "./usersWritesPg.js";
import { mapRoles, splitName, type ImportSummary, type LmsTrainer } from "../trainerImport.js";
import type { RoleCode } from "../roles.js";

export async function importTrainersPg(trainers: LmsTrainer[]): Promise<ImportSummary> {
  const summary: ImportSummary = { fetched: trainers.length, created: 0, rolesAdded: 0, skipped: 0, errors: 0, errorMessages: [] };

  for (const t of trainers) {
    const email = String(t.email ?? "").trim().toLowerCase();
    if (!email || !email.includes("@")) { summary.skipped++; continue; }
    const roles = mapRoles(Array.isArray(t.roles) ? t.roles : []);
    const ordered: RoleCode[] = roles.length ? roles : ["trainer"];

    try {
      await pqTx(async (tx) => {
        const existing = await tx.q<{ user_id: number }>("SELECT user_id FROM admin_user WHERE LOWER(email) = ? LIMIT 1", [email]);
        if (existing.length) {
          const userId = Number(existing[0].user_id);
          const has = await tx.q("SELECT 1 FROM mmd_user_role_map WHERE user_id = ? AND role_code = 'trainer' LIMIT 1", [userId]);
          if (has.length) {
            summary.skipped++;
          } else {
            await tx.q("INSERT INTO mmd_user_role_map (user_id, role_code, is_primary, created_at) VALUES (?, 'trainer', 0, CURRENT_TIMESTAMP)", [userId]);
            summary.rolesAdded++;
          }
        } else {
          const [first, last] = splitName(String(t.full_name ?? email));
          const active = String(t.account_status ?? "active").toLowerCase() === "active" ? 1 : 0;
          const hash = await hashPassword(randomPassword());
          const [res] = await tx.q<{ user_id: number }>(
            `INSERT INTO admin_user (firstname, lastname, email, username, password, created, lognum, reload_acl_flag, is_active, mmd_force_password_change)
             VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP, 0, 0, ?, 0) RETURNING user_id`,
            [first.slice(0, 32), last.slice(0, 32), email.slice(0, 128), email.slice(0, 40), hash, active]);
          const userId = Number(res.user_id);
          summary.created++;
          const profile: [string, string | undefined, number][] = [
            ["tel", t.tel, 20], ["nric_fin", t.nric, 20], ["gender", t.gender, 10], ["linkedin_url", t.linkedin_url, 255],
          ];
          for (const [column, value, max] of profile) {
            if (value) await tx.q(`UPDATE admin_user SET ${column} = ? WHERE user_id = ?`, [String(value).slice(0, max), userId]);
          }
          await writeRoles(tx, userId, ordered);
          summary.rolesAdded += ordered.length;
        }
      });
    } catch (err) {
      summary.errors++;
      summary.errorMessages.push(`${email}: ${err instanceof Error ? err.message : "error"}`);
    }
  }
  return summary;
}
