// E-Attendance (read only): the sessions of a class, its roster and the marks saved for each session. Port of
// MMD_Attendance_Helper_Data::sessionsForRun, classDaysForRun, rosterForRun and orderRosterForRun. Not ported yet:
// the calendar run link that the PHP reads before the handover link, the Malaysia evening and timetable rules, the
// Malaysia certificate roster, the trainer's own-class scope, and marking, signatures and the PDF / XLSX exports.
//
// The database reads go through an AttendanceSource: mysqlAttendanceSource here, and the PostgreSQL one in
// src/pg/attendancePg.ts. The rules below are written once and run on either source.

import { q } from "./db.js";
import { phpUnserialize } from "./phpSerialize.js";
import { courseDayList, parseCourseDate } from "./courseDates.js";

export const SESSION_SPAN_CAP = 14;

export type Obj = Record<string, unknown>;

/** PHP arrays come back as objects keyed by index (or as arrays); both give their values in order. */
export function values(v: unknown): unknown[] {
  if (Array.isArray(v)) return v;
  if (v && typeof v === "object") return Object.values(v as Obj);
  return [];
}

export const isYmd = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** 'Mon 5 Jan' from a YYYY-MM-DD string (PHP date('D j M')); fixed English names, not the locale's. */
export function shortDay(ymd: string): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTH_NAMES[d.getUTCMonth()]}`;
}

export type AttendanceSession = { key: string; day: number; ampm: string; date: string; label: string; startTime?: string; endTime?: string };
export type AttendanceMark = { present: boolean; minutes: number | null; reason: string };
export type AttendanceLearner = {
  name: string; email: string; phone: string; isWalkin: boolean; marks: Record<string, AttendanceMark>; sessionsPresent: number;
};
export type AttendanceRun = {
  runId: number; classId: string; courseSku: string; courseTitle: string; productId: number;
  startDate: string; endDate: string; startTime: string; endTime: string;
};
export type AttendanceView = {
  run: AttendanceRun;
  sessionSource: "handover" | "order dates" | "date span";
  sessions: AttendanceSession[];
  roster: AttendanceLearner[];
};

// ── The reads, one per query the rules need (raw rows; the rules below interpret them) ───────────────────────────────
export type RunRecord = {
  run_id: number; class_id: string | null; product_id: number; course_sku: string | null;
  start_ymd: string | null; end_ymd: string | null; course_start_time: unknown; course_end_time: unknown;
};
export type OrderOptionRow = { product_options: string | null; customer_email: string | null; customer_firstname: string | null; customer_lastname: string | null };
export type EnrolRow = { learner_name: string; learner_email: string; learner_phone: string | null };
export type AttendanceRow = {
  learner_email: string; session_key: string; learner_name: string; is_present: number; minutes_attended: number | null;
  reason_of_absence: string | null; is_walkin: number;
};
export type AttendanceCountRow = { e: string; n: string; p: number };
export type CertificateRow = { e: string; status: string; cert_no: string | null; sent_at: string | null };

export interface AttendanceSource {
  runRecord(runId: number): Promise<RunRecord | null>;
  /** The course name (store 0) or null when the product has no name. */
  productName(productId: number): Promise<string | null>;
  /** product_options of the parent items of a product, newest first (up to 2000). */
  productOptions(productId: number): Promise<(string | null)[]>;
  /** The handover link's sessions_json, or undefined when the class has no link. */
  handoverSessionsJson(runId: number): Promise<string | null | undefined>;
  /** Order items of a product (not cancelled or closed), newest first (up to 2000), with the buyer. */
  orderRosterRows(productId: number): Promise<OrderOptionRow[]>;
  enrolments(runId: number): Promise<EnrolRow[]>;
  attendanceRows(runId: number): Promise<AttendanceRow[]>;
  /** Certificate roster helpers: the threshold config value, attendance counts per learner, certificates. */
  thresholdValue(path: string): Promise<string | null>;
  attendanceCounts(runId: number): Promise<AttendanceCountRow[]>;
  certificateRows(runId: number): Promise<CertificateRow[]>;
}

export const mysqlAttendanceSource: AttendanceSource = {
  async runRecord(runId) {
    const [r] = await q<RunRecord>(
      `SELECT r.run_id, r.class_id, r.product_id, r.course_sku,
              DATE_FORMAT(r.course_start_date, '%Y-%m-%d') AS start_ymd, DATE_FORMAT(r.course_end_date, '%Y-%m-%d') AS end_ymd,
              r.course_start_time, r.course_end_time
         FROM course_runs r WHERE r.run_id = ?`, [runId]);
    return r ?? null;
  },
  async productName(productId) {
    const [nameAttr] = await q<{ attribute_id: number }>(
      "SELECT a.attribute_id FROM eav_attribute a JOIN eav_entity_type t ON t.entity_type_id = a.entity_type_id WHERE t.entity_type_code = 'catalog_product' AND a.attribute_code = 'name' LIMIT 1");
    if (!nameAttr) return null;
    const [title] = await q<{ value: string }>(
      "SELECT value FROM catalog_product_entity_varchar WHERE entity_id = ? AND attribute_id = ? AND store_id = 0", [productId, nameAttr.attribute_id]);
    return title?.value ?? null;
  },
  async productOptions(productId) {
    const rows = await q<{ product_options: string | null }>(
      `SELECT oi.product_options FROM sales_flat_order_item oi
        WHERE oi.product_id = ? AND oi.parent_item_id IS NULL ORDER BY oi.item_id DESC LIMIT 2000`, [productId]);
    return rows.map((r) => r.product_options);
  },
  async handoverSessionsJson(runId) {
    const [link] = await q<{ sessions_json: string | null }>("SELECT sessions_json FROM mmd_tms_run_link WHERE run_id = ?", [runId]);
    return link ? link.sessions_json : undefined;
  },
  async orderRosterRows(productId) {
    return q<OrderOptionRow>(
      `SELECT oi.product_options, o.customer_email, o.customer_firstname, o.customer_lastname
         FROM sales_flat_order_item oi JOIN sales_flat_order o ON o.entity_id = oi.order_id
        WHERE oi.product_id = ? AND oi.parent_item_id IS NULL AND o.state NOT IN ('canceled', 'closed')
        ORDER BY oi.item_id DESC LIMIT 2000`, [productId]);
  },
  async enrolments(runId) {
    return q<EnrolRow>("SELECT learner_name, learner_email, learner_phone FROM course_run_enrolments WHERE run_id = ? ORDER BY learner_name", [runId]);
  },
  async attendanceRows(runId) {
    return q<AttendanceRow>(
      `SELECT learner_email, session_key, learner_name, is_present, minutes_attended, reason_of_absence, is_walkin
         FROM mmd_course_run_attendance WHERE run_id = ?`, [runId]);
  },
  async thresholdValue(path) {
    const [row] = await q<{ value: string | null }>(
      "SELECT value FROM core_config_data WHERE path = ? ORDER BY (scope = 'default') DESC, scope_id LIMIT 1", [path]);
    return row ? row.value : null;
  },
  async attendanceCounts(runId) {
    return q<AttendanceCountRow>(
      `SELECT LOWER(learner_email) AS e, MAX(learner_name) AS n,
              COUNT(DISTINCT CASE WHEN is_present = 1 THEN session_key END) AS p
         FROM mmd_course_run_attendance WHERE run_id = ? GROUP BY LOWER(learner_email)`, [runId]);
  },
  async certificateRows(runId) {
    return q<CertificateRow>(
      `SELECT LOWER(learner_email) AS e, status, cert_no, DATE_FORMAT(sent_at, '%Y-%m-%d %H:%i') AS sent_at
         FROM mmd_course_run_certificate WHERE run_id = ?`, [runId]);
  },
};

// ── The rules ────────────────────────────────────────────────────────────────────────────────────────────────────────
export async function runRow(runId: number, src: AttendanceSource = mysqlAttendanceSource): Promise<AttendanceRun | null> {
  const r = await src.runRecord(runId);
  if (!r) return null;
  const time = (v: unknown) => (v ? String(v).slice(0, 5) : "");
  return {
    runId: Number(r.run_id), classId: String(r.class_id ?? ""), courseSku: String(r.course_sku ?? "").trim(),
    courseTitle: (await src.productName(Number(r.product_id))) ?? "", productId: Number(r.product_id),
    startDate: String(r.start_ymd ?? ""), endDate: String(r.end_ymd ?? ""),
    startTime: time(r.course_start_time), endTime: time(r.course_end_time),
  };
}

/** The "Course Date" texts on this product's orders, distinct, newest order first. */
async function courseDateRaws(productId: number, src: AttendanceSource): Promise<string[]> {
  const out: string[] = [];
  for (const raw of await src.productOptions(productId)) {
    const opts = raw ? phpUnserialize(raw) as Obj | null : null;
    if (!opts || !("options" in opts)) continue;
    for (const o of values(opts.options) as Obj[]) {
      if (!o || typeof o.label !== "string" || o.label.trim() !== "Course Date") continue;
      const text = typeof o.print_value === "string" && o.print_value !== "" ? o.print_value
        : o.value !== undefined && o.value !== null ? String(o.value) : "";
      if (text !== "" && !out.includes(text)) out.push(text);
    }
  }
  return out;
}

/** Imported sessions from the handover link (mmd_tms_run_link.sessions_json), or null when there are none. */
async function handoverSessions(runId: number, src: AttendanceSource): Promise<{ sessions: AttendanceSession[]; managed: boolean } | null> {
  const json = await src.handoverSessionsJson(runId);
  if (json === undefined) return null;
  const list = json ? (JSON.parse(json) as unknown) : [];
  if (!Array.isArray(list) || list.length === 0) return { sessions: [], managed: true };
  const days = new Map<string, number>();
  const sessions = (list as Obj[]).map((s) => {
    const date = String(s.date ?? "");
    if (!days.has(date)) days.set(date, days.size + 1);
    const start = String(s.start_time ?? ""), end = String(s.end_time ?? "");
    return {
      key: String(s.key ?? ""), day: days.get(date)!, ampm: start < "12:00" ? "AM" : "PM", date,
      label: `${shortDay(date)} ${start}-${end}`, startTime: start, endTime: end,
    };
  });
  return { sessions, managed: true };
}

/**
 * The class sessions, in PHP's order: imported handover sessions; else the explicit day list of an order's Course
 * Date; else the start-to-end span (capped), with AM and PM for each day.
 */
export async function sessionsFor(run: AttendanceRun, src: AttendanceSource = mysqlAttendanceSource):
  Promise<{ sessions: AttendanceSession[]; source: AttendanceView["sessionSource"]; managed: boolean }> {
  const imported = await handoverSessions(run.runId, src);
  if (imported && imported.sessions.length) return { sessions: imported.sessions, source: "handover", managed: imported.managed };

  let days: string[] = [];
  if (run.productId > 0 && isYmd(run.startDate)) {
    for (const raw of await courseDateRaws(run.productId, src)) {
      const list = courseDayList(raw, run.startDate);
      if (list) { days = list; break; }
    }
  }
  let source: AttendanceView["sessionSource"] = "order dates";
  if (!days.length) {
    source = "date span";
    if (isYmd(run.startDate)) {
      const start = Date.parse(`${run.startDate}T00:00:00Z`);
      const end = isYmd(run.endDate) ? Date.parse(`${run.endDate}T00:00:00Z`) : start;
      let count = end >= start ? Math.floor((end - start) / 86400000) + 1 : 1;
      count = Math.min(Math.max(count, 1), SESSION_SPAN_CAP);
      for (let d = 0; d < count; d++) {
        days.push(new Date(start + d * 86400000).toISOString().slice(0, 10));
      }
    } else {
      days = [""];
    }
  }
  const sessions: AttendanceSession[] = [];
  days.forEach((date, i) => {
    const d = i + 1;
    for (const [k, lbl] of [["am", "AM"], ["pm", "PM"]] as const) {
      sessions.push({
        key: `d${d}${k}`, day: d, ampm: lbl, date,
        label: `Day ${d}${date ? ` · ${shortDay(date)}` : ""} · ${lbl}`,
      });
    }
  });
  return { sessions, source, managed: imported?.managed ?? false };
}

/** Learners from the orders whose Course Date starts on the class start date (WSQ classes have no enrolments). */
export async function orderRoster(run: AttendanceRun, src: AttendanceSource = mysqlAttendanceSource): Promise<{ name: string; email: string }[]> {
  if (run.productId <= 0 || !isYmd(run.startDate)) return [];
  const rows = await src.orderRosterRows(run.productId);
  const out = new Map<string, { name: string; email: string }>();
  for (const r of rows) {
    const opts = r.product_options ? phpUnserialize(r.product_options) as Obj | null : null;
    if (!opts || !("options" in opts)) continue;
    let rawDate = "";
    for (const o of values(opts.options) as Obj[]) {
      if (o && typeof o.label === "string" && o.label.trim() === "Course Date") {
        rawDate = typeof o.print_value === "string" && o.print_value !== "" ? o.print_value
          : o.value !== undefined && o.value !== null ? String(o.value) : "";
        break;
      }
    }
    if (rawDate === "") continue;
    const dates = parseCourseDate(rawDate);
    if (!dates || dates[0] !== run.startDate) continue;
    const email = (r.customer_email ?? "").trim().toLowerCase();
    if (email === "" || out.has(email)) continue;
    out.set(email, { name: `${r.customer_firstname ?? ""} ${r.customer_lastname ?? ""}`.trim(), email });
  }
  return [...out.values()];
}

/** The roster: enrolments (or the order learners for a WSQ class), then walk-ins marked in attendance. */
export async function rosterFor(run: AttendanceRun, managed: boolean, src: AttendanceSource = mysqlAttendanceSource): Promise<AttendanceLearner[]> {
  let enrol: EnrolRow[] = await src.enrolments(run.runId);
  if (!enrol.length) {
    enrol = (await orderRoster(run, src)).map((e) => ({ learner_name: e.name, learner_email: e.email, learner_phone: "" }));
  }
  const att = await src.attendanceRows(run.runId);

  const byEmail = new Map<string, { name: string; walkin: boolean; marks: Record<string, AttendanceMark> }>();
  for (const a of att) {
    const key = String(a.learner_email ?? "").toLowerCase();
    if (!key) continue;
    if (!byEmail.has(key)) byEmail.set(key, { name: a.learner_name, walkin: false, marks: {} });
    const entry = byEmail.get(key)!;
    if (Number(a.is_walkin) === 1) entry.walkin = true;
    entry.marks[a.session_key] = {
      present: Number(a.is_present) === 1,
      minutes: a.minutes_attended === null ? null : Number(a.minutes_attended),
      reason: a.reason_of_absence ?? "",
    };
  }

  const roster: AttendanceLearner[] = [];
  const seen = new Set<string>();
  const learner = (name: string, email: string, phone: string, isWalkin: boolean, marks: Record<string, AttendanceMark>): AttendanceLearner =>
    ({ name, email, phone, isWalkin, marks, sessionsPresent: Object.values(marks).filter((m) => m.present).length });

  for (const e of enrol) {
    const key = String(e.learner_email ?? "").toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    roster.push(learner(e.learner_name, e.learner_email, e.learner_phone ?? "", false, byEmail.get(key)?.marks ?? {}));
  }
  for (const [key, a] of byEmail) {
    if (seen.has(key)) continue;
    if (managed && !a.walkin) continue; // a managed class's non-walk-in marks belong to its handover roster
    seen.add(key);
    roster.push(learner(a.name, key, "", a.walkin, a.marks));
  }
  return roster;
}

export async function attendanceView(runId: number, src: AttendanceSource = mysqlAttendanceSource): Promise<AttendanceView | null> {
  const run = await runRow(runId, src);
  if (!run) return null;
  const { sessions, source, managed } = await sessionsFor(run, src);
  return { run, sessionSource: source, sessions, roster: await rosterFor(run, managed, src) };
}
