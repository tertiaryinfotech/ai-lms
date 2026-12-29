import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { q } from "./db.js";
import { escapeHtml as esc } from "./emailTemplate.js";
import { fill, field, failure, success, transaction, emailPattern } from "./adminClassData.js";
import { applyRoleAcl, magentoHash } from "./adminUserWrites.js";

const template = readFileSync(new URL("./snippets/admin/users-trainer-sync.html", import.meta.url), "utf8");
const prefix = "mmd/trainer_import/react_local_";
const roleMap = new Map([["Learner", "learner"], ["Trainer", "trainer"], ["Admin", "admin"],
  ["Developer", "developer"], ["Training Provider", "training_provider"]]);
const priority = ["training_provider", "admin", "developer", "trainer", "learner"];

export function loopbackBase(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol === "http:" && url.hostname === "127.0.0.1" && url.port &&
        !url.username && !url.password && !url.search && !url.hash) return url.href.replace(/\/+$/, "");
  } catch { /* Invalid addresses are rejected before any request. */ }
  return "";
}

async function settings() {
  const rows = await q<{ path: string; value: string }>(`SELECT path, value FROM core_config_data
    WHERE scope = 'default' AND scope_id = 0 AND path IN (?, ?, ?)`, ["url", "key", "auto"].map((key) => prefix + key));
  return Object.fromEntries(rows.map(({ path, value }) => [path.slice(prefix.length), value]));
}

export async function trainerSyncHtml() {
  const [config, [last]] = await Promise.all([settings(), q<{ stamp: string; accounts_created: number; roles_added: number; emails_backfilled: number; errors: number }>(
    `SELECT DATE_FORMAT(run_at,'%Y-%m-%d %H:%i:%s') stamp, accounts_created, roles_added, emails_backfilled, errors
       FROM mmd_trainer_import_log ORDER BY log_id DESC LIMIT 1`,
  )]);
  const enabled = config.auto === "1";
  return fill(template, {
    URL: esc(config.url ?? ""), KEY_STATE: config.key ? '<span style="color:var(--green)">(set)</span>' : "",
    KEY_PLACEHOLDER: config.key ? "•••••••• (leave blank to keep)" : "x-api-key value",
    CHECKED: enabled ? "checked" : "", AUTO_STATE: enabled ? "ON" : "OFF",
    LAST: last ? `<span id="ti-last" style="font-size:11px;color:var(--t5)">Last sync: ${esc(last.stamp)} — created ${last.accounts_created}, roles+ ${last.roles_added}, emails ${last.emails_backfilled}, errors ${last.errors}</span>` : "",
  });
}

async function persist(values: [string, string][]) {
  await q(`INSERT INTO core_config_data (scope, scope_id, path, value) VALUES ?
    ON DUPLICATE KEY UPDATE value = VALUES(value)`, [values.map(([key, value]) => ["default", 0, prefix + key, value])]);
}

export async function saveTrainerSync(body: Record<string, unknown>) {
  const url = loopbackBase(field(body, "lms_url"));
  if (!url) return failure("Enter a loopback LMS URL with a port, such as http://127.0.0.1:8096.");
  const key = field(body, "api_key");
  if (key.length > 512 || /[^\x21-\x7e]/.test(key)) return failure("Enter a valid local API key.");
  await persist(key ? [["url", url], ["key", key]] : [["url", url]]);
  return success("LMS connection settings saved.");
}

export async function setTrainerSync(value: string) {
  const enabled = value === "1";
  await persist([["auto", enabled ? "1" : "0"]]);
  return { ...success(enabled ? "Daily LMS trainer pull enabled." : "Daily LMS trainer pull disabled."), value: Number(enabled) };
}

export async function approveTrainer(userId: number) {
  return transaction(async (conn) => {
    const [[user]] = await conn.query<RowDataPacket[]>(`SELECT u.user_id FROM admin_user u
      JOIN mmd_user_role_map r ON r.user_id = u.user_id AND r.role_code = 'trainer' WHERE u.user_id = ? FOR UPDATE`, [userId]);
    if (!user) return failure("Trainer account not found.");
    await conn.execute("UPDATE admin_user SET is_active = 1, modified = UTC_TIMESTAMP() WHERE user_id = ? AND is_active = 0", [userId]);
    return success("Trainer approved.");
  });
}

export async function pullTrainers(actor: string) {
  const config = await settings();
  const base = loopbackBase(config.url ?? "");
  if (!base || !config.key) return failure("Set the local LMS URL and API key first.");
  let trainers: Record<string, unknown>[];
  try {
    const res = await fetch(base + "/api/external/trainers-export", {
      headers: { "x-api-key": config.key, Accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return failure(`LMS export failed (HTTP ${res.status}).`);
    const payload = await res.json() as { success?: boolean; data?: unknown[] };
    if (payload.success !== true || !Array.isArray(payload.data)) return failure("The LMS returned an invalid trainer export.");
    trainers = payload.data.map((item) => item && typeof item === "object" ? item as Record<string, unknown> : {});
  } catch { return failure("The local LMS fixture could not be reached."); }

  let created = 0, roles = 0, skipped = 0, errors = 0, emails = 0;
  for (const trainer of trainers) {
    const email = field(trainer, "email").toLowerCase();
    if (!emailPattern.test(email) || email.length > 128) { skipped++; continue; }
    try {
      const item = await transaction(async (conn) => {
        const [[existing]] = await conn.query<RowDataPacket[]>("SELECT user_id FROM admin_user WHERE email = ? LIMIT 1 FOR UPDATE", [email]);
        let userId = existing?.user_id as number | undefined;
        let added = 0;
        if (userId) {
          const [role] = await conn.execute<ResultSetHeader>(`INSERT IGNORE INTO mmd_user_role_map (user_id, role_code, is_primary, created_at)
            VALUES (?, 'trainer', 0, UTC_TIMESTAMP())`, [userId]);
          added = role.affectedRows;
        } else {
          const [first, ...rest] = (field(trainer, "full_name") || email).split(/\s+/);
          const [user] = await conn.execute<ResultSetHeader>(`INSERT INTO admin_user
            (username, firstname, lastname, email, password, is_active, tel, gender, linkedin_url, created, modified, lognum, reload_acl_flag)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP(), 0, 0)`,
          [email.slice(0, 40), first.slice(0, 32), (rest.join(" ") || "-").slice(0, 32), email, magentoHash(randomBytes(24).toString("hex")),
            Number((field(trainer, "account_status") || "active").toLowerCase() === "active"), field(trainer, "tel").slice(0, 20),
            field(trainer, "gender").slice(0, 10), field(trainer, "linkedin_url").slice(0, 255)]);
          userId = user.insertId;
          const mapped = (Array.isArray(trainer.roles) ? trainer.roles : []).map((value) => roleMap.get(String(value).trim()));
          const codes = priority.filter((role) => mapped.includes(role));
          if (!codes.length) codes.push("trainer");
          for (const [index, code] of codes.entries()) await conn.execute(`INSERT INTO mmd_user_role_map
            (user_id, role_code, is_primary, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())`, [userId, code, Number(index === 0)]);
          await applyRoleAcl(conn, userId, codes[0]);
          added = codes.length;
        }
        const nameMatch = "LOWER(TRIM(v.value)) = LOWER(TRIM(CONCAT_WS(' ', u.firstname, u.lastname)))";
        const [inserted] = await conn.execute<ResultSetHeader>(`INSERT INTO courses_trainers (relation_id, title, email, status, created_time, update_time)
          SELECT o.option_id, TRIM(v.value), u.email, 1, UTC_TIMESTAMP(), UTC_TIMESTAMP()
          FROM eav_attribute a JOIN eav_attribute_option o ON o.attribute_id = a.attribute_id
          JOIN eav_attribute_option_value v ON v.option_id = o.option_id AND v.store_id = 0
          JOIN admin_user u ON u.user_id = ? AND ${nameMatch}
          LEFT JOIN courses_trainers ct ON ct.relation_id = o.option_id
          WHERE a.entity_type_id = 4 AND a.attribute_code = 'trainers' AND ct.relation_id IS NULL`, [userId]);
        const [updated] = await conn.execute<ResultSetHeader>(`UPDATE courses_trainers ct JOIN admin_user u
          ON u.user_id = ? AND LOWER(TRIM(ct.title)) = LOWER(TRIM(CONCAT_WS(' ', u.firstname, u.lastname)))
          SET ct.email = u.email WHERE ct.relation_id > 0 AND (ct.email IS NULL OR ct.email = '')`, [userId]);
        return { created: !existing, added, emails: inserted.affectedRows + updated.affectedRows };
      });
      created += Number(item.created);
      roles += item.added;
      skipped += Number(!item.added);
      emails += item.emails;
    } catch { errors++; }
  }
  const summary = `fetched:${trainers.length} created:${created} roles+:${roles} emails:${emails} skipped:${skipped} errors:${errors}`;
  await q(`INSERT INTO mmd_trainer_import_log (triggered_by, fetched, accounts_created, roles_added, emails_backfilled, skipped, errors, status, message)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [actor.slice(0, 64), trainers.length, created, roles, emails, skipped, errors,
    errors ? (created || roles ? "partial" : "error") : "success", summary]);
  return { success: errors === 0, message: summary, fetched: trainers.length };
}

