// Users: the Manage Learners / Manage Trainers / Admin Users pages (PHP RolemanagementController +
// rolemanagement/management.phtml). Rules kept from PHP:
//  - staff come from admin_user; a learner-only account (its only role is 'learner') is not a staff row
//  - learners come from customer_entity, ordered by their first order (newest first), staff by first name
//  - only a Training Provider may give or change a Training Provider account
//  - nobody can disable or delete their own account
//  - creating a staff user needs email, name and a password of at least 7 characters
//  - role changes replace the whole role list, and the first role is primary
//  - the Magento ACL row (admin_role 'U', parent = the role's group) is kept in step, as applyRoleAcl does

import type { PoolConnection } from "mysql2/promise";
import { pool, q } from "./db.js";
import { hashPassword } from "./passwords.js";
import { ROLE_LABELS, ROLES, isRoleCode, sortRoles, type RoleCode } from "./roles.js";

export const USER_VIEWS = ["admin", "trainer", "learner"] as const;
export type UserView = (typeof USER_VIEWS)[number];
export const PAGE_SIZE = 50;

/** Magento ACL group per role (RoleManager Helper `_roleAclGroup`). Training Provider uses the "Super Admin" group. */
export const ACL_GROUP: Record<RoleCode, string> = {
  learner: "Learner",
  trainer: "Trainer",
  developer: "Developer",
  marketing: "Marketing",
  admin: "Admin",
  training_provider: "Super Admin",
};

export type UserRow = {
  id: number;
  name: string;
  email: string;
  tel: string;
  created: string;
  roles: { code: RoleCode; label: string }[];
  active: boolean;
};

export type ListResult = {
  view: UserView;
  kpis: { total: number; active: number; inactive: number };
  page: number;
  pages: number;
  total: number;
  rows: UserRow[];
};

export class UserError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// A calendar date: keep the day as stored. A Date from the driver is local midnight, so read it with local getters.
export const day = (value: Date | string | null) => {
  if (!value) return "";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

export const isStaffRow = (roles: RoleCode[]) => !(roles.length === 1 && roles[0] === "learner");

export type StaffDbRow = {
  user_id: number;
  firstname: string | null;
  lastname: string | null;
  email: string;
  tel: string | null;
  is_active: number;
  created: Date;
  roles: string | null;
};

async function staffRows(): Promise<UserRow[]> {
  const rows = await q<StaffDbRow>(
    `SELECT u.user_id, u.firstname, u.lastname, u.email, u.tel, u.is_active, u.created,
            GROUP_CONCAT(r.role_code ORDER BY r.role_code) AS roles
       FROM admin_user u
       LEFT JOIN mmd_user_role_map r ON r.user_id = u.user_id
      GROUP BY u.user_id
     HAVING roles IS NULL OR roles <> 'learner'
      ORDER BY u.firstname`,
  );
  return rows.map((u) => {
    const codes = sortRoles(String(u.roles ?? "").split(",").filter(isRoleCode));
    return {
      id: u.user_id,
      name: `${u.firstname ?? ""} ${u.lastname ?? ""}`.trim(),
      email: u.email,
      tel: u.tel ?? "",
      created: day(u.created),
      roles: codes.map((code) => ({ code, label: ROLE_LABELS[code] })),
      active: Number(u.is_active) === 1,
    };
  });
}

type LearnerDbRow = {
  entity_id: number;
  email: string;
  is_active: number;
  firstname: string | null;
  lastname: string | null;
  created: Date;
};

async function learnerRows(): Promise<UserRow[]> {
  const rows = await q<LearnerDbRow>(
    `SELECT ce.entity_id, ce.email, ce.is_active,
            (SELECT v.value FROM customer_entity_varchar v JOIN eav_attribute a ON a.attribute_id = v.attribute_id
              WHERE v.entity_id = ce.entity_id AND a.attribute_code = 'firstname' AND a.entity_type_id = 1 LIMIT 1) AS firstname,
            (SELECT v.value FROM customer_entity_varchar v JOIN eav_attribute a ON a.attribute_id = v.attribute_id
              WHERE v.entity_id = ce.entity_id AND a.attribute_code = 'lastname' AND a.entity_type_id = 1 LIMIT 1) AS lastname,
            COALESCE(ord.first_order_at, ce.created_at) AS created
       FROM customer_entity ce
       LEFT JOIN (
            SELECT o.customer_id, MIN(o.created_at) AS first_order_at
              FROM sales_flat_order o WHERE o.customer_id IS NOT NULL GROUP BY o.customer_id
       ) ord ON ord.customer_id = ce.entity_id
      ORDER BY created DESC`,
  );
  return rows.map((c) => ({
    id: c.entity_id,
    name: `${c.firstname ?? ""} ${c.lastname ?? ""}`.trim(),
    email: c.email,
    tel: "",
    created: day(c.created),
    roles: [{ code: "learner" as RoleCode, label: ROLE_LABELS.learner }],
    active: Number(c.is_active) === 1,
  }));
}

/** One page of a Users view, with the search and status filters the PHP page has. */
export async function listUsers(view: UserView, opts: { q?: string; status?: string; page?: number }): Promise<ListResult> {
  const everyone = view === "learner"
    ? await learnerRows()
    : (await staffRows()).filter((u) => u.roles.some((r) => r.code === view));

  const kpis = {
    total: everyone.length,
    active: everyone.filter((u) => u.active).length,
    inactive: everyone.filter((u) => !u.active).length,
  };
  const needle = (opts.q ?? "").trim().toLowerCase();
  const filtered = everyone.filter((u) =>
    (!needle || u.name.toLowerCase().includes(needle) || u.email.toLowerCase().includes(needle))
    && (opts.status !== "1" && opts.status !== "0" || (opts.status === "1") === u.active));

  const total = filtered.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(Math.max(1, opts.page ?? 1), pages);
  return {
    view,
    kpis,
    page,
    pages,
    total,
    rows: filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
  };
}

export type StaffDetail = {
  id: number;
  firstname: string;
  lastname: string;
  email: string;
  tel: string;
  active: boolean;
  roles: RoleCode[];
  staffRoles: { code: RoleCode; label: string }[];
};

export const STAFF_ROLES = ROLES.filter((r) => r !== "learner");

/** Staff roles a user can be given, in display order. Learners are created from the storefront, not here. */
export const staffRoleOptions = () => STAFF_ROLES.map((code) => ({ code, label: ROLE_LABELS[code] }));

export async function staffDetail(id: number): Promise<StaffDetail | null> {
  const [row] = await q<StaffDbRow>(
    "SELECT user_id, firstname, lastname, email, tel, is_active, created, NULL AS roles FROM admin_user WHERE user_id = ? LIMIT 1",
    [id],
  );
  if (!row) return null;
  const roles = await rolesOf(id);
  return {
    id: row.user_id,
    firstname: row.firstname ?? "",
    lastname: row.lastname ?? "",
    email: row.email,
    tel: row.tel ?? "",
    active: Number(row.is_active) === 1,
    roles,
    staffRoles: staffRoleOptions(),
  };
}

async function rolesOf(userId: number, conn?: PoolConnection): Promise<RoleCode[]> {
  const sql = "SELECT role_code FROM mmd_user_role_map WHERE user_id = ?";
  const rows = conn
    ? (await conn.query(sql, [userId]))[0] as { role_code: string }[]
    : await q<{ role_code: string }>(sql, [userId]);
  return sortRoles(rows.map((r) => r.role_code).filter(isRoleCode));
}

/** A Training Provider account, or the role itself, needs a Training Provider actor. */
export function refuseSuperRoles(actorRole: string | null, roles: RoleCode[]) {
  if (actorRole === "training_provider") return;
  if (roles.some((r) => r === "training_provider")) {
    throw new UserError(403, "Only a Training Provider can change a Training Provider account.");
  }
}

export type StaffInput = {
  firstname?: unknown;
  lastname?: unknown;
  email?: unknown;
  password?: unknown;
  is_active?: unknown;
  roles?: unknown;
};

export function parseRoles(input: unknown): RoleCode[] {
  if (!Array.isArray(input)) throw new UserError(400, "Choose at least one role.");
  const codes = [...new Set(input)];
  for (const code of codes) {
    if (!isRoleCode(code) || code === "learner") throw new UserError(400, "Unknown role.");
  }
  if (codes.length === 0) throw new UserError(400, "Choose at least one role.");
  return sortRoles(codes as RoleCode[]);
}

export const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
export const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

/** Keep the Magento ACL 'U' row in step (RoleManager applyRoleAcl). Skipped when the group rows are absent. */
async function syncAclRow(conn: PoolConnection, userId: number, email: string, primary: RoleCode) {
  const groupName = ACL_GROUP[primary];
  const [groups] = await conn.query(
    "SELECT role_id FROM admin_role WHERE role_name = ? AND role_type = 'G' LIMIT 1", [groupName],
  ) as unknown as [{ role_id: number }[], unknown];
  const group = groups[0]
    ?? ((await conn.query("SELECT role_id FROM admin_role WHERE role_name = 'Administrators' AND role_type = 'G' LIMIT 1") as unknown as [{ role_id: number }[], unknown])[0][0]);
  if (!group) return;
  const [existing] = await conn.query(
    "SELECT role_id FROM admin_role WHERE user_id = ? AND role_type = 'U' LIMIT 1", [userId],
  ) as unknown as [{ role_id: number }[], unknown];
  if (existing[0]) {
    await conn.query("UPDATE admin_role SET parent_id = ? WHERE user_id = ? AND role_type = 'U'", [group.role_id, userId]);
  } else {
    await conn.query(
      "INSERT INTO admin_role (parent_id, tree_level, sort_order, role_type, user_id, role_name) VALUES (?, 2, 0, 'U', ?, ?)",
      [group.role_id, userId, email],
    );
  }
}

export async function writeRoles(conn: PoolConnection, userId: number, roles: RoleCode[]) {
  await conn.query("DELETE FROM mmd_user_role_map WHERE user_id = ?", [userId]);
  for (const [i, code] of roles.entries()) {
    await conn.query(
      "INSERT INTO mmd_user_role_map (user_id, role_code, is_primary, created_at) VALUES (?, ?, ?, NOW())",
      [userId, code, i === 0 ? 1 : 0],
    );
  }
  await syncAclRow(conn, userId, await emailOf(conn, userId), roles[0]);
}

async function emailOf(conn: PoolConnection, userId: number): Promise<string> {
  const [rows] = await conn.query("SELECT email FROM admin_user WHERE user_id = ?", [userId]) as unknown as [{ email: string }[], unknown];
  return rows[0]?.email ?? "";
}

async function assertEmailFree(email: string, exceptId: number | null) {
  const [row] = await q<{ user_id: number }>(
    "SELECT user_id FROM admin_user WHERE LOWER(email) = ? AND user_id <> ? LIMIT 1",
    [email.toLowerCase(), exceptId ?? 0],
  );
  if (row) throw new UserError(409, exceptId ? "Another user already uses that email." : "A user with that email already exists.");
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
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [res] = await conn.query(
      `INSERT INTO admin_user (firstname, lastname, email, username, password, created, lognum, reload_acl_flag, is_active, mmd_force_password_change)
       VALUES (?, ?, ?, ?, ?, NOW(), 0, 0, ?, 0)`,
      [firstname, lastname, email, email, hash, active],
    ) as unknown as [{ insertId: number }, unknown];
    const id = res.insertId;
    await writeRoles(conn, id, roles);
    await conn.commit();
    return id;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/** Update a staff user. Only the fields sent are changed; the password only when one is given. */
export async function updateStaff(actorRole: string | null, actorId: number, id: number, input: StaffInput): Promise<void> {
  const [existing] = await q<{ user_id: number }>("SELECT user_id FROM admin_user WHERE user_id = ? LIMIT 1", [id]);
  if (!existing) throw new UserError(404, "User not found.");
  const currentRoles = await rolesOf(id);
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

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    if (Object.keys(sets).length > 0) await conn.query("UPDATE admin_user SET ?, modified = NOW() WHERE user_id = ?", [sets, id]);
    if (input.roles !== undefined) await writeRoles(conn, id, roles);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/** Enable or disable a staff user (PHP toggleAction). */
export async function toggleStaff(actorRole: string | null, actorId: number, id: number): Promise<boolean> {
  if (!id || id === actorId) throw new UserError(400, "You cannot change your own account.");
  refuseSuperRoles(actorRole, await rolesOf(id));
  const [row] = await q<{ is_active: number }>("SELECT is_active FROM admin_user WHERE user_id = ? LIMIT 1", [id]);
  if (!row) throw new UserError(404, "User not found.");
  const next = Number(row.is_active) === 1 ? 0 : 1;
  await q("UPDATE admin_user SET is_active = ?, modified = NOW() WHERE user_id = ?", [next, id]);
  return next === 1;
}

/** Delete a staff user with its roles and ACL row (PHP deleteAction). */
export async function deleteStaff(actorRole: string | null, actorId: number, id: number): Promise<void> {
  if (!id || id === actorId) throw new UserError(400, "You cannot delete your own account.");
  refuseSuperRoles(actorRole, await rolesOf(id));
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query("DELETE FROM mmd_user_role_map WHERE user_id = ?", [id]);
    await conn.query("DELETE FROM admin_role WHERE user_id = ? AND role_type = 'U'", [id]);
    await conn.query("DELETE FROM admin_user WHERE user_id = ?", [id]);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

