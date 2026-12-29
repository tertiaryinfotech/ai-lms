import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { compare, hash } from "bcryptjs";
import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool, q, STORE_ID } from "./db.js";

interface Customer extends RowDataPacket {
  id: number;
  email: string;
  firstname: string | null;
  lastname: string | null;
  password: string | null;
  confirmation: string | null;
}
interface Operator extends RowDataPacket {
  id: number;
  email: string;
  firstname: string | null;
  lastname: string | null;
  password: string | null;
  active: number;
  learner: number;
  staff: number;
  forcePassword: number;
}

export type Learner = {
  customerId: number | null;
  operatorId: number | null;
  email: string;
  firstname: string;
  lastname: string;
  password: string;
  forcePassword: boolean;
  staff: boolean;
};

type Reader = typeof pool | PoolConnection;

async function customer(reader: Reader, email: string, lock = false) {
  const [rows] = await reader.execute<Customer[]>(`
    SELECT c.entity_id id, c.email, first_name.value firstname, last_name.value lastname,
           pwd.value password, confirmation.value confirmation
      FROM customer_entity c
      JOIN core_store s ON s.website_id = c.website_id AND s.store_id = ?
      LEFT JOIN eav_attribute af ON af.entity_type_id = c.entity_type_id AND af.attribute_code = 'firstname'
      LEFT JOIN eav_attribute al ON al.entity_type_id = c.entity_type_id AND al.attribute_code = 'lastname'
      LEFT JOIN eav_attribute ap ON ap.entity_type_id = c.entity_type_id AND ap.attribute_code = 'password_hash'
      LEFT JOIN eav_attribute ac ON ac.entity_type_id = c.entity_type_id AND ac.attribute_code = 'confirmation'
      LEFT JOIN customer_entity_varchar first_name ON first_name.entity_id = c.entity_id AND first_name.attribute_id = af.attribute_id
      LEFT JOIN customer_entity_varchar last_name ON last_name.entity_id = c.entity_id AND last_name.attribute_id = al.attribute_id
      LEFT JOIN customer_entity_varchar pwd ON pwd.entity_id = c.entity_id AND pwd.attribute_id = ap.attribute_id
      LEFT JOIN customer_entity_varchar confirmation ON confirmation.entity_id = c.entity_id AND confirmation.attribute_id = ac.attribute_id
     WHERE c.email = ? AND c.is_active = 1 LIMIT 1${lock ? " FOR UPDATE" : ""}`, [STORE_ID, email]);
  return rows[0];
}

async function operator(reader: Reader, email: string, lock = false) {
  const [rows] = await reader.execute<Operator[]>(`
    SELECT u.user_id id, u.email, u.firstname, u.lastname, u.password, u.is_active active,
           u.mmd_force_password_change forcePassword,
           EXISTS (SELECT 1 FROM mmd_user_role_map r WHERE r.user_id = u.user_id AND r.role_code = 'learner') learner,
           EXISTS (SELECT 1 FROM mmd_user_role_map r WHERE r.user_id = u.user_id AND r.role_code <> 'learner') staff
      FROM admin_user u WHERE u.email = ? ORDER BY u.user_id LIMIT 1${lock ? " FOR UPDATE" : ""}`, [email]);
  return rows[0];
}

export async function findLearner(email: string, reader: Reader = pool, lock = false): Promise<Learner | null> {
  const storefront = await customer(reader, email, lock);
  const shadow = await operator(reader, email, lock);
  if (storefront?.confirmation) return null;
  if (!storefront && !(shadow?.active && shadow.learner && !shadow.staff)) return null;
  const source = storefront ?? shadow;
  return {
    customerId: storefront?.id ?? null,
    operatorId: shadow?.learner && !shadow.staff ? shadow.id : null,
    email: source.email.trim().toLowerCase(),
    firstname: source.firstname ?? "",
    lastname: source.lastname ?? "",
    password: source.password ?? "",
    forcePassword: Boolean(shadow?.learner && !shadow.staff && shadow.forcePassword),
    staff: Boolean(shadow && (!shadow.learner || shadow.staff)),
  };
}

export async function verifyPassword(password: string, stored: string) {
  if (Buffer.byteLength(password) > 256) return false;
  if (/^\$2[aby]\$/.test(stored)) {
    if (Buffer.byteLength(password) > 72) return false;
    return compare(password, stored.replace(/^\$2y\$/, "$2b$"));
  }
  const [digest, ...salt] = stored.split(":");
  const algorithm = { 32: "md5", 64: "sha256", 128: "sha512" }[digest.length];
  if (!algorithm || !/^[a-f0-9]+$/i.test(digest)) return false;
  const actual = createHash(algorithm).update(salt.join(":") + password).digest();
  return timingSafeEqual(actual, Buffer.from(digest, "hex"));
}

export const passwordHash = (password: string) => hash(password, 12);

async function updateCustomerValues(conn: PoolConnection, customerId: number, values: Record<string, string>) {
  for (const [attribute, value] of Object.entries(values)) {
    await conn.execute(`
      INSERT INTO customer_entity_varchar (entity_type_id, attribute_id, entity_id, value)
      SELECT c.entity_type_id, a.attribute_id, c.entity_id, ? FROM customer_entity c
      JOIN eav_attribute a ON a.entity_type_id = c.entity_type_id AND a.attribute_code = ? AND a.backend_type = 'varchar'
      WHERE c.entity_id = ?
      ON DUPLICATE KEY UPDATE value = VALUES(value)`, [value, attribute, customerId]);
  }
}

/** Attach the normal Magento customer/shadow records to a successful local registration. */
export async function provisionLearner(conn: PoolConnection, address: { email: string; firstname: string; lastname: string }) {
  const email = address.email.toLowerCase();
  const existing = await customer(conn, email, true);
  const shadow = await operator(conn, email, true);
  let customerHash = existing?.password ?? shadow?.password ?? "";
  if (!existing) {
    const [row] = await conn.execute<ResultSetHeader>(`
      INSERT INTO customer_entity (entity_type_id, website_id, email, group_id, store_id, is_active)
      SELECT t.entity_type_id, s.website_id, ?, 1, s.store_id, 1
        FROM eav_entity_type t JOIN core_store s ON s.store_id = ?
       WHERE t.entity_type_code = 'customer'
      ON DUPLICATE KEY UPDATE entity_id = entity_id`, [email, STORE_ID]);
    if (!row.insertId || row.affectedRows !== 1) return;
    // First-time learners receive a code. The placeholder has no usable password.
    customerHash ||= randomBytes(32).toString("hex");
    await updateCustomerValues(conn, row.insertId, { firstname: address.firstname, lastname: address.lastname, password_hash: customerHash });
  }

  if (shadow) {
    await conn.execute("INSERT IGNORE INTO mmd_user_role_map (user_id, role_code, is_primary) VALUES (?, 'learner', 0)", [shadow.id]);
  } else if (email.length <= 128 && customerHash) {
    const [row] = await conn.execute<ResultSetHeader>(`
      INSERT IGNORE INTO admin_user (firstname, lastname, email, username, password, is_active)
      VALUES (?, ?, ?, ?, ?, 0)`, [
      (existing?.firstname || address.firstname).slice(0, 32), (existing?.lastname || address.lastname).slice(0, 32),
      email, email.slice(0, 40), customerHash,
    ]);
    if (row.affectedRows === 1) {
      await conn.execute("INSERT INTO mmd_user_role_map (user_id, role_code, is_primary) VALUES (?, 'learner', 1)", [row.insertId]);
    }
  }
}

export async function changeLearnerPassword(account: Learner, newHash: string) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const fresh = await findLearner(account.email, conn, true);
    if (!fresh || fresh.staff || fresh.customerId !== account.customerId || fresh.operatorId !== account.operatorId || fresh.password !== account.password) {
      await conn.rollback();
      return false;
    }
    if (fresh.customerId) await updateCustomerValues(conn, fresh.customerId, { password_hash: newHash });
    if (fresh.operatorId) await conn.execute("UPDATE admin_user SET password = ?, mmd_force_password_change = 0 WHERE user_id = ?", [newHash, fresh.operatorId]);
    await conn.commit();
    return true;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

export type ProfileValues = {
  phone: string; gender: string; race: string; dob: string; nationality: string; nric: string;
  linkedin: string; employment: string;
};

let hasMobileProfile: boolean | undefined;
async function mobileProfileAvailable() {
  if (hasMobileProfile === undefined) {
    const [row] = await q<{ count: number }>(`SELECT COUNT(*) count FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='mmd_mobile_profile' AND COLUMN_NAME IN ('phone','employment_status')`);
    hasMobileProfile = Number(row.count) === 2;
  }
  return hasMobileProfile;
}

export async function learnerProfile(account: Learner) {
  const mobile = await mobileProfileAvailable();
  const [profile] = await q<ProfileValues>(`
    SELECT COALESCE(NULLIF(u.tel, ''), ${mobile ? "m.phone" : "NULL"}, '') phone, COALESCE(u.gender, '') gender, COALESCE(u.race, '') race,
           COALESCE(NULLIF(DATE_FORMAT(u.dob, '%Y-%m-%d'), '0000-00-00'), '') dob, COALESCE(u.nationality, '') nationality,
           COALESCE(u.nric_fin, '') nric, COALESCE(u.linkedin_url, '') linkedin, ${mobile ? "COALESCE(m.employment_status, '')" : "''"} employment
      FROM (SELECT ? email) a
      ${mobile ? "LEFT JOIN mmd_mobile_profile m ON m.email = a.email" : ""}
      LEFT JOIN admin_user u ON u.user_id = ?`, [account.email, account.operatorId]);
  return { ...profile, canEditEmployment: mobile };
}

export async function saveLearnerProfile(account: Learner, values: ProfileValues & { firstname: string; lastname: string }) {
  const mobile = await mobileProfileAvailable();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const fresh = await findLearner(account.email, conn, true);
    if (!fresh || fresh.staff || fresh.forcePassword || fresh.customerId !== account.customerId ||
        fresh.operatorId !== account.operatorId || fresh.password !== account.password) {
      await conn.rollback();
      return false;
    }
    const { firstname, lastname, phone, gender, race, dob, nationality, nric, linkedin, employment } = values;
    if (fresh.customerId) await updateCustomerValues(conn, fresh.customerId, { firstname, lastname });
    if (fresh.operatorId) {
      await conn.execute(`UPDATE admin_user SET firstname=?, lastname=?, tel=?, gender=?, race=?, dob=?,
        nationality=?, nric_fin=?, linkedin_url=? WHERE user_id=?`,
      [firstname, lastname, phone || null, gender || null, race || null, dob || null,
        nationality || null, nric || null, linkedin || null, fresh.operatorId]);
    }
    if (mobile) await conn.execute(`INSERT INTO mmd_mobile_profile (email, phone, employment_status, updated_at)
      VALUES (?, ?, ?, UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE
      phone=VALUES(phone), employment_status=VALUES(employment_status), updated_at=VALUES(updated_at)`,
    [fresh.email, phone || null, employment || null]);
    await conn.commit();
    return true;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}
