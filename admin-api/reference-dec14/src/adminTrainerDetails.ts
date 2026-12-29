import { readFileSync } from "node:fs";
import { q } from "./db.js";
import { fill } from "./adminClassData.js";
import { escapeHtml as esc } from "./emailTemplate.js";
import { allRoles } from "./adminUserWrites.js";

const modal = readFileSync(new URL("./snippets/admin/detail-trainer-modal.html", import.meta.url), "utf8");
const browse = "/adminlogin/rolemanagement/index/?role=trainer";

export async function trainerDetailsHtml(id: number) {
  const [person] = await q<{ user_id: number; firstname: string; lastname: string; email: string; is_active: number }>(
    `SELECT u.user_id,u.firstname,u.lastname,u.email,u.is_active FROM admin_user u JOIN mmd_user_role_map r
     ON r.user_id=u.user_id AND r.role_code='trainer' WHERE u.user_id=?`, [id]);
  if (!person) return '<p role="status">Trainer not found.</p>';
  const roles = await q<{ role_code: string }>("SELECT role_code FROM mmd_user_role_map WHERE user_id=? ORDER BY is_primary DESC, role_code", [id]);
  const active = new Set(roles.map((r) => r.role_code));
  const order = [...new Set([...active, ...allRoles])].filter((role) => allRoles.includes(role));
  return fill(modal, {
    ID: person.user_id, FIRSTNAME: esc(person.firstname ?? ""), LASTNAME: esc(person.lastname ?? ""), EMAIL: esc(person.email),
    ACTIVE: person.is_active ? "selected" : "", DISABLED: person.is_active ? "" : "selected",
    BACK: browse,
    ROLES: order.map((role) => {
      const label = role === "training_provider" ? "Training Provider" : role.replace(/_/g, " ").replace(/\b[a-z]/g, (c) => c.toUpperCase());
      return `<label class="rm-role-toggle"><input type="checkbox" name="roles" value="${role}"${active.has(role) ? " checked" : ""}> ${label}</label>`;
    }).join(""),
  });
}

