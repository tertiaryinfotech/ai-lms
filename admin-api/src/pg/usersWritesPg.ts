// PostgreSQL port of the Users writes (src/users.ts: createStaff, updateStaff, toggleStaff, deleteStaff). The rules
// and the validation are the MySQL module's (exported from there); only the SQL and the transaction helper differ.
// Each write runs in one transaction. The Magento ACL row ('U' in admin_role) is kept in step, as in MySQL.

import { pq, pqTx, type PgTx } from "../pgdb.js";
import { hashPassword } from "../passwords.js";
import { isRoleCode, sortRoles, type RoleCode } from "../roles.js";
import {
  ACL_GROUP, UserError, isEmail, parseRoles, refuseSuperRoles, text,
  type StaffInput,
} from "../users.js";

async function assertEmailFree(email: string, exceptId: number | null) {
  const [row] = await pq<{ user_id: number }>(
    "SELECT user_id FROM admin_user WHERE LOWER(email) = ? AND user_id <> ? LIMIT 1",
    [email.toLowerCase(), exceptId ?? 0],
  );
  if (row) throw new UserError(409, exceptId ? "Another user already uses that email." : "A user with that email already exists.");
}

async function rolesOf(tx: PgTx, userId: number): Promise<RoleCode[]> {
  const rows = await tx.q<{ role_code: string }>("SELECT role_code FROM mmd_user_role_map WHERE user_id = ?", [userId]);
  return sortRoles(rows.map((r) => r.role_code).filter(isRoleCode));
}

async function emailOf(tx: PgTx, userId: number): Promise<string> {
  const [row] = await tx.q<{ email: string }>("SELECT email FROM admin_user WHERE user_id = ?", [userId]);
  return row?.email ?? "";
}

/** Keep the Magento ACL 'U' row in step (RoleManager applyRoleAcl). Skipped when the group rows are absent. */
async function syncAclRow(tx: PgTx, userId: number, email: string, primary: RoleCode) {
  const groupName = ACL_GROUP[primary];
  const [group] = (await tx.q<{ role_id: number }>(
    "SELECT role_id FROM admin_role WHERE role_name = ? AND role_type = 'G' LIMIT 1", [groupName],
  ));
  const groupRow = group
    ?? (await tx.q<{ role_id: number }>("SELECT role_id FROM admin_role WHERE role_name = 'Administrators' AND role_type = 'G' LIMIT 1"))[0];
  if (!groupRow) return;
  const [existing] = await tx.q<{ role_id: number }>(
    "SELECT role_id FROM admin_role WHERE user_id = ? AND role_type = 'U' LIMIT 1", [userId],
  );
  if (existing) {
    await tx.q("UPDATE admin_role SET parent_id = ? WHERE user_id = ? AND role_type = 'U'", [groupRow.role_id, userId]);
  } else {
    await tx.q(
      "INSERT INTO admin_role (parent_id, tree_level, sort_order, role_type, user_id, role_name) VALUES (?, 2, 0, 'U', ?, ?)",
      [groupRow.role_id, userId, email],
    );
  }
}

export async function writeRoles(tx: PgTx, userId: number, roles: RoleCode[]) {
  await tx.q("DELETE FROM mmd_user_role_map WHERE user_id = ?", [userId]);
  for (const [i, code] of roles.entries()) {
    await tx.q(
      "INSERT INTO mmd_user_role_map (user_id, role_code, is_primary, created_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)",
      [userId, code, i === 0 ? 1 : 0],
    );
  }
  await syncAclRow(tx, userId, await emailOf(tx, userId), roles[0]);
}

/** Create a staff user with roles. Returns the new id. */
export async function createStaff(actorRole: string | null, input: StaffInput): Promise<number> {
  const firstname = text(input.firstname);
  const lastname = text(input.lastname);
  const email = text(input.email).toLowerCase();
  const password = typeof input.password === "string" ? input.password : "";
  const roles = parseRoles(input.roles);
  if (!firstname || !lastname || !email || !password) throw new UserError(400, "Email, name and password are required.");
  if (!isEmail(email)) throw new UserError(400, "Invalid email address.");
  if (password.length < 7) throw new UserError(400, "Password must be at least 7 characters.");
  refuseSuperRoles(actorRole, roles);
  await assertEmailFree(email, null);

  const hash = await hashPassword(password);
  const active = input.is_active === 0 || input.is_active === "0" ? 0 : 1;
  return pqTx(async (tx) => {
    const [row] = await tx.q<{ user_id: number }>(
      `INSERT INTO admin_user (firstname, lastname, email, username, password, created, lognum, reload_acl_flag, is_active, mmd_force_password_change)
       VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP, 0, 0, ?, 0)
       RETURNING user_id`,
      [firstname, lastname, email, email, hash, active],
    );
    const id = Number(row.user_id);
    await writeRoles(tx, id, roles);
    return id;
  });
}

/** Update a staff user. Only the fields sent are changed; the password only when one is given. */
export async function updateStaff(actorRole: string | null, actorId: number, id: number, input: StaffInput): Promise<void> {
  const [existing] = await pq<{ user_id: number }>("SELECT user_id FROM admin_user WHERE user_id = ? LIMIT 1", [id]);
  if (!existing) throw new UserError(404, "User not found.");
  const [currentRows] = await pq<{ roles: string }>("SELECT string_agg(role_code, ',') AS roles FROM mmd_user_role_map WHERE user_id = ?", [id]);
  const currentRoles = sortRoles(String(currentRows?.roles ?? "").split(",").filter(isRoleCode));
  const roles = input.roles === undefined ? currentRoles : parseRoles(input.roles);
  refuseSuperRoles(actorRole, [...currentRoles, ...roles]);

  const sets: Record<string, unknown> = {};
  if (input.firstname !== undefined) sets.firstname = text(input.firstname);
  if (input.lastname !== undefined) sets.lastname = text(input.lastname);
  if (input.email !== undefined) {
    const email = text(input.email).toLowerCase();
    if (!isEmail(email)) throw new UserError(400, "Invalid email address.");
    await assertEmailFree(email, id);
    sets.email = email;
    sets.username = email;
  }
  if (input.is_active !== undefined) sets.is_active = input.is_active === 0 || input.is_active === "0" ? 0 : 1;
  if (typeof input.password === "string" && input.password !== "") {
    if (input.password.length < 7) throw new UserError(400, "Password must be at least 7 characters.");
    sets.password = await hashPassword(input.password);
  }
  if (id === actorId && sets.is_active === 0) throw new UserError(400, "You cannot disable your own account.");

  // Column names come from the fixed list above, never from the request.
  const columns = Object.keys(sets);
  await pqTx(async (tx) => {
    if (columns.length > 0) {
      const assignments = columns.map((c) => `${c} = ?`).join(", ");
      await tx.q(
        `UPDATE admin_user SET ${assignments}, modified = CURRENT_TIMESTAMP WHERE user_id = ?`,
        [...columns.map((c) => sets[c]), id],
      );
    }
    if (input.roles !== undefined) await writeRoles(tx, id, roles);
  });
}

/** Enable or disable a staff user (PHP toggleAction). Returns the new state. */
export async function toggleStaff(actorRole: string | null, actorId: number, id: number): Promise<boolean> {
  if (!id || id === actorId) throw new UserError(400, "You cannot change your own account.");
  const [roleRows] = await pq<{ roles: string }>("SELECT string_agg(role_code, ',') AS roles FROM mmd_user_role_map WHERE user_id = ?", [id]);
  refuseSuperRoles(actorRole, sortRoles(String(roleRows?.roles ?? "").split(",").filter(isRoleCode)));
  return pqTx(async (tx) => {
    const [row] = await tx.q<{ is_active: number }>("SELECT is_active FROM admin_user WHERE user_id = ? LIMIT 1", [id]);
    if (!row) throw new UserError(404, "User not found.");
    const next = Number(row.is_active) === 1 ? 0 : 1;
    await tx.q("UPDATE admin_user SET is_active = ?, modified = CURRENT_TIMESTAMP WHERE user_id = ?", [next, id]);
    return next === 1;
  });
}

/** Delete a staff user with its roles and ACL row (PHP deleteAction). */
export async function deleteStaff(actorRole: string | null, actorId: number, id: number): Promise<void> {
  if (!id || id === actorId) throw new UserError(400, "You cannot delete your own account.");
  const [roleRows] = await pq<{ roles: string }>("SELECT string_agg(role_code, ',') AS roles FROM mmd_user_role_map WHERE user_id = ?", [id]);
  refuseSuperRoles(actorRole, sortRoles(String(roleRows?.roles ?? "").split(",").filter(isRoleCode)));
  await pqTx(async (tx) => {
    // MySQL removes these by ON DELETE CASCADE; the PostgreSQL schema has no foreign keys, so they are removed here.
    await tx.q("DELETE FROM mmd_trainer_calendar_email WHERE user_id = ?", [id]);
    await tx.q("DELETE FROM mmd_user_role_map WHERE user_id = ?", [id]);
    await tx.q("DELETE FROM admin_role WHERE user_id = ? AND role_type = 'U'", [id]);
    await tx.q("DELETE FROM admin_user WHERE user_id = ?", [id]);
  });
}
