// PostgreSQL port of the class writes (src/classWrites.ts): create, edit, assign a trainer, add a learner.
// The validation (normalise, isEligibleCode, the limits and labels) is the MySQL module's and is imported unchanged;
// only the SQL differs. Rules kept: C-prefix codes only, C###### ids from MAX + 1, the class-change marks.

import { pq, pqTx, type PgTx } from "../pgdb.js";
import { siteToday } from "../classes.js";
import {
  ClassError, TIME, LABEL, EDITABLE, DATE_AND_TIME_KEYS, addDays, realDate, normalise, isEligibleCode, str,
  type CreateClassInput,
} from "../classWrites.js";

/** The class-change hook (gcal pending, trainer invitation, late class mail), as markClassChanged in MySQL. */
export async function markClassChangedPg(runId: number, tx?: PgTx): Promise<void> {
  const run = tx ? tx.q.bind(tx) : pq;
  const today = siteToday();
  await run("UPDATE course_runs SET gcal_guests_hash = 'pending' WHERE run_id = ?", [runId]);
  await run(
    `UPDATE course_runs SET trainer_invite_due = 1
      WHERE run_id = ? AND (trainer_user_id IS NULL OR trainer_user_id = 0)
        AND (trainer_option_id IS NULL OR trainer_option_id = 0) AND invitation_paused = 0`,
    [runId],
  );
  await run(
    "UPDATE course_runs SET class_mail_due = 1 WHERE run_id = ? AND course_start_date >= ? AND course_start_date <= ?",
    [runId, today, addDays(today, 7)],
  );
}

async function courseSkuOfPg(productId: number): Promise<string | null> {
  const [row] = await pq<{ sku: string }>("SELECT sku FROM catalog_product_entity WHERE entity_id = ? LIMIT 1", [productId]);
  return row ? str(row.sku) : null;
}

/** Upsert the product's date attribute (news_from_date / news_to_date) that the dashboard buckets read. */
async function writeProductDatePg(tx: PgTx, productId: number, attrCode: string, date: string) {
  const [attr] = await tx.q<{ attribute_id: number }>(
    "SELECT attribute_id FROM eav_attribute WHERE attribute_code = ? AND entity_type_id = 4 LIMIT 1", [attrCode]);
  const attributeId = attr?.attribute_id;
  if (!attributeId) return;
  const value = `${date} 00:00:00`;
  const [existing] = await tx.q<{ value_id: number }>(
    "SELECT value_id FROM catalog_product_entity_datetime WHERE entity_id = ? AND attribute_id = ? AND store_id = 0 LIMIT 1",
    [productId, attributeId]);
  if (existing) {
    await tx.q("UPDATE catalog_product_entity_datetime SET value = ? WHERE value_id = ?", [value, existing.value_id]);
  } else {
    await tx.q(
      "INSERT INTO catalog_product_entity_datetime (entity_type_id, attribute_id, store_id, entity_id, value) VALUES (4, ?, 0, ?, ?)",
      [attributeId, productId, value]);
  }
}

export async function createClassPg(actorId: number, input: CreateClassInput) {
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

  const [product] = await pq<{ entity_id: number }>("SELECT entity_id FROM catalog_product_entity WHERE sku = ? LIMIT 1", [sku]);
  if (!product) throw new ClassError(422, `No course found with code "${sku}".`);
  const productId = Number(product.entity_id);

  const [actor] = await pq<{ email: string }>("SELECT email FROM admin_user WHERE user_id = ?", [actorId]);
  const createdBy = str(actor?.email).toLowerCase();

  let trainerId = Number(input.trainer_user_id) || 0;
  if (trainerId > 0) {
    const [ok] = await pq(
      `SELECT u.user_id FROM admin_user u JOIN mmd_user_role_map r ON r.user_id = u.user_id AND r.role_code = 'trainer'
        WHERE u.is_active = 1 AND u.user_id = ? LIMIT 1`, [trainerId]);
    if (!ok) trainerId = 0;
  }

  let runId: number;
  let classId: string;
  let trainerAdded = false;
  try {
    ({ runId, classId, trainerAdded } = await pqTx(async (tx) => {
      // C###### from the highest existing C-number + 1 (only well-formed ids count, so a stray id cannot break the cast)
      const [maxRow] = await tx.q<{ n: number }>(
        "SELECT COALESCE(MAX(CAST(SUBSTRING(class_id FROM 2) AS BIGINT)), 0) AS n FROM course_runs WHERE class_id ~ '^C[0-9]+$'");
      const newClassId = "C" + String(Number(maxRow.n) + 1).padStart(6, "0");
      const [res] = await tx.q<{ run_id: number }>(
        `INSERT INTO course_runs (class_id, product_id, course_sku, reg_open_date, reg_close_date,
            course_start_date, course_end_date, course_start_time, course_end_time,
            venue_block, venue_street, venue_building, venue_floor, venue_unit, postal_code, room,
            wheelchair, mode_of_training, admin_email, virtual_link, vacancy, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
         RETURNING run_id`,
        [newClassId, productId, sku, fields.reg_open_date, fields.reg_close_date, startDate, endDate || null,
          startTime || null, endTime || null, fields.venue_block, fields.venue_street, fields.venue_building,
          fields.venue_floor, fields.venue_unit, fields.postal_code, fields.room, fields.wheelchair,
          fields.mode_of_training, fields.admin_email, fields.virtual_link, fields.vacancy, createdBy]);

      let added = false;
      if (trainerId > 0) {
        const [exists] = await tx.q("SELECT id FROM mmd_product_trainer WHERE product_id = ? AND user_id = ? LIMIT 1", [productId, trainerId]);
        if (!exists) {
          const [sort] = await tx.q<{ n: number }>(
            "SELECT COALESCE(MAX(sort_order), -1) + 1 AS n FROM mmd_product_trainer WHERE product_id = ?", [productId]);
          await tx.q("INSERT INTO mmd_product_trainer (product_id, user_id, sort_order) VALUES (?, ?, ?)",
            [productId, trainerId, sort.n]);
          added = true;
        }
      }

      await writeProductDatePg(tx, productId, "news_from_date", startDate);
      if (endDate) await writeProductDatePg(tx, productId, "news_to_date", endDate);
      return { runId: Number(res.run_id), classId: newClassId, trainerAdded: added };
    }));
  } catch (err: any) {
    // 23505 = unique_violation (course_runs_uk_class_id: another class took the same number at the same moment)
    if (err?.code === "23505") throw new ClassError(409, "Another class was created at the same moment. Please try again.");
    throw err;
  }

  await markClassChangedPg(runId);
  return { runId, classId, trainerAdded, trainerRequested: Number(input.trainer_user_id) > 0 };
}

export async function updateClassPg(runId: number, input: Record<string, unknown>) {
  if (DATE_AND_TIME_KEYS.some((k) => k in input)) {
    throw new ClassError(400, "Class dates and times are not changed here yet. Change them in the PHP admin until that step is built.");
  }
  const [run] = await pq<any>(
    `SELECT run_id, class_id, product_id, venue_block, venue_street, venue_building, venue_floor, venue_unit,
            postal_code, room, wheelchair, mode_of_training, admin_email, virtual_link, vacancy,
            to_char(reg_open_date, 'YYYY-MM-DD') AS reg_open_date, to_char(reg_close_date, 'YYYY-MM-DD') AS reg_close_date
       FROM course_runs WHERE run_id = ?`, [runId]);
  if (!run) throw new ClassError(404, "Class not found.");
  const sku = await courseSkuOfPg(Number(run.product_id));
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
    if (current !== next) {
      changes[col] = value;
      labels.push(LABEL[col] ?? col);
    }
  }
  if (!labels.length) throw new ClassError(400, "No changes: the values already match this class.");

  // Column names come from the fixed EDITABLE list (normalise), never from the request
  const sets = Object.keys(changes).map((c) => `${c} = ?`).join(", ");
  await pq(`UPDATE course_runs SET ${sets} WHERE run_id = ?`, [...Object.values(changes), runId]);
  await markClassChangedPg(runId);
  return { runId, classId: run.class_id as string, changed: labels };
}

/** Staff assign an active trainer account to a class by hand (existing accounts only). */
export async function assignTrainerPg(runId: number, userId: number) {
  const [run] = await pq<any>("SELECT run_id, class_id, product_id, trainer_user_id FROM course_runs WHERE run_id = ?", [runId]);
  if (!run) throw new ClassError(404, "Class not found.");
  const sku = await courseSkuOfPg(Number(run.product_id));
  if (!sku) throw new ClassError(422, `Class ${run.class_id} points at a course that no longer exists, so it cannot be changed here.`);
  if (!isEligibleCode(sku)) {
    throw new ClassError(422, `Class ${run.class_id} belongs to course ${sku}, which is not a C-prefix course. WSQ classes are managed in the external system.`);
  }
  const [trainer] = await pq<{ name: string }>(
    `SELECT TRIM(COALESCE(u.firstname, '') || ' ' || COALESCE(u.lastname, '')) AS name
       FROM admin_user u JOIN mmd_user_role_map r ON r.user_id = u.user_id AND r.role_code = 'trainer'
      WHERE u.is_active = 1 AND u.user_id = ? LIMIT 1`, [userId]);
  if (!trainer) throw new ClassError(422, "That person is not an active trainer account. Create or enable the trainer first.");
  if (Number(run.trainer_user_id) === userId) throw new ClassError(400, `${run.class_id} already has this trainer.`);

  await pq("UPDATE course_runs SET trainer_user_id = ? WHERE run_id = ?", [userId, runId]);
  await markClassChangedPg(runId);
  return { runId, classId: run.class_id as string, trainer: trainer.name.trim() };
}

/** Staff add an existing storefront learner to a class. A learner without an account is refused, as in MySQL. */
export async function addLearnerPg(runId: number, input: { email?: unknown; name?: unknown }) {
  const email = str(input.email).toLowerCase();
  const name = str(input.name);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255) throw new ClassError(400, "Learner email must be an email address.");
  if (!name) throw new ClassError(400, "Learner name is required.");
  if (name.length > 255) throw new ClassError(400, "Learner name is too long (max 255).");

  const [run] = await pq<any>("SELECT run_id, class_id, product_id FROM course_runs WHERE run_id = ?", [runId]);
  if (!run) throw new ClassError(404, "Class not found.");
  const sku = await courseSkuOfPg(Number(run.product_id));
  if (!sku) throw new ClassError(422, `Class ${run.class_id} points at a course that no longer exists, so it cannot be changed here.`);
  if (!isEligibleCode(sku)) {
    throw new ClassError(422, `Class ${run.class_id} belongs to course ${sku}, which is not a C-prefix course. WSQ classes are managed in the external system.`);
  }
  const [customer] = await pq("SELECT entity_id FROM customer_entity WHERE LOWER(email) = ? LIMIT 1", [email]);
  if (!customer) throw new ClassError(422, `${email} has no storefront learner account yet. Create the account first (still done in PHP).`);

  const [already] = await pq("SELECT enrolment_id FROM course_run_enrolments WHERE run_id = ? AND learner_email = ? LIMIT 1", [runId, email]);
  if (already) throw new ClassError(400, `${email} is already on ${run.class_id}.`);

  await pq(
    `INSERT INTO course_run_enrolments (product_id, run_id, learner_email, learner_name, created_at)
     VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP) ON CONFLICT DO NOTHING`,
    [run.product_id, runId, email, name],
  );
  await pq("DELETE FROM course_learner_excludes WHERE product_id = ? AND learner_email = ?", [run.product_id, email]);
  await markClassChangedPg(runId);
  return { runId, classId: run.class_id as string, learner: email };
}


