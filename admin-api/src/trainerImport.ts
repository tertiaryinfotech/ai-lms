// Trainer import from AI-LMS-TMS (PHP MMD_RoleManager_Model_TrainerImportService).
// Rules kept from PHP:
//  - the LMS export is GET {url}/api/external/trainers-export with header x-api-key; answer { success, data: [] }
//  - an email with no account is created: random password (nobody knows it), name split at the first space
//    (one word -> surname '-'), active unless account_status is not 'active', profile fields tel / nric / gender / linkedin
//  - an email that already has an account only gets the trainer role added; its other roles, primary and ACL are untouched
//  - new accounts get every mapped LMS role; the primary is the highest-priority one; the ACL row follows it
//  - LMS role names map to MMS codes: Learner, Trainer, Admin, Developer, Training Provider (Finance/Payroll have none)
// Not ported yet: the PHP backfill of course trainer emails after the import (courses_trainers EAV options).
// Locally TRAINER_IMPORT_LMS_URL and TRAINER_IMPORT_API_KEY are unset, so the import refuses to run.

import { pool } from "./db.js";
import { randomPassword, hashPassword } from "./passwords.js";
import { writeRoles } from "./users.js";
import type { RoleCode } from "./roles.js";

const LMS_ROLE_MAP: Record<string, RoleCode> = {
  Learner: "learner",
  Trainer: "trainer",
  Admin: "admin",
  Developer: "developer",
  "Training Provider": "training_provider",
};
const PRIORITY: Partial<Record<RoleCode, number>> = { learner: 1, trainer: 2, developer: 3, admin: 5, training_provider: 6 };

export type LmsTrainer = {
  email?: string;
  full_name?: string;
  roles?: string[];
  account_status?: string;
  tel?: string;
  nric?: string;
  gender?: string;
  linkedin_url?: string;
};

export type ImportSummary = {
  fetched: number;
  created: number;
  rolesAdded: number;
  skipped: number;
  errors: number;
  errorMessages: string[];
};

export function splitName(name: string): [string, string] {
  const clean = name.trim().replace(/\s+/g, " ");
  const at = clean.indexOf(" ");
  return at < 0 ? [clean, "-"] : [clean.slice(0, at), clean.slice(at + 1)];
}

export function mapRoles(lmsRoles: string[]): RoleCode[] {
  const out = new Set<RoleCode>();
  for (const r of lmsRoles) {
    const code = LMS_ROLE_MAP[String(r).trim()];
    if (code) out.add(code);
  }
  return [...out].sort((a, b) => (PRIORITY[b] ?? 0) - (PRIORITY[a] ?? 0));
}

/** Upsert the LMS trainers. Each one is handled on its own; a failure is counted, not thrown. */
export async function importTrainers(trainers: LmsTrainer[]): Promise<ImportSummary> {
  const summary: ImportSummary = { fetched: trainers.length, created: 0, rolesAdded: 0, skipped: 0, errors: 0, errorMessages: [] };

  for (const t of trainers) {
    const email = String(t.email ?? "").trim().toLowerCase();
    if (!email || !email.includes("@")) { summary.skipped++; continue; }
    const roles = mapRoles(Array.isArray(t.roles) ? t.roles : []);
    const ordered: RoleCode[] = roles.length ? roles : ["trainer"];

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [existing] = await conn.query<any[]>(
        "SELECT user_id FROM admin_user WHERE LOWER(email) = ? LIMIT 1", [email]);
      if (existing.length) {
        const userId = Number(existing[0].user_id);
        const [has] = await conn.query<any[]>(
          "SELECT 1 FROM mmd_user_role_map WHERE user_id = ? AND role_code = 'trainer' LIMIT 1", [userId]);
        if (has.length) {
          summary.skipped++;
        } else {
          await conn.query(
            "INSERT INTO mmd_user_role_map (user_id, role_code, is_primary, created_at) VALUES (?, 'trainer', 0, NOW())", [userId]);
          summary.rolesAdded++;
        }
      } else {
        const [first, last] = splitName(String(t.full_name ?? email));
        const active = String(t.account_status ?? "active").toLowerCase() === "active" ? 1 : 0;
        const hash = await hashPassword(randomPassword());
        const [res] = await conn.query<any>(
          `INSERT INTO admin_user (firstname, lastname, email, username, password, created, lognum, reload_acl_flag, is_active, mmd_force_password_change)
           VALUES (?, ?, ?, ?, ?, NOW(), 0, 0, ?, 0)`,
          [first.slice(0, 32), last.slice(0, 32), email.slice(0, 128), email.slice(0, 40), hash, active]);
        const userId = Number(res.insertId);
        summary.created++;
        const profile: [string, string | undefined, number][] = [
          ["tel", t.tel, 20], ["nric_fin", t.nric, 20], ["gender", t.gender, 10], ["linkedin_url", t.linkedin_url, 255],
        ];
        for (const [column, value, max] of profile) {
          if (value) await conn.query(`UPDATE admin_user SET \`${column}\` = ? WHERE user_id = ?`, [String(value).slice(0, max), userId]);
        }
        await writeRoles(conn, userId, ordered);
        summary.rolesAdded += ordered.length;
      }
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      summary.errors++;
      summary.errorMessages.push(`${email}: ${err instanceof Error ? err.message : "error"}`);
    } finally {
      conn.release();
    }
  }
  return summary;
}

/** The LMS trainers-export call. Refuses to run unless both settings are present. */
export async function fetchLmsTrainers(): Promise<LmsTrainer[]> {
  const base = (process.env.TRAINER_IMPORT_LMS_URL ?? "").trim().replace(/\/+$/, "");
  const key = (process.env.TRAINER_IMPORT_API_KEY ?? "").trim();
  if (!base || !key) throw new Error("LMS API URL / key not configured.");
  const res = await fetch(`${base}/api/external/trainers-export`, {
    headers: { "x-api-key": key, Accept: "application/json" },
    signal: AbortSignal.timeout(60_000),
  });
  const body: any = await res.json().catch(() => null);
  if (!res.ok || !body?.success) throw new Error(`LMS export failed: ${body?.error ?? `HTTP ${res.status}`}`);
  return Array.isArray(body.data) ? body.data : [];
}

export async function runTrainerImport(): Promise<ImportSummary> {
  return importTrainers(await fetchLmsTrainers());
}

