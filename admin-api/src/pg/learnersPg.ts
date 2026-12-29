// PostgreSQL port of the staff-created learner account (src/learners.ts createLearner). The rules and the
// welcome email are the MySQL module's; the customer, its EAV names and password hash, and the shadow admin_user
// with the learner role are written in one transaction. The mail goes out after the commit, as in MySQL.

import { pq, pqTx } from "../pgdb.js";
import { randomPassword, hashPassword } from "../passwords.js";
import { UserError } from "../users.js";
import { writeRoles } from "./usersWritesPg.js";
import { sendHtmlMail } from "../mail.js";
import type { LearnerInput } from "../learners.js";

const esc = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function createLearnerPg(input: LearnerInput): Promise<number> {
  const firstname = String(input.firstname ?? "").trim().replace(/\s+/g, " ");
  const lastname = String(input.lastname ?? "").trim().replace(/\s+/g, " ");
  const email = String(input.email ?? "").trim().toLowerCase();
  if (!firstname || !lastname || !email) throw new UserError(400, "Email, first name and last name are required.");
  if (firstname.length > 32 || lastname.length > 32) throw new UserError(400, "Names can be at most 32 characters.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 128) throw new UserError(400, "Invalid email address.");

  const [dup] = await pq<{ entity_id: number }>("SELECT entity_id FROM customer_entity WHERE LOWER(email) = ? LIMIT 1", [email]);
  if (dup) throw new UserError(409, "A learner with that email already exists.");

  const password = randomPassword();
  const hash = await hashPassword(password);
  const shadowHash = await hashPassword(randomPassword());

  const entityId = await pqTx(async (tx) => {
    const [type] = await tx.q<{ entity_type_id: number }>("SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'customer' LIMIT 1");
    if (!type) throw new UserError(503, "The storefront customer setup is missing from this database.");
    const typeId = Number(type.entity_type_id);
    const attrs = await tx.q<{ attribute_id: number; attribute_code: string }>(
      "SELECT attribute_id, attribute_code FROM eav_attribute WHERE entity_type_id = ? AND attribute_code IN ('firstname', 'lastname', 'password_hash')",
      [typeId],
    );
    const byCode = new Map<string, number>(attrs.map((a) => [String(a.attribute_code), Number(a.attribute_id)]));
    for (const code of ["firstname", "lastname", "password_hash"]) {
      if (!byCode.has(code)) throw new UserError(503, "The storefront customer setup is missing from this database.");
    }

    const [cust] = await tx.q<{ entity_id: number }>(
      `INSERT INTO customer_entity (entity_type_id, attribute_set_id, website_id, email, group_id, store_id, created_at, updated_at, is_active)
       VALUES (?, 0, 1, ?, 1, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 1) RETURNING entity_id`,
      [typeId, email.slice(0, 128)],
    );
    const id = Number(cust.entity_id);
    for (const [attributeId, value] of [[byCode.get("firstname")!, firstname], [byCode.get("lastname")!, lastname], [byCode.get("password_hash")!, hash]] as [number, string][]) {
      await tx.q(
        "INSERT INTO customer_entity_varchar (entity_type_id, attribute_id, entity_id, value) VALUES (?, ?, ?, ?)",
        [typeId, attributeId, id, value],
      );
    }

    const [shadow] = await tx.q<{ user_id: number }>(
      `INSERT INTO admin_user (firstname, lastname, email, username, password, created, lognum, reload_acl_flag, is_active, mmd_force_password_change)
       VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP, 0, 0, 0, 0) RETURNING user_id`,
      [firstname.slice(0, 32), lastname.slice(0, 32), email.slice(0, 128), email.slice(0, 40), shadowHash],
    );
    await writeRoles(tx, Number(shadow.user_id), ["learner"]);
    return id;
  });

  await sendHtmlMail(email, "Welcome to Tertiary Infotech Academy", `
      <h2>Welcome to Tertiary Infotech Academy</h2>
      <p>Hi ${esc(firstname)},</p>
      <p>Your learner account is ready. Sign in with <strong>${esc(email)}</strong>: choose Send OTP and enter the
      6-digit code we email you. No password is needed.</p>`);
  return entityId;
}
