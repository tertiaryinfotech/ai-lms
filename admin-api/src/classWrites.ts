// Class writes: Create New Class and edit class details (PHP CoursesaveController::createNewClassAction and
// the AgentApi Schedule update, minus the date fields). Rules kept from PHP:
//  - only C-prefix (non-WSQ / unfunded) course codes take classes; TGS- and other codes are refused
//  - class ids are C###### from MAX + 1 (RoleManager nextClassId); UNIQUE(class_id) guards a race
//  - a trainer is only ever added as a candidate (mmd_product_trainer), never assigned; only an active account
//    with the trainer role counts, anything else is dropped (PHP drops it silently; here the reply says so)
//  - creating or editing a class marks it for the PHP workers (the mmd_class_changed hook, see markClassChanged)
//  - Node never calls Google Calendar or sends mail: the marks are read by the every-minute worker
// Not in this step: changing a class's dates or times (they also move the course's registration date option).

import type { PoolConnection } from "mysql2/promise";
import { pool, q } from "./db.js";
import { siteToday } from "./classes.js";

export class ClassError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** A date that exists (2026-02-30 and 2026-13-01 are refused; MySQL with sql_mode '' would store 0000-00-00). */
export const realDate = (v: string) => DATE.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
export const TIME = /^\d{2}:\d{2}(:\d{2})?$/;
const VACANCY = ["A", "L", "F"];
export const MODES: Record<number, string> = { 1: "Physical", 2: "Virtual", 3: "Hybrid", 4: "Other" };

/** Max length per column, as in course_runs. */
const LIMITS: Record<string, number> = {
  venue_block: 64, venue_street: 255, venue_building: 255, venue_floor: 32, venue_unit: 32,
  postal_code: 16, room: 128, admin_email: 255, virtual_link: 512,
};
const TEXT_FIELDS = Object.keys(LIMITS).filter((k) => k !== "virtual_link");

export const LABEL: Record<string, string> = {
  venue_block: "Block", venue_street: "Street", venue_building: "Building", venue_floor: "Floor", venue_unit: "Unit",
  postal_code: "Postal code", room: "Room", admin_email: "Admin email", virtual_link: "Virtual link",
  reg_open_date: "Registration opens", reg_close_date: "Registration closes", wheelchair: "Wheelchair access",
  mode_of_training: "Type", vacancy: "Vacancy",
};

export const DATE_AND_TIME_KEYS = ["start_date", "end_date", "start_time", "end_time", "course_start_date", "course_end_date", "course_start_time", "course_end_time"];

export const str = (v: unknown) => (v === undefined || v === null ? "" : String(v).trim());

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Normalise one submitted value per column. Returns only the columns that were supplied (or all, for create). */
export function normalise(input: Record<string, unknown>, keys: string[]): Record<string, string | number | null> {
  const out: Record<string, string | number | null> = {};
  for (const key of keys) {
    const raw = input[key];
    if (key === "reg_open_date" || key === "reg_close_date") {
      const v = str(raw);
      if (v !== "" && !realDate(v)) throw new ClassError(400, `${LABEL[key]} must be a date (YYYY-MM-DD).`);
      out[key] = v || null;
    } else if (key === "wheelchair") {
      out[key] = raw === true || str(raw).toLowerCase() === "yes" || str(raw) === "1" ? 1 : 0;
    } else if (key === "mode_of_training") {
      const n = Number(raw ?? 1);
      if (!Number.isInteger(n) || !MODES[n]) throw new ClassError(400, "Type must be 1 (Physical), 2 (Virtual), 3 (Hybrid) or 4 (Other).");
      out[key] = n;
    } else if (key === "vacancy") {
      const v = (str(raw) || "A").toUpperCase().slice(0, 1);
      if (!VACANCY.includes(v)) throw new ClassError(400, "Vacancy must be A (available), L (limited) or F (full).");
      out[key] = v;
    } else if (key === "virtual_link") {
      const v = str(raw);
      if (v !== "" && (!/^https?:\/\/\S+$/i.test(v) || v.length > LIMITS.virtual_link)) {
        throw new ClassError(400, "Virtual link must be an http(s) address.");
      }
      out[key] = v;
    } else if (key === "admin_email") {
      const v = str(raw);
      if (v !== "" && (!v.includes("@") || v.length > LIMITS.admin_email)) throw new ClassError(400, "Admin email must be an email address.");
      out[key] = v;
    } else if (TEXT_FIELDS.includes(key)) {
      const v = str(raw);
      if (v.length > LIMITS[key]) throw new ClassError(400, `${LABEL[key]} is too long (max ${LIMITS[key]}).`);
      out[key] = v;
    }
  }
  return out;
}

export const EDITABLE = ["venue_block", "venue_street", "venue_building", "venue_floor", "venue_unit", "postal_code", "room",
  "reg_open_date", "reg_close_date", "wheelchair", "mode_of_training", "admin_email", "virtual_link", "vacancy"];

/** C-prefix courses only (PHP `/^C[0-9]/i`). */
export const isEligibleCode = (sku: string) => /^C[0-9]/i.test(sku.trim());

/**
 * The class-change hook, as the PHP observers of mmd_class_changed do it, minus the Google and mail work:
 *  - gcal_guests_hash = 'pending': the every-minute worker writes the class's calendar events (drain)
 *  - trainer_invite_due: a class with no trainer gets its Trainer Assignment invitation (TrainerInvitationTrigger)
 *  - class_mail_due: a class starting within 7 days gets its late class emails (ClassLearnerMail, FINAL_DAYS)
 */
export async function markClassChanged(runId: number): Promise<void> {
  const today = siteToday();
  await q("UPDATE course_runs SET gcal_guests_hash = 'pending' WHERE run_id = ?", [runId]);
  await q(
    `UPDATE course_runs SET trainer_invite_due = 1
      WHERE run_id = ? AND (trainer_user_id IS NULL OR trainer_user_id = 0)
        AND (trainer_option_id IS NULL OR trainer_option_id = 0) AND invitation_paused = 0`,
    [runId],
  );
  await q(
    "UPDATE course_runs SET class_mail_due = 1 WHERE run_id = ? AND course_start_date >= ? AND course_start_date <= ?",
    [runId, today, addDays(today, 7)],
  );
}

export async function courseSkuOf(productId: number): Promise<string | null> {
  const [row] = await q<{ sku: string }>("SELECT sku FROM catalog_product_entity WHERE entity_id = ? LIMIT 1", [productId]);
  return row ? str(row.sku) : null;
}

/** Upsert the product's date attribute (news_from_date / news_to_date) that the dashboard buckets read. */
async function writeProductDate(conn: PoolConnection, productId: number, attrCode: string, date: string) {
  const [attr] = await conn.query<any[]>(
    "SELECT attribute_id FROM eav_attribute WHERE attribute_code = ? AND entity_type_id = 4 LIMIT 1", [attrCode]);
  const attributeId = attr[0]?.attribute_id;
  if (!attributeId) return;
  const value = `${date} 00:00:00`;
  const [existing] = await conn.query<any[]>(
    "SELECT value_id FROM catalog_product_entity_datetime WHERE entity_id = ? AND attribute_id = ? AND store_id = 0 LIMIT 1",
    [productId, attributeId]);
  if (existing[0]) {
    await conn.query("UPDATE catalog_product_entity_datetime SET value = ? WHERE value_id = ?", [value, existing[0].value_id]);
  } else {
    await conn.query(
      "INSERT INTO catalog_product_entity_datetime (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (4, ?, 0, ?, ?)",
      [attributeId, productId, value]);
  }
}

export type CreateClassInput = Record<string, unknown>;

export async function createClass(actorId: number, input: CreateClassInput) {
  const sku = str(input.course_sku);
  if (!sku) throw new ClassError(400, "Course code is required.");
  if (!isEligibleCode(sku)) {
    throw new ClassError(422, `Classes can only be created for C-prefix (non-WSQ / unfunded) course codes. "${sku}" is not eligible.`);
  }
  const startDate = str(input.start_date);
  const endDate = str(input.end_date);
  if (!realDate(startDate)) throw new ClassError(400, "Start date must be a date (YYYY-MM-DD).");
  if (endDate && !realDate(endDate)) throw new ClassError(400, "End date must be a date (YYYY-MM-DD).");
  if (endDate && endDate < startDate) throw new ClassError(400, "End date cannot be before the start date.");
  const startTime = str(input.start_time);
  const endTime = str(input.end_time);
  if ((startTime && !TIME.test(startTime)) || (endTime && !TIME.test(endTime))) throw new ClassError(400, "Times must be HH:MM.");

  const fields = normalise(input, EDITABLE);

  const [product] = await q<{ entity_id: number }>("SELECT entity_id FROM catalog_product_entity WHERE sku = ? LIMIT 1", [sku]);
  if (!product) throw new ClassError(422, `No course found with code "${sku}".`);
  const productId = Number(product.entity_id);

  const [actor] = await q<{ email: string }>("SELECT email FROM admin_user WHERE user_id = ?", [actorId]);
  const createdBy = str(actor?.email).toLowerCase();

  let trainerId = Number(input.trainer_user_id) || 0;
  if (trainerId > 0) {
    const [ok] = await q(
      `SELECT u.user_id FROM admin_user u JOIN mmd_user_role_map r ON r.user_id = u.user_id AND r.role_code = 'trainer'
        WHERE u.is_active = 1 AND u.user_id = ? LIMIT 1`, [trainerId]);
    if (!ok) trainerId = 0;
  }

  const conn = await pool.getConnection();
  let runId: number;
  let classId: string;
  let trainerAdded = false;
  try {
    await conn.beginTransaction();
    const [maxRow] = await conn.query<any[]>(
      "SELECT COALESCE(MAX(CAST(SUBSTRING(class_id, 2) AS UNSIGNED)), 0) AS n FROM course_runs WHERE class_id LIKE 'C%'");
    classId = "C" + String(Number(maxRow[0].n) + 1).padStart(6, "0");
    try {
      const [res] = await conn.query<any>(
        `INSERT INTO course_runs (class_id, product_id, course_sku, reg_open_date, reg_close_date,
            course_start_date, course_end_date, course_start_time, course_end_time,
            venue_block, venue_street, venue_building, venue_floor, venue_unit, postal_code, room,
            wheelchair, mode_of_training, admin_email, virtual_link, vacancy, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
        [classId, productId, sku, fields.reg_open_date, fields.reg_close_date, startDate, endDate || null,
          startTime || null, endTime || null, fields.venue_block, fields.venue_street, fields.venue_building,
          fields.venue_floor, fields.venue_unit, fields.postal_code, fields.room, fields.wheelchair,
          fields.mode_of_training, fields.admin_email, fields.virtual_link, fields.vacancy, createdBy]);
      runId = Number(res.insertId);
    } catch (err: any) {
      if (err?.code === "ER_DUP_ENTRY") throw new ClassError(409, "Another class was created at the same moment. Please try again.");
      throw err;
    }

    if (trainerId > 0) {
      const [exists] = await conn.query<any[]>(
        "SELECT id FROM mmd_product_trainer WHERE product_id = ? AND user_id = ? LIMIT 1", [productId, trainerId]);
      if (!exists[0]) {
        const [sort] = await conn.query<any[]>(
          "SELECT COALESCE(MAX(sort_order), -1) + 1 AS n FROM mmd_product_trainer WHERE product_id = ?", [productId]);
        await conn.query("INSERT INTO mmd_product_trainer (product_id, user_id, sort_order) VALUES (?, ?, ?)",
          [productId, trainerId, sort[0].n]);
        trainerAdded = true;
      }
    }

    await writeProductDate(conn, productId, "news_from_date", startDate);
    if (endDate) await writeProductDate(conn, productId, "news_to_date", endDate);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  await markClassChanged(runId);
  return { runId, classId, trainerAdded, trainerRequested: Number(input.trainer_user_id) > 0 };
}

export async function updateClass(runId: number, input: Record<string, unknown>) {
  if (DATE_AND_TIME_KEYS.some((k) => k in input)) {
    throw new ClassError(400, "Class dates and times are not changed here yet. Change them in the PHP admin until that step is built.");
  }
  const [run] = await q<any>(
    `SELECT run_id, class_id, product_id, venue_block, venue_street, venue_building, venue_floor, venue_unit,
            postal_code, room, wheelchair, mode_of_training, admin_email, virtual_link, vacancy,
            DATE_FORMAT(reg_open_date, '%Y-%m-%d') AS reg_open_date, DATE_FORMAT(reg_close_date, '%Y-%m-%d') AS reg_close_date
       FROM course_runs WHERE run_id = ?`, [runId]);
  if (!run) throw new ClassError(404, "Class not found.");
  const sku = await courseSkuOf(Number(run.product_id));
  if (!sku) throw new ClassError(422, `Class ${run.class_id} points at a course that no longer exists, so it cannot be changed here.`);
  if (!isEligibleCode(sku)) {
    throw new ClassError(422, `Class ${run.class_id} belongs to course ${sku}, which is not a C-prefix course. WSQ classes are managed in the external system.`);
  }

  const submitted = normalise(input, EDITABLE.filter((k) => k in input));
  const changes: Record<string, string | number | null> = {};
  const labels: string[] = [];
  for (const [col, value] of Object.entries(submitted)) {
    const current = run[col] === null || run[col] === undefined ? "" : String(run[col]);
    const next = value === null ? "" : String(value);
    const same = current === next;
    if (!same) {
      changes[col] = value;
      labels.push(LABEL[col] ?? col);
    }
  }
  if (!labels.length) throw new ClassError(400, "No changes: the values already match this class.");

  const sets = Object.keys(changes).map((c) => `${c} = ?`).join(", ");
  await q(`UPDATE course_runs SET ${sets} WHERE run_id = ?`, [...Object.values(changes), runId]);
  await markClassChanged(runId);
  return { runId, classId: run.class_id as string, changed: labels };
}


/**
 * Staff assign a trainer to a class by hand (AgentApi Schedule assign_trainer, existing accounts only).
 * The trainer must be an active account with the trainer role. Creating a new trainer account stays in PHP.
 * The class-change hook then makes the calendar worker set the trainer as Meet co-host.
 */
export async function assignTrainer(runId: number, userId: number) {
  const [run] = await q<any>("SELECT run_id, class_id, product_id, trainer_user_id FROM course_runs WHERE run_id = ?", [runId]);
  if (!run) throw new ClassError(404, "Class not found.");
  const sku = await courseSkuOf(Number(run.product_id));
  if (!sku) throw new ClassError(422, `Class ${run.class_id} points at a course that no longer exists, so it cannot be changed here.`);
  if (!isEligibleCode(sku)) {
    throw new ClassError(422, `Class ${run.class_id} belongs to course ${sku}, which is not a C-prefix course. WSQ classes are managed in the external system.`);
  }
  const [trainer] = await q<{ name: string }>(
    `SELECT TRIM(CONCAT(COALESCE(u.firstname, ''), ' ', COALESCE(u.lastname, ''))) AS name
       FROM admin_user u JOIN mmd_user_role_map r ON r.user_id = u.user_id AND r.role_code = 'trainer'
      WHERE u.is_active = 1 AND u.user_id = ? LIMIT 1`, [userId]);
  if (!trainer) throw new ClassError(422, "That person is not an active trainer account. Create or enable the trainer first.");
  if (Number(run.trainer_user_id) === userId) throw new ClassError(400, `${run.class_id} already has this trainer.`);

  await q("UPDATE course_runs SET trainer_user_id = ? WHERE run_id = ?", [userId, runId]);
  await markClassChanged(runId);
  return { runId, classId: run.class_id as string, trainer: trainer.name.trim() };
}

/**
 * Staff add an existing storefront learner to a class (PHP Helper/Enrol::enrolLearner, for a learner who already has
 * a storefront account). A learner without an account is refused: creating an account and its dashboard login is
 * still done in PHP. Clears a per-course "removed" exclusion as the PHP add does, then marks the class.
 */
export async function addLearner(runId: number, input: { email?: unknown; name?: unknown }) {
  const email = str(input.email).toLowerCase();
  const name = str(input.name);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255) throw new ClassError(400, "Learner email must be an email address.");
  if (!name) throw new ClassError(400, "Learner name is required.");
  if (name.length > 255) throw new ClassError(400, "Learner name is too long (max 255).");

  const [run] = await q<any>("SELECT run_id, class_id, product_id FROM course_runs WHERE run_id = ?", [runId]);
  if (!run) throw new ClassError(404, "Class not found.");
  const sku = await courseSkuOf(Number(run.product_id));
  if (!sku) throw new ClassError(422, `Class ${run.class_id} points at a course that no longer exists, so it cannot be changed here.`);
  if (!isEligibleCode(sku)) {
    throw new ClassError(422, `Class ${run.class_id} belongs to course ${sku}, which is not a C-prefix course. WSQ classes are managed in the external system.`);
  }
  const [customer] = await q("SELECT entity_id FROM customer_entity WHERE LOWER(email) = ? LIMIT 1", [email]);
  if (!customer) throw new ClassError(422, `${email} has no storefront learner account yet. Create the account first (still done in PHP).`);

  const [already] = await q("SELECT enrolment_id FROM course_run_enrolments WHERE run_id = ? AND learner_email = ? LIMIT 1", [runId, email]);
  if (already) throw new ClassError(400, `${email} is already on ${run.class_id}.`);

  await q(
    "INSERT IGNORE INTO course_run_enrolments (product_id, run_id, learner_email, learner_name, created_at) VALUES (?, ?, ?, ?, NOW())",
    [run.product_id, runId, email, name],
  );
  await q("DELETE FROM course_learner_excludes WHERE product_id = ? AND learner_email = ?", [run.product_id, email]);
  await markClassChanged(runId);
  return { runId, classId: run.class_id as string, learner: email };
}
