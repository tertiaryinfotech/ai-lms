import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { escapeHtml } from "./emailTemplate.js";
import { q } from "./db.js";
import { classTemplate, emailPattern, failure, field, fill, positiveId, STORE_ID, success, transaction } from "./adminClassData.js";

const template = classTemplate("create");
const trainerName = "COALESCE(NULLIF(TRIM(CONCAT_WS(' ', u.firstname, u.lastname)), ''), u.email)";

export async function createClassHtml(today: string) {
  const [courses, trainers] = await Promise.all([
    q<{ sku: string; name: string }>(`SELECT p.sku, n.value name FROM catalog_product_entity p
      JOIN core_store st ON st.store_id = ?
      JOIN catalog_product_website pw ON pw.product_id = p.entity_id AND pw.website_id = st.website_id
      JOIN catalog_product_entity_varchar n ON n.entity_id = p.entity_id AND n.store_id = 0
        AND n.attribute_id = (SELECT attribute_id FROM eav_attribute WHERE entity_type_id = 4 AND attribute_code = 'name')
      JOIN catalog_product_entity_int s ON s.entity_id = p.entity_id AND s.store_id = 0 AND s.value = 1
        AND s.attribute_id = (SELECT attribute_id FROM eav_attribute WHERE entity_type_id = 4 AND attribute_code = 'status')
      WHERE n.value <> '' ORDER BY n.value LIMIT 3000`, [STORE_ID]),
    q<{ id: number; name: string; email: string }>(`SELECT u.user_id id, ${trainerName} name, u.email
      FROM admin_user u JOIN mmd_user_role_map r ON r.user_id = u.user_id AND r.role_code = 'trainer'
      WHERE u.is_active = 1 AND u.email <> '' ORDER BY name`),
  ]);
  return fill(template, {
    TODAY: today,
    COURSES: courses.map((c) => `<option value="${escapeHtml(c.sku)}">${escapeHtml(c.sku)} — ${escapeHtml(c.name)}</option>`).join(""),
    TRAINERS: trainers.map((t) => `<option value="${escapeHtml(t.name)} (${escapeHtml(t.email)})" data-id="${t.id}"></option>`).join(""),
  });
}

const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value)
  && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const validTime = (value: string) => /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value);

export async function createClass(body: Record<string, unknown>, email: string) {
  const get = (name: string) => field(body, name);
  const sku = get("course_sku");
  if (!/^C[0-9]/i.test(sku)) return failure('Classes can only be created for C-prefix (non-WSQ / unfunded) course codes — "' + sku + '" is not eligible.');
  const start = get("start_date"), end = get("end_date"), startTime = get("start_time"), endTime = get("end_time");
  const regOpen = get("reg_open_date"), regClose = get("reg_close_date");
  const mode = Number(get("mode_of_training")), vacancy = get("vacancy");
  const adminEmail = get("admin_email"), virtualLink = get("virtual_link");
  if (!validDate(start) || !validDate(end) || end < start || !validTime(startTime) || !validTime(endTime)) return failure("Enter valid course dates and times.");
  if ((regOpen && !validDate(regOpen)) || (regClose && !validDate(regClose)) || (regOpen && regClose && regOpen > regClose)) {
    return failure("Enter valid registration dates.");
  }
  if (![1, 2, 3, 4].includes(mode) || !["A", "L", "F"].includes(vacancy)) return failure("Select a training mode and vacancy.");
  if (adminEmail && !emailPattern.test(adminEmail)) return failure("Enter a valid course admin email.");
  if (virtualLink && !/^https?:\/\/[^\s/]+\S*$/i.test(virtualLink)) return failure("Enter a valid virtual class link.");

  // Port of nextClassId(). The PHP Create Class flow uses the existing C###### namespace.
  // Retry a colliding ID if another class writer takes the same suffix first.
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await transaction(async (conn) => {
        const [products] = await conn.query<RowDataPacket[]>(`SELECT p.entity_id, p.sku FROM catalog_product_entity p
          JOIN core_store st ON st.store_id = ? AND st.code = 'singapore'
          JOIN catalog_product_website pw ON pw.product_id = p.entity_id AND pw.website_id = st.website_id
          WHERE p.sku = ? FOR UPDATE`, [STORE_ID, sku]);
        const product = products[0];
        if (!product) return failure('No course found with SKU "' + sku + '"');
        const [duplicate] = await conn.query<RowDataPacket[]>("SELECT class_id FROM course_runs WHERE product_id = ? AND course_start_date = ? LIMIT 1", [product.entity_id, start]);
        if (duplicate.length) return failure("A class already exists for this course and start date: " + duplicate[0].class_id);
        const [[suffix]] = await conn.query<RowDataPacket[]>(`SELECT COALESCE(MAX(CAST(SUBSTRING(class_id, 2) AS UNSIGNED)), 0) + 1 AS next
          FROM course_runs WHERE class_id REGEXP '^C[0-9]+$'`);
        const classId = "C" + String(suffix.next).padStart(6, "0");
        const [inserted] = await conn.query<ResultSetHeader>("INSERT INTO course_runs SET ?", {
          class_id: classId, product_id: product.entity_id, course_sku: product.sku,
          reg_open_date: regOpen || null, reg_close_date: regClose || null,
          course_start_date: start, course_end_date: end, course_start_time: startTime, course_end_time: endTime,
          venue_block: get("venue_block"), venue_street: get("venue_street"), venue_building: get("venue_building"),
          venue_floor: get("venue_floor"), venue_unit: get("venue_unit"), postal_code: get("postal_code"), room: get("room"),
          wheelchair: Number(get("wheelchair") === "Yes"), mode_of_training: mode,
          admin_email: adminEmail, virtual_link: virtualLink || null, vacancy, created_by: email.toLowerCase(),
        });
        const [[trainer]] = await conn.query<RowDataPacket[]>(`SELECT u.user_id FROM admin_user u JOIN mmd_user_role_map r
          ON r.user_id = u.user_id AND r.role_code = 'trainer' WHERE u.user_id = ? AND u.is_active = 1`, [positiveId(body.trainer_user_id)]);
        if (trainer) await conn.query(`INSERT INTO mmd_product_trainer (product_id, user_id, sort_order)
          SELECT ?, ?, COALESCE(MAX(sort_order), -1) + 1 FROM mmd_product_trainer WHERE product_id = ?
          ON DUPLICATE KEY UPDATE user_id = VALUES(user_id)`, [product.entity_id, trainer.user_id, product.entity_id]);
        await conn.query(`INSERT INTO catalog_product_entity_datetime (entity_type_id, attribute_id, store_id, entity_id, value)
          SELECT 4, attribute_id, 0, ?, CASE attribute_code WHEN 'news_from_date' THEN ? ELSE ? END
            FROM eav_attribute WHERE entity_type_id = 4 AND attribute_code IN ('news_from_date','news_to_date')
          ON DUPLICATE KEY UPDATE value = VALUES(value)`, [product.entity_id, start + " 00:00:00", end + " 00:00:00"]);
        return {
          ...success(trainer ? "Class scheduled. The trainer was added to this course's candidate list — send them an invitation from Assign Trainer to confirm them." : "Class scheduled."),
          run_id: inserted.insertId, class_id: classId, product_id: product.entity_id,
        };
      });
    } catch (error) {
      if (!["ER_DUP_ENTRY", "ER_LOCK_DEADLOCK"].includes((error as { code?: string }).code ?? "") || attempt === 3) throw error;
    }
  }
  return failure("Class could not be scheduled.");
}

