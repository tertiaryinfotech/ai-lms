// PostgreSQL port of src/classes.ts (list, detail) and src/adminDashboard.ts. Same rules and the same output
// shape; only the SQL differs: DATE_FORMAT -> to_char, LIKE -> ILIKE (MySQL's LIKE ignores case, PostgreSQL's
// does not), SUM over booleans -> CASE. The pure helpers (bucket title, site date, class status, handover
// flags) are shared with the MySQL module, so the two cannot drift on the rules.

import { pq } from "../pgdb.js";
import {
  BUCKETS, CLASS_PAGE_SIZE, bucketTitle, classStatus, handoverFlags, siteToday,
  type Bucket, type ClassDetail, type ClassList, type ClassRow,
} from "../classes.js";

export { BUCKETS, CLASS_PAGE_SIZE, siteToday };
export type { Bucket, ClassDetail, ClassList, ClassRow };

// Same join as HANDOVER_JOIN in classes.ts (a correlated MIN is valid in both dialects).
const HANDOVER_JOIN = `LEFT JOIN mmd_tms_run_link tl
         ON tl.link_id = (SELECT MIN(l.link_id) FROM mmd_tms_run_link l WHERE l.run_id = cr.run_id)`;

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`);

let nameAttributeId: number | null = null;
/** EAV attribute id of the product name (0 when the attribute is missing from this database). */
async function productNameAttributeId(): Promise<number> {
  if (nameAttributeId !== null) return nameAttributeId;
  const rows = await pq<{ attribute_id: number }>(
    `SELECT a.attribute_id FROM eav_attribute a
       JOIN eav_entity_type t ON t.entity_type_id = a.entity_type_id
      WHERE t.entity_type_code = 'catalog_product' AND a.attribute_code = 'name'`,
  );
  if (!rows[0]) return 0;
  nameAttributeId = Number(rows[0].attribute_id);
  return nameAttributeId;
}

function bucketSql(bucket: Bucket, today: string): { sql: string; params: string[] } {
  switch (bucket) {
    case "ongoing":
      return { sql: "cr.course_start_date <= ? AND (cr.course_end_date IS NULL OR cr.course_end_date >= ?)", params: [today, today] };
    case "upcoming":
      return { sql: "cr.course_start_date > ?", params: [today] };
    case "completed":
      return { sql: "cr.course_end_date < ?", params: [today] };
    default:
      return { sql: "1 = 1", params: [] };
  }
}

const ORDER: Record<Bucket, string> = {
  all: "cr.course_start_date DESC, cr.course_start_time DESC, cr.run_id DESC",
  ongoing: "cr.course_start_date ASC, cr.course_start_time ASC, cr.run_id ASC",
  upcoming: "cr.course_start_date ASC, cr.course_start_time ASC, cr.run_id ASC",
  completed: "cr.course_end_date DESC, cr.course_start_date DESC, cr.run_id DESC",
};

const FROM = `
  FROM course_runs cr
  LEFT JOIN catalog_product_entity pe ON pe.entity_id = cr.product_id
  LEFT JOIN catalog_product_entity_varchar pn
         ON pn.entity_id = cr.product_id AND pn.attribute_id = ? AND pn.store_id = 0
  LEFT JOIN (SELECT run_id, COUNT(*) AS enrolled FROM course_run_enrolments GROUP BY run_id) en
         ON en.run_id = cr.run_id
  LEFT JOIN (
        SELECT i.run_id, i.status, i.trainer_name
          FROM course_run_trainer_invitations i
          JOIN (SELECT run_id, MAX(id) AS max_id FROM course_run_trainer_invitations GROUP BY run_id) latest
            ON latest.max_id = i.id
       ) inv ON inv.run_id = cr.run_id
  LEFT JOIN admin_user tu ON tu.user_id = cr.trainer_user_id
  ${HANDOVER_JOIN}`;

export async function listClasses(bucket: Bucket, opts: { q?: string; page?: number; trainerUserId?: number; learnerEmail?: string }): Promise<ClassList> {
  const today = siteToday();
  const scope = bucketSql(bucket, today);
  const term = (opts.q ?? "").trim();
  const search = term
    ? { sql: " AND (cr.class_id ILIKE ? OR cr.course_sku ILIKE ? OR pn.value ILIKE ?)", params: Array(3).fill(`%${escapeLike(term)}%`) }
    : { sql: "", params: [] as string[] };
  // A trainer's own list: only classes whose trainer account is this user.
  const mine = opts.trainerUserId
    ? { sql: " AND cr.trainer_user_id = ?", params: [opts.trainerUserId] as (number | string)[] }
    : opts.learnerEmail
      ? { sql: " AND EXISTS (SELECT 1 FROM course_run_enrolments le WHERE le.run_id = cr.run_id AND LOWER(TRIM(le.learner_email)) = ?)", params: [opts.learnerEmail.trim().toLowerCase()] as (number | string)[] }
      : { sql: "", params: [] as (number | string)[] };
  const where = `WHERE cr.course_start_date IS NOT NULL AND ${scope.sql}${search.sql}${mine.sql}`;
  const nameId = await productNameAttributeId();

  const [countRow] = await pq<{ n: number }>(
    `SELECT COUNT(*) AS n ${FROM} ${where}`,
    [nameId, ...scope.params, ...search.params, ...mine.params],
  );
  const total = Number(countRow?.n ?? 0);
  const pages = total > 0 ? Math.ceil(total / CLASS_PAGE_SIZE) : 1;
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1) || 1), pages);

  const rows = await pq<any>(
    `SELECT cr.run_id, cr.class_id, cr.product_id,
            COALESCE(NULLIF(TRIM(pe.sku), ''), cr.course_sku) AS course_sku,
            to_char(cr.course_start_date, 'YYYY-MM-DD') AS start_date,
            to_char(cr.course_end_date, 'YYYY-MM-DD') AS end_date,
            cr.course_start_time AS start_time, cr.course_end_time AS end_time,
            cr.trainer_user_id, cr.trainer_option_id, cr.created_by, cr.invitation_paused,
            COALESCE(pn.value, '(deleted product)') AS course_title,
            COALESCE(en.enrolled, 0) AS enrolled,
            inv.status AS inv_status, inv.trainer_name AS inv_trainer_name,
            tl.active AS link_active, tl.result_json AS link_result,
            TRIM(CONCAT(COALESCE(tu.firstname, ''), ' ', COALESCE(tu.lastname, ''))) AS trainer_name
       ${FROM} ${where}
      ORDER BY ${ORDER[bucket]}
      LIMIT ? OFFSET ?`,
    [nameId, ...scope.params, ...search.params, ...mine.params, CLASS_PAGE_SIZE, (page - 1) * CLASS_PAGE_SIZE],
  );

  return {
    bucket,
    title: bucketTitle(bucket),
    q: term,
    page,
    pages,
    total,
    rows: rows.map((r) => {
      const learners = Number(r.enrolled);
      const handover = handoverFlags(r.link_active, r.link_result);
      const hasTrainer = Number(r.trainer_user_id) > 0 || Number(r.trainer_option_id) > 0 || handover.linkTrainers;
      return {
        runId: Number(r.run_id),
        classId: r.class_id,
        courseCode: r.course_sku,
        courseTitle: r.course_title,
        startDate: r.start_date,
        endDate: r.end_date,
        startTime: r.start_time,
        endTime: r.end_time,
        trainer: r.trainer_name?.trim() ? r.trainer_name.trim() : null,
        invitation: r.inv_status ? { status: r.inv_status, trainerName: r.inv_trainer_name ?? "" } : null,
        learners,
        status: classStatus(hasTrainer, learners, r.start_date, today, handover.tmsCancelled),
        createdBy: r.created_by || null,
        invitationPaused: Boolean(r.invitation_paused),
      };
    }),
  };
}

export async function classDetail(runId: number): Promise<ClassDetail | null> {
  const today = siteToday();
  const nameId = await productNameAttributeId();
  const [run] = await pq<any>(
    `SELECT cr.run_id, cr.class_id, cr.product_id, cr.trainer_user_id, cr.trainer_option_id,
            COALESCE(NULLIF(TRIM(pe.sku), ''), cr.course_sku) AS course_sku,
            COALESCE(pn.value, '(deleted product)') AS course_title,
            to_char(cr.course_start_date, 'YYYY-MM-DD') AS start_date,
            to_char(cr.course_end_date, 'YYYY-MM-DD') AS end_date,
            cr.course_start_time AS start_time, cr.course_end_time AS end_time,
            cr.num_sessions, to_char(cr.reg_open_date, 'YYYY-MM-DD') AS reg_open_date,
            to_char(cr.reg_close_date, 'YYYY-MM-DD') AS reg_close_date,
            cr.mode_of_training, cr.venue_block, cr.venue_street, cr.venue_building, cr.venue_floor,
            cr.venue_unit, cr.postal_code, cr.room, cr.virtual_link, cr.whatsapp_group_link, cr.vacancy,
            cr.wheelchair, cr.admin_email,
            TRIM(CONCAT(COALESCE(tu.firstname, ''), ' ', COALESCE(tu.lastname, ''))) AS trainer_name,
            tu.email AS trainer_email, tu.tel AS trainer_tel,
            tl.active AS link_active, tl.result_json AS link_result
       FROM course_runs cr
       LEFT JOIN catalog_product_entity pe ON pe.entity_id = cr.product_id
       LEFT JOIN catalog_product_entity_varchar pn
              ON pn.entity_id = cr.product_id AND pn.attribute_id = ? AND pn.store_id = 0
       LEFT JOIN admin_user tu ON tu.user_id = cr.trainer_user_id
       ${HANDOVER_JOIN}
      WHERE cr.run_id = ?`,
    [nameId, runId],
  );
  if (!run) return null;

  // Roster: name, email and the date added only (NRIC and phone are not shown here).
  const learners = await pq<any>(
    `SELECT learner_name, learner_email, to_char(created_at, 'YYYY-MM-DD HH24:MI') AS added_at
       FROM course_run_enrolments WHERE run_id = ? ORDER BY learner_name, learner_email`,
    [runId],
  );
  const invitations = await pq<any>(
    `SELECT trainer_name, trainer_email, status,
            to_char(sent_at, 'YYYY-MM-DD HH24:MI') AS sent_at,
            to_char(responded_at, 'YYYY-MM-DD HH24:MI') AS responded_at
       FROM course_run_trainer_invitations WHERE run_id = ? ORDER BY id DESC`,
    [runId],
  );

  const trainerName = String(run.trainer_name ?? "").trim();
  const handover = handoverFlags(run.link_active, run.link_result);
  const hasTrainer = Number(run.trainer_user_id) > 0 || Number(run.trainer_option_id) > 0 || handover.linkTrainers;
  return {
    run: {
      runId: Number(run.run_id),
      classId: run.class_id,
      courseCode: run.course_sku,
      courseTitle: run.course_title,
      productId: Number(run.product_id),
      startDate: run.start_date,
      endDate: run.end_date,
      startTime: run.start_time,
      endTime: run.end_time,
      numSessions: run.num_sessions == null ? null : Number(run.num_sessions),
      regOpenDate: run.reg_open_date,
      regCloseDate: run.reg_close_date,
      modeOfTraining: Number(run.mode_of_training),
      venue: [run.venue_block, run.venue_street, run.venue_building, run.venue_floor, run.venue_unit, run.postal_code]
        .filter((part) => part && String(part).trim()).join(", "),
      room: run.room ?? "",
      postalCode: run.postal_code ?? "",
      virtualLink: run.virtual_link ?? "",
      whatsappGroupLink: run.whatsapp_group_link ?? "",
      vacancy: run.vacancy,
      venueBlock: run.venue_block ?? "",
      venueStreet: run.venue_street ?? "",
      venueBuilding: run.venue_building ?? "",
      venueFloor: run.venue_floor ?? "",
      venueUnit: run.venue_unit ?? "",
      wheelchair: Boolean(run.wheelchair),
      adminEmail: run.admin_email ?? "",
      status: classStatus(hasTrainer, learners.length, run.start_date, today, handover.tmsCancelled),
    },
    trainer: trainerName || run.trainer_email
      ? { name: trainerName, email: run.trainer_email ?? "", tel: run.trainer_tel ?? "" }
      : null,
    learners: learners.map((l) => ({ name: l.learner_name ?? "", email: l.learner_email, addedAt: l.added_at })),
    invitations: invitations.map((i) => ({
      trainerName: i.trainer_name, trainerEmail: i.trainer_email, status: i.status,
      sentAt: i.sent_at, respondedAt: i.responded_at,
    })),
  };
}

export async function adminDashboard(): Promise<{
  today: string; ongoing: number; upcoming: number; completed: number; learnersOngoing: number;
}> {
  const today = siteToday();
  const [counts] = await pq<{ ongoing: number | null; upcoming: number | null; completed: number | null }>(
    `SELECT
       SUM(CASE WHEN cr.course_start_date <= ? AND (cr.course_end_date IS NULL OR cr.course_end_date >= ?) THEN 1 ELSE 0 END) AS ongoing,
       SUM(CASE WHEN cr.course_start_date > ? THEN 1 ELSE 0 END) AS upcoming,
       SUM(CASE WHEN cr.course_end_date < ? THEN 1 ELSE 0 END) AS completed
       FROM course_runs cr
      WHERE cr.course_start_date IS NOT NULL`,
    [today, today, today, today],
  );
  const [learners] = await pq<{ n: number }>(
    `SELECT COUNT(*) AS n
       FROM course_run_enrolments e
       JOIN course_runs cr ON cr.run_id = e.run_id
      WHERE cr.course_start_date IS NOT NULL
        AND cr.course_start_date <= ? AND (cr.course_end_date IS NULL OR cr.course_end_date >= ?)`,
    [today, today],
  );
  return {
    today,
    ongoing: Number(counts?.ongoing ?? 0),
    upcoming: Number(counts?.upcoming ?? 0),
    completed: Number(counts?.completed ?? 0),
    learnersOngoing: Number(learners?.n ?? 0),
  };
}

export { bucketTitle };
