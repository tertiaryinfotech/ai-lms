// Writes for the Users pages: save (create or update), enable / disable and delete. Port of
// RolemanagementController::saveAction / toggleAction / deleteAction. Staff passwords use Magento's
// md5 "hash:salt" format so the PHP staff login still accepts them.

import { createHash, randomBytes } from "node:crypto";
import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool, q } from "./db.js";
import { escapeHtml } from "./emailTemplate.js";

export const allRoles = ["learner", "trainer", "developer", "marketing", "admin", "training_provider", "franchise_admin"];
// RolemanagementController / MMD_RoleManager_Helper_Data::$_roleAclGroup: the Magento ACL group per role.
const aclGroup: Record<string, string> = {
  learner: "Learner", trainer: "Trainer", developer: "Developer", marketing: "Marketing", admin: "Admin",
  training_provider: "Super Admin", franchise_admin: "Franchise Admin",
};

export type Result = { success: boolean; message: string; redirect?: string };
const fail = (message: string, redirect?: string): Result => ({ success: false, message, redirect });
const text = (value: unknown, max = 255) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const validEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 128;

/** Magento 1 admin hash: md5(salt . password) . ':' . salt, the format Mage_Core_Helper_Data::getHash writes. */
export function magentoHash(password: string) {
  const salt = randomBytes(2).toString("hex").slice(0, 2).replace(/[^a-z0-9]/gi, "x");
  return `${createHash("md5").update(salt + password).digest("hex")}:${salt}`;
}

/** applyRoleAcl: point the user's 'U' row in admin_role at the ACL group of the primary role. */
export async function applyRoleAcl(conn: PoolConnection, userId: number, role: string) {
  const group = aclGroup[role] ?? "Administrators";
  let [[g]] = await conn.query<RowDataPacket[]>("SELECT role_id FROM admin_role WHERE role_name = ? AND role_type = 'G'", [group]);
  if (!g && group !== "Administrators") [[g]] = await conn.query<RowDataPacket[]>("SELECT role_id FROM admin_role WHERE role_name = ? AND role_type = 'G'", ["Administrators"]);
  if (!g) return;
  const [[existing]] = await conn.query<RowDataPacket[]>("SELECT role_id FROM admin_role WHERE user_id = ? AND role_type = 'U'", [userId]);
  if (existing) {
    await conn.execute("UPDATE admin_role SET parent_id = ? WHERE user_id = ? AND role_type = 'U'", [g.role_id, userId]);
  } else {
    const [[u]] = await conn.query<RowDataPacket[]>("SELECT email FROM admin_user WHERE user_id = ?", [userId]);
    await conn.execute(
      "INSERT INTO admin_role (parent_id, tree_level, sort_order, role_type, user_id, role_name) VALUES (?, 2, 0, 'U', ?, ?)",
      [g.role_id, userId, String(u?.email ?? "").slice(0, 40)],
    );
  }
}

async function saveRoles(conn: PoolConnection, userId: number, roles: string[]) {
  await conn.execute("DELETE FROM mmd_user_role_map WHERE user_id = ?", [userId]);
  for (const [i, role] of roles.entries()) {
    await conn.execute("INSERT INTO mmd_user_role_map (user_id, role_code, is_primary, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())", [userId, role, i === 0 ? 1 : 0]);
  }
  if (roles.length) await applyRoleAcl(conn, userId, roles[0]);
}

/** saveAction: create a staff user, or update one (password only when one is typed). */
export async function saveUser(actor: { id: number }, body: Record<string, unknown>): Promise<Result> {
  const userId = Number(body.user_id) || 0;
  const roles = (Array.isArray(body.roles) ? body.roles : [body.roles]).filter((r): r is string => typeof r === "string" && allRoles.includes(r));
  const active = Number(body.is_active ?? 1) ? 1 : 0;
  const firstname = text(body.firstname, 32), lastname = text(body.lastname, 32);
  const email = text(body.email, 128).toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";
  const back = "/adminlogin/rolemanagement/index/?role=admin";
  if (!actor.id) return fail("Your admin session has expired - please log in again.");
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    if (!userId) {
      if (!email || !firstname || !lastname || !password) return fail("Email, name and password are required");
      if (password.length < 7) return fail("Password must be at least 7 characters");
      if (!validEmail(email)) return fail("Invalid email address");
      const [[dup]] = await conn.query<RowDataPacket[]>("SELECT user_id FROM admin_user WHERE email = ? LIMIT 1", [email]);
      if (dup) return fail("A user with that email already exists");
      const [res] = await conn.execute<ResultSetHeader>(
        `INSERT INTO admin_user (username, firstname, lastname, email, password, is_active, created, modified, lognum, reload_acl_flag)
         VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP(), 0, 0)`,
        [email.slice(0, 40), firstname, lastname, email, magentoHash(password), active],
      );
      await saveRoles(conn, res.insertId, roles);
    } else {
      const [[target]] = await conn.query<RowDataPacket[]>("SELECT user_id FROM admin_user WHERE user_id = ?", [userId]);
      if (!target) return fail("That user no longer exists", back);
      const values: Record<string, unknown> = { is_active: active };
      if (firstname) values.firstname = firstname;
      if (lastname) values.lastname = lastname;
      if (email) {
        if (!validEmail(email)) return fail("Invalid email address");
        const [[dup]] = await conn.query<RowDataPacket[]>("SELECT user_id FROM admin_user WHERE email = ? AND user_id <> ? LIMIT 1", [email, userId]);
        if (dup) return fail("Another user already uses that email");
        values.email = email;
      }
      if (password !== "") {
        if (password.length < 7) return fail("Password must be at least 7 characters");
        values.password = magentoHash(password);
      }
      const keys = Object.keys(values);
      // Column names are the fixed keys above, never request input.
      await conn.execute(`UPDATE admin_user SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE user_id = ?`, [...keys.map((k) => values[k]), userId] as any[]);
      await saveRoles(conn, userId, roles);
    }
    await conn.commit();
    return { success: true, message: "User updated successfully", redirect: back };
  } catch (error) {
    await conn.rollback();
    console.error("User save failed:", (error as Error).message);
    return fail("Save failed. Please try again.", back);
  } finally {
    conn.release();
  }
}

/** toggleAction: enable or disable a user (never your own account). */
export async function toggleUser(actor: { id: number }, userId: number): Promise<Result> {
  if (!userId || userId === actor.id) return fail("Cannot modify your own account");
  await pool.execute("UPDATE admin_user SET is_active = 1 - is_active WHERE user_id = ?", [userId]);
  return { success: true, message: "Updated" };
}

/** deleteAction: remove the role mapping, the ACL row and the account (never your own). */
export async function deleteUser(actor: { id: number }, userId: number): Promise<Result> {
  if (!userId || userId === actor.id) return fail("Cannot delete your own account");
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute("DELETE FROM mmd_user_role_map WHERE user_id = ?", [userId]);
    await conn.execute("DELETE FROM admin_role WHERE user_id = ?", [userId]);
    await conn.execute("DELETE FROM admin_user WHERE user_id = ?", [userId]);
    await conn.commit();
    return { success: true, message: "Deleted" };
  } catch (error) {
    await conn.rollback();
    return fail((error as Error).message);
  } finally {
    conn.release();
  }
}

/** The add / edit form (rolemanagement modal, as a page). */
export async function userFormHtml(userId: number, notice = "") {
  const [user] = userId ? await q<any>("SELECT user_id, firstname, lastname, email, is_active FROM admin_user WHERE user_id = ?", [userId]) : [null];
  const current = user ? (await q<{ role_code: string }>("SELECT role_code FROM mmd_user_role_map WHERE user_id = ?", [userId])).map((r) => r.role_code) : [];
  const labels: Record<string, string> = {
    learner: "Learner", trainer: "Trainer", developer: "Developer", marketing: "Marketing", admin: "Admin",
    training_provider: "Training Provider", franchise_admin: "Franchise Admin",
  };
  const checks = allRoles.map((r) => `<label style="display:flex;gap:6px;align-items:center;"><input type="checkbox" name="roles" value="${r}"${current.includes(r) ? " checked" : ""}> ${labels[r]}</label>`).join("");
  const field = (name: string, label: string, value: string, type = "text", required = true) =>
    `<label style="display:flex;flex-direction:column;gap:6px;font-size:13px;">${label}<input type="${type}" name="${name}" value="${escapeHtml(value)}"${required ? " required" : ""} style="padding:8px 10px;border-radius:6px;border:1px solid var(--b1, #334155);background:var(--d1, #0f172a);color:var(--t2, #e2e8f0);"></label>`;
  return `<div class="rm-wrap">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
      <h2 class="rm-title" style="margin:0">${user ? "Edit User" : "Add User"}</h2>
      <a href="/adminlogin/rolemanagement/index/?role=admin" style="font-size:13px;">&larr; Back to Admin Users</a>
    </div>
    ${notice ? `<p class="error-msg" role="alert">${escapeHtml(notice)}</p>` : ""}
    <form method="post" action="/adminlogin/rolemanagement/save/" style="display:grid;gap:14px;max-width:560px;">
      <input type="hidden" name="user_id" value="${user ? user.user_id : ""}">
      ${field("firstname", "First name", user?.firstname ?? "")}
      ${field("lastname", "Last name", user?.lastname ?? "")}
      ${field("email", "Email (login)", user?.email ?? "", "email")}
      ${field("password", user ? "New password (leave blank to keep)" : "Password (at least 7 characters)", "", "password", !user)}
      <fieldset style="border:1px solid var(--b1, #334155);border-radius:8px;padding:12px;display:grid;gap:8px;"><legend style="font-size:13px;">Roles (the first one is primary)</legend>${checks}</fieldset>
      <label style="display:flex;flex-direction:column;gap:6px;font-size:13px;">Status<select name="is_active" style="padding:8px 10px;border-radius:6px;border:1px solid var(--b1, #334155);background:var(--d1, #0f172a);color:var(--t2, #e2e8f0);"><option value="1"${!user || Number(user.is_active) ? " selected" : ""}>Active</option><option value="0"${user && !Number(user.is_active) ? " selected" : ""}>Disabled</option></select></label>
      <div><button type="submit" style="padding:8px 18px;background:#2563eb;color:#fff;border:none;border-radius:8px;font-weight:600;cursor:pointer;">Save</button></div>
    </form>
  </div>`;
}

