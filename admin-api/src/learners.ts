// Learner account creation by staff (PHP storefront customer + MMD_AccountSync shadow admin + the welcome email
// from MMD_RoleManager_IndexController::_registerLearner).
// Rules kept from PHP:
//  - a learner is a customer_entity row (names and password hash are EAV attributes, as in OpenMage)
//  - every learner also gets a shadow admin_user with the 'learner' role, kept INACTIVE (CLAUDE.md: active
//    learner logins must not reach the admin until the learner-role ACL is locked down)
//  - the password is random (nobody knows it); the learner signs in by emailed code
//  - the welcome email tells the learner how to sign in
// Changes from PHP:
//  - the stored hash is bcrypt (this API's hashing); the PHP storefront does not verify it yet (open issue)
//  - if the storefront's customer EAV attributes are missing from the database, creation is refused (503)

import type { PoolConnection } from "mysql2/promise";
import { pool, q } from "./db.js";
import { randomPassword, hashPassword } from "./passwords.js";
import { writeRoles, UserError } from "./users.js";
import { sendHtmlMail } from "./mail.js";

export type LearnerInput = { firstname?: unknown; lastname?: unknown; email?: unknown };

const esc = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function customerSchema(conn: PoolConnection) {
  const [types] = await conn.query<any[]>("SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'customer' LIMIT 1");
  if (!types.length) throw new UserError(503, "The storefront customer setup is missing from this database.");
  const typeId = Number(types[0].entity_type_id);
  const [attrs] = await conn.query<any[]>(
    "SELECT attribute_id, attribute_code FROM eav_attribute WHERE entity_type_id = ? AND attribute_code IN ('firstname', 'lastname', 'password_hash')",
    [typeId],
  );
  const byCode = new Map<string, number>(attrs.map((a) => [String(a.attribute_code), Number(a.attribute_id)]));
  for (const code of ["firstname", "lastname", "password_hash"]) {
    if (!byCode.has(code)) throw new UserError(503, "The storefront customer setup is missing from this database.");
  }
  return { typeId, firstname: byCode.get("firstname")!, lastname: byCode.get("lastname")!, passwordHash: byCode.get("password_hash")! };
}

export async function createLearner(input: LearnerInput): Promise<number> {
  const firstname = String(input.firstname ?? "").trim().replace(/\s+/g, " ");
  const lastname = String(input.lastname ?? "").trim().replace(/\s+/g, " ");
  const email = String(input.email ?? "").trim().toLowerCase();
  if (!firstname || !lastname || !email) throw new UserError(400, "Email, first name and last name are required.");
  if (firstname.length > 32 || lastname.length > 32) throw new UserError(400, "Names can be at most 32 characters.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 128) throw new UserError(400, "Invalid email address.");

  const [dup] = await q<{ entity_id: number }>("SELECT entity_id FROM customer_entity WHERE LOWER(email) = ? LIMIT 1", [email]);
  if (dup) throw new UserError(409, "A learner with that email already exists.");

  const conn = await pool.getConnection();
  try {
    const schema = await customerSchema(conn);
    const password = randomPassword();
    const hash = await hashPassword(password);
    await conn.beginTransaction();

    const [res] = await conn.query<any>(
      `INSERT INTO customer_entity (entity_type_id, attribute_set_id, website_id, email, group_id, store_id, created_at, updated_at, is_active)
       VALUES (?, 0, 1, ?, 1, 1, NOW(), NOW(), 1)`,
      [schema.typeId, email.slice(0, 128)],
    );
    const entityId = Number(res.insertId);
    for (const [attributeId, value] of [[schema.firstname, firstname], [schema.lastname, lastname], [schema.passwordHash, hash]] as [number, string][]) {
      await conn.query(
        "INSERT INTO customer_entity_varchar (entity_type_id, attribute_id, entity_id, value) VALUES (?, ?, ?, ?)",
        [schema.typeId, attributeId, entityId, value],
      );
    }

    const [shadow] = await conn.query<any>(
      `INSERT INTO admin_user (firstname, lastname, email, username, password, created, lognum, reload_acl_flag, is_active, mmd_force_password_change)
       VALUES (?, ?, ?, ?, ?, NOW(), 0, 0, 0, 0)`,
      [firstname.slice(0, 32), lastname.slice(0, 32), email.slice(0, 128), email.slice(0, 40), await hashPassword(randomPassword())],
    );
    await writeRoles(conn, Number(shadow.insertId), ["learner"]);
    await conn.commit();

    await sendHtmlMail(email, "Welcome to Tertiary Infotech Academy", `
      <h2>Welcome to Tertiary Infotech Academy</h2>
      <p>Hi ${esc(firstname)},</p>
      <p>Your learner account is ready. Sign in with <strong>${esc(email)}</strong>: choose Send OTP and enter the
      6-digit code we email you. No password is needed.</p>`);
    return entityId;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
