import { createHash } from "node:crypto";
import { q, STORE_ID } from "./db.js";
import { localCourseCover, PRODUCT, R2, values } from "./catalog.js";
import { storeConfig } from "./registrationPricing.js";
import { selectedCourseDate } from "./learnerSchedule.js";
import { lessonTopics, questionCounts, youtubeId, youtubeStart } from "./learnerLesson.js";

/*
 * The learner portal data, ported from dashboard/index.phtml (My Classes, Billing History, Certificate History,
 * the class page) and rolemanager/calendar.phtml (My Calendar). Every read is scoped to the signed-in learner.
 */

type Run = {
  id: number;
  classId: string | null;
  productId: number;
  sku: string;
  title: string;
  start: string | null;
  end: string | null;
  startTime: string | null;
  endTime: string | null;
  mode: number;
  room: string | null;
  block: string | null;
  street: string | null;
  building: string | null;
  floor: string | null;
  unit: string | null;
  postal: string | null;
  trainer: string;
  assigned: number;
  sessions: string | null;
  virtualLink: string | null;
};

async function runs(email: string, id?: number) {
  return q<Run>(`
    SELECT r.run_id id, r.class_id classId, r.product_id productId, r.course_sku sku,
           COALESCE(n.value, r.course_sku) title,
           DATE_FORMAT(r.course_start_date, '%Y-%m-%d') start,
           DATE_FORMAT(COALESCE(r.course_end_date, r.course_start_date), '%Y-%m-%d') end,
           TIME_FORMAT(r.course_start_time, '%H:%i') startTime, TIME_FORMAT(r.course_end_time, '%H:%i') endTime,
           r.mode_of_training mode, r.room, r.venue_block block, r.venue_street street, r.venue_building building,
           r.venue_floor floor, r.venue_unit unit, r.postal_code postal,
           COALESCE(NULLIF(TRIM(CONCAT_WS(' ', u.firstname, u.lastname)), ''), t.value, '') trainer,
           (COALESCE(r.trainer_user_id, 0) > 0 OR COALESCE(r.trainer_option_id, 0) > 0) assigned,
           l.sessions_json sessions, r.virtual_link virtualLink
      FROM course_runs r
      JOIN core_store s ON s.store_id = ?
      JOIN catalog_product_website w ON w.product_id = r.product_id AND w.website_id = s.website_id
      JOIN catalog_product_entity p ON p.entity_id = r.product_id
      LEFT JOIN eav_attribute a ON a.entity_type_id = p.entity_type_id AND a.attribute_code = 'name'
      LEFT JOIN catalog_product_entity_varchar n ON n.entity_id = p.entity_id AND n.attribute_id = a.attribute_id AND n.store_id = 0
      LEFT JOIN admin_user u ON u.user_id = r.trainer_user_id
      LEFT JOIN eav_attribute_option_value t ON t.option_id = r.trainer_option_id AND t.store_id = 0
      LEFT JOIN mmd_tms_run_link l ON l.run_id = r.run_id
     WHERE r.course_sku REGEXP '^C[0-9]' AND COALESCE(l.active, 1) = 1
       AND EXISTS (
         SELECT 1 FROM course_run_enrolments e
          WHERE e.run_id = r.run_id AND e.product_id = r.product_id AND LOWER(TRIM(e.learner_email)) = ?
       )
       ${id === undefined ? "" : "AND r.run_id = ?"}
     ORDER BY r.course_start_date, r.run_id`, id === undefined ? [STORE_ID, email] : [STORE_ID, email, id]);
}

export const today = () => new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
type Bucket = "current" | "upcoming" | "past";
/** The KPI re-classification at the end of the PHP learner block: a dated card is current, upcoming or past. */
function bucket(start: string | null, end: string | null, date: string): Bucket {
  if (start && end && start <= date && end >= date) return "current";
  if (start && start > date) return "upcoming";
  if (end && end < date) return "past";
  return "upcoming";
}

/** Card details the PHP card reads from the product: cover, duration and the `software` (Course Type) label. */
async function productCards(ids: number[]) {
  const unique = [...new Set(ids)];
  const attrs = await values(PRODUCT, unique, ["course_image_url", "duration", "software", "description", "assessment_duration"]);
  const labels = new Map<string, string>();
  const optionIds = [...new Set([...attrs.values()].flatMap((a) => [a.software, a.assessment_duration]).filter((v) => v != null).map(String))];
  if (optionIds.length) {
    const rows = await q<{ option_id: number; value: string }>(
      "SELECT option_id, value FROM eav_attribute_option_value WHERE option_id IN (?) AND store_id = 0", [optionIds]);
    for (const row of rows) labels.set(String(row.option_id), row.value);
  }
  return new Map(unique.map((id) => {
    const a = attrs.get(id) ?? {};
    const image = String(a.course_image_url ?? "").trim();
    return [id, {
      image: R2.test(image) || localCourseCover.test(image) ? image : null,
      duration: Number(a.duration) > 0 ? Number(a.duration) : null,
      courseType: a.software != null ? labels.get(String(a.software)) ?? "" : "",
      assessment: a.assessment_duration != null ? labels.get(String(a.assessment_duration)) ?? "" : "",
      description: String(a.description ?? ""),
    }];
  }));
}

async function sentCertificates(email: string) {
  try {
    const rows = await q<{ run: number }>(
      "SELECT DISTINCT run_id run FROM mmd_course_run_certificate WHERE LOWER(learner_email) = ? AND status = 'sent'", [email]);
    return new Set(rows.map((row) => row.run));
  } catch {
    return new Set<number>();
  }
}

/** Order-based cards for C-prefix registrations the class-formation cron has not placed in a class yet. */
async function provisional(email: string, classes: Run[], date: string) {
  const rows = await q<{ item: number; productId: number; number: string; sku: string; title: string; state: string; options: string | null }>(`
    SELECT i.item_id item, i.product_id productId, o.increment_id number, i.sku, i.name title, o.state, i.product_options options
      FROM sales_flat_order o JOIN sales_flat_order_item i ON i.order_id = o.entity_id
     WHERE o.store_id = ? AND o.customer_email = ? AND o.state NOT IN ('canceled','closed')
       AND i.parent_item_id IS NULL AND i.sku REGEXP '^C[0-9]'
     ORDER BY i.item_id DESC LIMIT 100`, [STORE_ID, email]);
  const have = new Set(classes.map((run) => `${run.productId}|${run.start ?? ""}`));
  return rows.flatMap((row) => {
    // The learner's own Course Date. (PHP shows the course's next scheduled date here instead, which can differ
    // from the date the learner registered for; the registration's own date is the one shown.)
    const dates = selectedCourseDate(row.options);
    const start = dates?.start ?? null;
    const end = dates?.end ?? null;
    const key = `${row.productId}|${start ?? ""}`;
    if (have.has(key) || (end && end < date)) return [];
    have.add(key);
    return [{ ...row, start, end }];
  });
}

export async function learnerDashboard(email: string) {
  const date = today();
  const classes = await runs(email);
  const pending = await provisional(email, classes, date);
  const [cards, certificates] = await Promise.all([
    productCards([...classes.map((run) => run.productId), ...pending.map((row) => row.productId)]),
    sentCertificates(email),
  ]);
  const entries = [
    ...classes.map((run) => {
      const card = cards.get(run.productId)!;
      return {
        key: `run-${run.id}`, id: run.id, classId: run.classId, sku: run.sku, title: run.title, start: run.start, end: run.end,
        startTime: run.startTime, endTime: run.endTime, bucket: bucket(run.start, run.end, date), status: "Confirmed",
        image: card.image, duration: card.duration, courseType: card.courseType, registration: null,
        certificate: certificates.has(run.id),
      };
    }),
    ...pending.map((row) => {
      const card = cards.get(row.productId)!;
      return {
        key: `item-${row.item}`, id: null, classId: null, sku: row.sku, title: row.title, start: row.start, end: row.end,
        startTime: null, endTime: null, bucket: bucket(row.start, row.end, date),
        status: ["pending", "holded", "new"].includes(row.state) ? "Pending" : "Confirmed",
        image: card.image, duration: card.duration, courseType: card.courseType, registration: row.number, certificate: false,
      };
    }),
  ];
  // PHP order: upcoming, then current, then past; ascending start within a group, past classes latest first.
  const order = { upcoming: 0, current: 1, past: 2 };
  entries.sort((a, b) => order[a.bucket] - order[b.bucket] || (!a.start && !b.start ? 0 : !a.start ? 1 : !b.start ? -1 :
    a.bucket === "past" ? b.start!.localeCompare(a.start!) : a.start!.localeCompare(b.start!)));
  return { classes: entries };
}

/** Billing History: one row per registration line, as the PHP panel lists them. */
export async function learnerBilling(email: string) {
  const rows = await q<{ order: number; number: string; created: string; total: string; state: string; title: string; sku: string; type: string; invoice: string | null }>(`
    SELECT o.entity_id \`order\`, o.increment_id number, DATE_FORMAT(o.created_at, '%d %b %Y') created, o.grand_total total, o.state,
           i.name title, i.sku, i.product_type type,
           (SELECT GROUP_CONCAT(v.increment_id) FROM sales_flat_invoice v WHERE v.order_id = o.entity_id) invoice
      FROM sales_flat_order o JOIN sales_flat_order_item i ON i.order_id = o.entity_id
     WHERE o.store_id = ? AND o.customer_email = ?
     ORDER BY o.created_at DESC, o.entity_id DESC, i.item_id LIMIT 500`, [STORE_ID, email]);
  const types: Record<string, string> = { virtual: "Virtual", simple: "Physical", downloadable: "Download" };
  const totals = { total: 0, paid: 0, pending: 0 };
  const counted = new Set<number>();
  const lines = rows.map((row) => {
    const paid = ["complete", "processing"].includes(row.state);
    // PHP adds the order total once per line; count each registration once so a multi-course order is not doubled.
    if (!counted.has(row.order)) {
      counted.add(row.order);
      const cents = Math.round(Number(row.total) * 100);
      totals.total += cents;
      totals[paid ? "paid" : "pending"] += cents;
    }
    const hash = createHash("md5").update(`${row.number}-${row.sku}`).digest("hex");
    return {
      number: row.number, title: row.title, type: types[row.type] ?? "—", invoice: row.invoice || "—", date: row.created, paid,
      enrollment: [hash.slice(0, 8), hash.slice(8, 12), hash.slice(12, 16), hash.slice(16, 20), hash.slice(20, 32)].join("-"),
    };
  });
  return { lines, total: totals.total / 100, paid: totals.paid / 100, pending: totals.pending / 100 };
}

type Session = { date: string; start_time?: string; end_time?: string };
function sessionsOf(raw: string | null): Session[] | null {
  if (!raw) return null;
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) && list.length ? list.filter((s) => s && /^\d{4}-\d{2}-\d{2}$/.test(String(s.date))) : null;
  } catch {
    return null;
  }
}

/** My Calendar: the learner's CONFIRMED classes (a trainer is assigned), one entry per class day in the range. */
export async function learnerCalendar(email: string, from: string, to: string) {
  const events: { date: string; runId: number; classId: string; title: string; sku: string; startTime: string | null; endTime: string | null;
    start: string | null; end: string | null; trainer: string }[] = [];
  for (const run of await runs(email)) {
    if (!run.assigned || !run.start || run.start > to || (run.end ?? run.start) < from) continue;
    const base = { runId: run.id, classId: run.classId ?? "", title: run.title, sku: run.sku, start: run.start, end: run.end, trainer: run.trainer };
    const sessions = sessionsOf(run.sessions);
    if (sessions) {
      for (const s of sessions) if (s.date >= from && s.date <= to) {
        events.push({ ...base, date: s.date, startTime: s.start_time?.slice(0, 5) ?? null, endTime: s.end_time?.slice(0, 5) ?? null });
      }
      continue;
    }
    const last = (run.end ?? run.start) < to ? run.end ?? run.start : to;
    for (let day = run.start > from ? run.start : from; day <= last;
      day = new Date(Date.parse(day + "T00:00:00Z") + 86400000).toISOString().slice(0, 10)) {
      events.push({ ...base, date: day, startTime: run.startTime, endTime: run.endTime });
    }
  }
  events.sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? "").localeCompare(b.startTime ?? ""));
  return events;
}

function safeLink(value: string | null | undefined) {
  try {
    const url = new URL(value ?? "");
    return url.protocol === "https:" && !url.username && !url.password ? url.href : "";
  } catch {
    return "";
  }
}

const countries: Record<string, string> = { SG: "Singapore", MY: "Malaysia", GH: "Ghana", NG: "Nigeria", IN: "India", BT: "Bhutan" };
const SG_ADDRESS = "12 Woodlands Square #07-85/86/87, Woods Square Tower 1, Singapore 737715";
const trim = (value: string | null) => String(value ?? "").trim();

async function venueOf(run: Run) {
  if (run.mode === 2) return { venue: "", address: "" };
  const floor = trim(run.floor).replace(/^#+/, "");
  const unit = trim(run.unit).replace(/^-+/, "");
  const config = await storeConfig(["general/country/default", "general/store_information/name", "general/store_information/address"]);
  const country = trim(config["general/country/default"]);
  let address = [
    `${trim(run.block)} ${trim(run.street)}`.trim(),
    (floor ? "#" + floor : "") + (unit ? "-" + unit : ""),
    trim(run.postal) ? `${countries[country] ?? country} ${trim(run.postal)}`.trim() : "",
  ].filter(Boolean).join(", ");
  let venue = trim(run.building);
  if (!venue && !address) {
    venue = trim(config["general/store_information/name"]);
    address = trim(config["general/store_information/address"]).replace(/\s*\n\s*/g, ", ") || (country === "SG" ? SG_ADDRESS : "");
  }
  return { venue, address };
}

async function scheduleCode(productId: number) {
  try {
    const rows = await q<{ title: string }>(
      `SELECT g.title FROM custom_options_relation r JOIN custom_options_group g ON g.group_id = r.group_id
        WHERE r.product_id = ? GROUP BY g.title ORDER BY MIN(g.group_id)`, [productId]);
    for (const { title } of rows) {
      const code = title.replace("(SG) WSQ-", "").trim().match(/^([A-Z][0-9]{2})\b/);
      if (code) return code[1];
    }
  } catch { /* custom options tables missing */ }
  return "";
}

async function announcements(runId: number) {
  try {
    const rows = await q<{ id: number; message: string; fileName: string | null; fileUrl: string | null; by: string | null; at: string }>(
      `SELECT announcement_id id, message, file_name fileName, file_url fileUrl, posted_by \`by\`,
              DATE_FORMAT(created_at, '%a, %e %b %Y, %H:%i') at
         FROM mmd_class_announcement WHERE run_id = ? ORDER BY created_at ASC, announcement_id ASC`, [runId]);
    return rows.map((row) => ({ id: row.id, message: row.message ?? "", fileName: row.fileName ?? "", fileUrl: safeLink(row.fileUrl), by: row.by ?? "", at: row.at }));
  } catch {
    return [];
  }
}

async function documents(productId: number) {
  try {
    const rows = await q<{ name: string; url: string | null; by: string | null; date: string | null }>(
      `SELECT filename name, file_url url, uploaded_by \`by\`, DATE_FORMAT(created_at, '%d/%m/%Y') date
         FROM course_documents WHERE product_id = ? ORDER BY created_at DESC, id DESC`, [productId]);
    return rows.map((row) => ({ name: row.name ?? "", url: safeLink(row.url), by: row.by ?? "", date: row.date ?? "" }));
  } catch {
    return [];
  }
}

/** The learner's Certificate card (certificateName, attendanceRuleLabel and the issued row of MMD_Certificate). */
async function certificateCard(email: string, runId: number) {
  const [[store], config] = await Promise.all([
    q<{ code: string }>("SELECT code FROM core_store WHERE store_id = ?", [STORE_ID]),
    storeConfig(["mmd/certificate/attendance_threshold_pct"]),
  ]);
  const malaysia = store?.code === "malaysia";
  const threshold = Math.max(1, Math.min(100, Number(config["mmd/certificate/attendance_threshold_pct"]) || 60));
  let issued: { certNo: string | null; sentAt: string | null } | undefined;
  try {
    [issued] = await q<{ certNo: string | null; sentAt: string | null }>(
      `SELECT cert_no certNo, DATE_FORMAT(sent_at, '%d %b %Y') sentAt FROM mmd_course_run_certificate
        WHERE run_id = ? AND LOWER(learner_email) = ? AND status = 'sent' ORDER BY certificate_id DESC LIMIT 1`, [runId, email]);
  } catch { /* table missing on an older copy */ }
  return {
    name: malaysia ? "Certificate of Attendance" : "Certificate of Achievement",
    rule: malaysia ? "at least 75% of total training hours" : `above ${threshold}%`,
    issued: issued ? { certNo: issued.certNo ?? "", sentAt: issued.sentAt ?? "" } : null,
  };
}

const coursewareLabels: [string, string][] = [
  ["learner_slides_url", "Learner Slides"], ["learner_guide_url", "Learner Guide"], ["lesson_plan_url", "Lesson Plan"],
  ["lab_url", "Activities/Labs"], ["lab_simulator_url", "Lab Simulator"], ["practice_exam_url", "Practice Exam"],
];

export async function learnerClass(email: string, id: number) {
  if (!Number.isSafeInteger(id) || id < 1 || id > 4294967295) return null;
  const [run] = await runs(email, id);
  if (!run) return null;
  const [[courseware], card, schedule, venue, posts, docs, certificate] = await Promise.all([
    q<Record<string, string | null>>("SELECT * FROM course_courseware WHERE product_id = ? LIMIT 1", [run.productId]),
    productCards([run.productId]).then((cards) => cards.get(run.productId)!),
    scheduleCode(run.productId), venueOf(run), announcements(run.id), documents(run.productId), certificateCard(email, run.id),
  ]);
  const topics = lessonTopics(card.description);
  const counts = await questionCounts(topics);
  const lesson = topics.map((topic) => ({
    title: topic.title,
    subsecs: topic.subsecs.filter((s) => s.title !== "" || s.links.length).map((s) => ({
      title: s.title,
      links: s.links.map((l) => {
        const video = l.type === "yt" ? youtubeId(l.url) : "";
        const start = video ? youtubeStart(l.url) : 0;
        return {
          type: l.type, title: l.title, url: safeLink(/^https?:\/\//i.test(l.url) ? l.url : l.url ? "https://" + l.url : ""),
          video, embed: video ? `https://www.youtube-nocookie.com/embed/${video}?rel=0&modestbranding=1&autoplay=1${start > 0 ? `&start=${start}` : ""}` : "",
          questions: l.type === "qz" ? counts.get(l.qid) ?? 0 : 0,
        };
      }),
    })),
  }));
  const assessment = /^\d+(\.\d+)?$/.test(card.assessment) ? Number(card.assessment) : 0;
  const date = today();
  return {
    id: run.id, classId: run.classId, sku: run.sku, title: run.title, start: run.start, end: run.end,
    startTime: run.startTime, endTime: run.endTime, bucket: bucket(run.start, run.end, date), ended: Boolean(run.end && run.end < date),
    mode: ({ 2: "Virtual", 3: "Hybrid" } as Record<number, string>)[run.mode] ?? "Physical",
    image: card.image, duration: card.duration, assessment: card.assessment, schedule,
    totalHours: (card.duration ?? 0) + assessment, ...venue, trainer: run.trainer,
    meeting: run.mode === 2 || run.mode === 3 ? safeLink(run.virtualLink) || safeLink(courseware?.google_meet_url) : "",
    materials: coursewareLabels.map(([column, label]) => ({ label, url: safeLink(courseware?.[column]) })).filter(({ url }) => url),
    announcements: posts, documents: docs, lesson, certificate,
  };
}
