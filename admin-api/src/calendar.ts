// Calendars: Admin, Trainer and Learner (PHP RoleManager Model/ClassCalendar::build and _rows). Rules kept from PHP:
//  - C-prefix classes only, overlapping the requested range, with at least one learner registered
//  - admin: every class; trainer: classes whose trainer is the signed-in trainer; learner: classes the
//    signed-in learner is registered on. Trainer and learner views only show classes that have a trainer.
//  - trainer match: the trainer account, else a legacy courses_trainers email match, else the trainer's full
//    name (the account's name, or the option text when there is no account)  (Attendance _filterToTrainer)
//  - status by the shared classStatus rule (a TMS-cancelled handover link counts as Cancelled).
//    Admin sees Confirmed and Cancelled, and Pending only before the start. Trainer sees Confirmed and Cancelled.
//    Learner sees Confirmed only.
//  - one chip per class day in the range, at the class times. The TMS handover sessions (mmd_tms_run_link
//    sessions_json) set the days when the class has them; otherwise every day from start to end.
//  - Online for live-online classes, otherwise the room and venue address; the Meet link is the class link or the
//    course's Google Meet link
//  - public holidays of the site's country (holidays.ts)
// Not ported: the calendar-run-sync link that PHP reads before the handover link (calendarRunSync).

import { q } from "./db.js";
import { classStatus, handoverFlags, HANDOVER_JOIN, siteToday, type ClassState } from "./classes.js";
import { HOLIDAYS, type Holiday } from "./holidays.js";

const MAX_RANGE_DAYS = 62;
const MODE_LABELS: Record<number, string> = { 1: "Classroom", 2: "Live Online", 3: "Hybrid" };
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export type CalendarMode = "admin" | "trainer" | "learner";
export type Viewer = { mode: CalendarMode; userId: number; email: string };

export type CalendarClass = {
  runId: number; classId: string; title: string; sku: string; dates: string; mode: string; venue: string;
  trainer: string | null; status: ClassState; enrolled: number; startTime: string | null; endTime: string | null;
  meet: string;
  dayCount: number; // every day of the class, not only those in the range
};
export type CalendarDay = { runId: number; date: string; start: string | null; end: string | null; dayNumber: number };
export type CalendarResult = { start: string; end: string; classes: CalendarClass[]; days: CalendarDay[]; holidays: Holiday[] };

export class CalendarError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);
const hm = (t: string | null) => (t ? String(t).slice(0, 5) : null);

/** The handover sessions of a class, as [date, start, end]; empty when the TMS has none. */
function handoverSessions(sessionsJson: unknown): { date: string; start: string | null; end: string | null }[] {
  let parsed: unknown = [];
  try {
    parsed = typeof sessionsJson === "string" && sessionsJson !== "" ? JSON.parse(sessionsJson) : [];
  } catch {
    parsed = [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter((s: any) => s && typeof s.date === "string" && s.date !== "")
    .map((s: any) => ({ date: String(s.date).slice(0, 10), start: hm(s.start_time ?? null), end: hm(s.end_time ?? null) }))
    .sort((a, b) => `${a.date}${a.start ?? ""}`.localeCompare(`${b.date}${b.start ?? ""}`));
}

/** The calendar's reads for one database: the query runner and the class-rows SQL. calendarFor takes one; MySQL is the default. */
export type CalendarDialect = {
  query: <T = any>(sql: string, params: unknown[]) => Promise<T[]>;
  /** The class rows for the viewer's scope (an SQL fragment built by calendarFor). */
  classRowsSql: (scope: string) => string;
};

export const mysqlCalendarDialect: CalendarDialect = {
  query: (sql, params) => q(sql, params),
  classRowsSql: (scope) => `SELECT cr.run_id, cr.class_id, cr.product_id,
            COALESCE(NULLIF(TRIM(pe.sku), ''), cr.course_sku) AS course_sku,
            DATE_FORMAT(cr.course_start_date, '%Y-%m-%d') AS start_date,
            DATE_FORMAT(cr.course_end_date, '%Y-%m-%d') AS end_date,
            cr.course_start_time, cr.course_end_time, cr.trainer_user_id, cr.trainer_option_id,
            cr.mode_of_training, cr.room, cr.virtual_link, cr.venue_block, cr.venue_street, cr.venue_building,
            cr.venue_floor, cr.venue_unit, cr.postal_code,
            (SELECT cw.google_meet_url FROM course_courseware cw WHERE cw.product_id = cr.product_id LIMIT 1) AS google_meet_url,
            COALESCE(pn.value, '(deleted product)') AS course_title,
            COALESCE(en.enrolled, 0) AS enrolled,
            COALESCE(NULLIF(TRIM(CONCAT(COALESCE(tu.firstname, ''), ' ', COALESCE(tu.lastname, ''))), ''), tov.value, '') AS trainer_name,
            tl.active AS link_active, tl.result_json AS link_result, tl.sessions_json AS link_sessions
       FROM course_runs cr
       LEFT JOIN catalog_product_entity pe ON pe.entity_id = cr.product_id
       LEFT JOIN catalog_product_entity_varchar pn
              ON pn.entity_id = cr.product_id AND pn.store_id = 0
             AND pn.attribute_id = (SELECT a.attribute_id FROM eav_attribute a
                                      JOIN eav_entity_type t ON t.entity_type_id = a.entity_type_id
                                     WHERE t.entity_type_code = 'catalog_product' AND a.attribute_code = 'name' LIMIT 1)
       LEFT JOIN (SELECT run_id, COUNT(*) AS enrolled FROM course_run_enrolments GROUP BY run_id) en ON en.run_id = cr.run_id
       LEFT JOIN admin_user tu ON tu.user_id = cr.trainer_user_id
       LEFT JOIN eav_attribute_option_value tov ON tov.option_id = cr.trainer_option_id AND tov.store_id = 0
       ${HANDOVER_JOIN}
      WHERE cr.course_start_date IS NOT NULL
        AND cr.course_start_date <= ?
        AND COALESCE(cr.course_end_date, cr.course_start_date) >= ?
        AND COALESCE(NULLIF(TRIM(pe.sku), ''), cr.course_sku) REGEXP '^C[0-9]'
        ${scope}
      ORDER BY cr.course_start_date ASC, cr.course_start_time ASC`,
};

export async function calendarFor(viewer: Viewer, start: string, end: string, dialect: CalendarDialect = mysqlCalendarDialect): Promise<CalendarResult> {
  if (!DAY.test(start) || !DAY.test(end)) throw new CalendarError(400, "Dates must be YYYY-MM-DD.");
  if (end < start) throw new CalendarError(400, "The end date is before the start date.");
  if (daysBetween(start, end) > MAX_RANGE_DAYS) throw new CalendarError(400, `Show at most ${MAX_RANGE_DAYS} days at a time.`);
  const today = siteToday();

  // Scope by viewer, as _rows does. Trainer and learner views only show classes that have a trainer.
  const params: (string | number)[] = [];
  let scope = "";
  if (viewer.mode === "trainer") {
    const [me] = await dialect.query<{ firstname: string | null; lastname: string | null; email: string }>(
      "SELECT firstname, lastname, email FROM admin_user WHERE user_id = ?", [viewer.userId]);
    const email = String(me?.email ?? viewer.email).trim().toLowerCase();
    const name = `${me?.firstname ?? ""} ${me?.lastname ?? ""}`.trim().toLowerCase();
    scope = `AND (cr.trainer_user_id > 0 OR cr.trainer_option_id > 0)
              AND (cr.trainer_user_id = ?
                   OR cr.trainer_option_id IN (SELECT relation_id FROM courses_trainers WHERE LOWER(TRIM(email)) = ?)`;
    params.push(viewer.userId, email);
    if (name !== "") {
      scope += ` OR LOWER(TRIM(COALESCE(NULLIF(TRIM(CONCAT(COALESCE(tu.firstname, ''), ' ', COALESCE(tu.lastname, ''))), ''), tov.value, ''))) = ?`;
      params.push(name);
    }
    scope += ")";
  } else if (viewer.mode === "learner") {
    scope = `AND (cr.trainer_user_id > 0 OR cr.trainer_option_id > 0)
              AND EXISTS (SELECT 1 FROM course_run_enrolments le WHERE le.run_id = cr.run_id AND LOWER(TRIM(le.learner_email)) = ?)`;
    params.push(viewer.email.trim().toLowerCase());
  }

  const rows = await dialect.query<any>(dialect.classRowsSql(scope),
    [end, start, ...(viewer.mode === "admin" ? [] : params)],
  );

  const classes: CalendarClass[] = [];
  const days: CalendarDay[] = [];
  for (const r of rows) {
    const learners = Number(r.enrolled);
    if (learners === 0) continue; // not on any calendar until someone is registered
    const handover = handoverFlags(r.link_active, r.link_result);
    const hasTrainer = Number(r.trainer_user_id) > 0 || Number(r.trainer_option_id) > 0 || handover.linkTrainers;
    const status = classStatus(hasTrainer, learners, r.start_date, today, handover.tmsCancelled);
    if (status === "Cancelled" && viewer.mode === "learner") continue;
    if (status === "Pending" && (viewer.mode !== "admin" || r.start_date <= today)) continue;

    const m = Number(r.mode_of_training);
    const venue = m === 2 ? "Online" : [r.room, r.venue_block, r.venue_street, r.venue_building, r.venue_floor, r.venue_unit, r.postal_code]
      .map((p) => String(p ?? "").trim()).filter(Boolean).join(", ");
    const meetCandidate = String(r.virtual_link ?? "").trim() || String(r.google_meet_url ?? "").trim();
    const dates = r.end_date && r.end_date !== r.start_date ? `${r.start_date} – ${r.end_date}` : r.start_date;
    classes.push({
      runId: Number(r.run_id), classId: r.class_id, title: r.course_title, sku: r.course_sku, dates,
      mode: MODE_LABELS[m] ?? "Classroom", venue, trainer: String(r.trainer_name ?? "").trim() || null,
      status, enrolled: learners, startTime: hm(r.course_start_time), endTime: hm(r.course_end_time),
      meet: /^https?:\/\//i.test(meetCandidate) ? meetCandidate : "",
      dayCount: 0,
    });

    // Class days: the handover sessions when there are any, else each day from start to end at the class times.
    // One chip per day, from the earliest start to the latest end that day.
    const sessions = handoverSessions(r.link_sessions);
    const byDay = new Map<string, { start: string | null; end: string | null }>();
    if (sessions.length) {
      for (const s of sessions) {
        const cur = byDay.get(s.date);
        if (!cur) byDay.set(s.date, { start: s.start, end: s.end });
        else {
          if (s.start && (!cur.start || s.start < cur.start)) cur.start = s.start;
          if (s.end && (!cur.end || s.end > cur.end)) cur.end = s.end;
        }
      }
    } else {
      const last = r.end_date || r.start_date;
      for (let d = r.start_date; d <= last; d = addDays(d, 1)) {
        byDay.set(d, { start: hm(r.course_start_time), end: hm(r.course_end_time) });
      }
    }
    const ordered = [...byDay.keys()].sort();
    classes[classes.length - 1].dayCount = ordered.length;
    ordered.forEach((date, i) => {
      if (date < start || date > end) return;
      const t = byDay.get(date)!;
      days.push({ runId: Number(r.run_id), date, start: t.start, end: t.end, dayNumber: i + 1 });
    });
  }

  const country = (process.env.SITE_COUNTRY || "SG").toUpperCase();
  const holidays = (HOLIDAYS[country] ?? []).filter((h) => h.date >= start && h.date <= end);
  return { start, end, classes, days, holidays };
}
