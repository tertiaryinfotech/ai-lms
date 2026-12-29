// PostgreSQL port of the Users read paths (src/users.ts: listUsers, staffDetail, rolesOf). Writes stay on MySQL
// until they are ported with their transactions and the Magento ACL rows.
// SQL differences: GROUP_CONCAT -> string_agg, the HAVING on the aggregate is written out (PostgreSQL cannot use
// a select alias there), ORDER BY lower(...) where MySQL's case-insensitive collation was relied on.

import { pq } from "../pgdb.js";
import { ROLE_LABELS, isRoleCode, sortRoles, type RoleCode } from "../roles.js";
import {
  PAGE_SIZE, day, staffRoleOptions,
  type ListResult, type StaffDetail, type UserRow, type UserView,
} from "../users.js";

async function staffRows(): Promise<UserRow[]> {
  const rows = await pq<any>(
    `SELECT u.user_id, u.firstname, u.lastname, u.email, u.tel, u.is_active, u.created,
            string_agg(r.role_code, ',' ORDER BY r.role_code) AS roles
       FROM admin_user u
       LEFT JOIN mmd_user_role_map r ON r.user_id = u.user_id
      GROUP BY u.user_id
     HAVING COALESCE(string_agg(r.role_code, ',' ORDER BY r.role_code), '') <> 'learner'
      ORDER BY lower(u.firstname)`,
  );
  return rows.map((u) => {
    const codes = sortRoles(String(u.roles ?? "").split(",").filter(isRoleCode));
    return {
      id: Number(u.user_id),
      name: `${u.firstname ?? ""} ${u.lastname ?? ""}`.trim(),
      email: u.email,
      tel: u.tel ?? "",
      created: day(u.created),
      roles: codes.map((code) => ({ code, label: ROLE_LABELS[code] })),
      active: Number(u.is_active) === 1,
    };
  });
}

async function learnerRows(): Promise<UserRow[]> {
  const rows = await pq<any>(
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
    id: Number(c.entity_id),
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
  return { view, kpis, page, pages, total, rows: filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) };
}

export async function rolesOf(userId: number): Promise<RoleCode[]> {
  const rows = await pq<{ role_code: string }>("SELECT role_code FROM mmd_user_role_map WHERE user_id = ?", [userId]);
  return sortRoles(rows.map((r) => r.role_code).filter(isRoleCode));
}

export async function staffDetail(id: number): Promise<StaffDetail | null> {
  const [row] = await pq<any>(
    "SELECT user_id, firstname, lastname, email, tel, is_active FROM admin_user WHERE user_id = ? LIMIT 1",
    [id],
  );
  if (!row) return null;
  return {
    id: Number(row.user_id),
    firstname: row.firstname ?? "",
    lastname: row.lastname ?? "",
    email: row.email,
    tel: row.tel ?? "",
    active: Number(row.is_active) === 1,
    roles: await rolesOf(id),
    staffRoles: staffRoleOptions(),
  };
}
