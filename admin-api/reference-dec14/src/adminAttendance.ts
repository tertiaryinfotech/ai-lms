import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { q } from "./db.js";
import { escapeHtml as esc } from "./emailTemplate.js";
import { selectedCourseDate } from "./learnerSchedule.js";
import { findLearner, provisionLearner } from "./learnerAccounts.js";
import { classJoin, classSelect, classTemplate, dayLabel, emailPattern, failure, fill, getRun, onWebsite, STORE_ID, success, transaction, type ClassRun } from "./adminClassData.js";
import { enrolments, type Enrolment } from "./adminClassRoster.js";
import { attendanceWorkbook } from "./attendanceWorkbook.js";

const template = classTemplate("attendance");
const path = "/adminlogin/attendance/index/";
const exportPath = "/adminlogin/attendance/export/";
const dateFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
const label = (day: string) => dateFmt.format(new Date(day + "T00:00:00Z")).replace(",", "");
const dayMs = 86400000;
const isMalaysia = async () => (await q<{ code: string }>("SELECT code FROM core_store WHERE store_id = ?", [STORE_ID]))[0]?.code === "malaysia";

type Actor = { id: number; roles: string[]; email: string };
const onlyTrainer = (actor: Actor) => !actor.roles.some((role) => ["admin", "training_provider", "developer"].includes(role));

async function canTakeAttendance(run: ClassRun, actor: Actor, conn?: PoolConnection) {
  if (!onlyTrainer(actor)) return true;
  if (run.trainer_user_id) return Number(run.trainer_user_id) === actor.id;
  const sql = "SELECT 1 FROM courses_trainers WHERE relation_id = ? AND LOWER(email) = LOWER(?) LIMIT 1";
  const args = [run.trainer_option_id, actor.email];
  return Boolean((conn ? (await conn.query<RowDataPacket[]>(sql, args))[0] : await q(sql, args)).length);
}

interface OrderItem extends RowDataPacket { product_options: string; learner_name: string; learner_email: string; }
const orderSql = `SELECT i.product_options, o.customer_email learner_email,
  TRIM(CONCAT_WS(' ', o.customer_firstname, o.customer_lastname)) learner_name
  FROM sales_flat_order_item i JOIN sales_flat_order o ON o.entity_id = i.order_id
  WHERE i.product_id = ? AND i.parent_item_id IS NULL AND o.state NOT IN ('canceled','closed')
  ORDER BY i.item_id DESC LIMIT 2000`;

function sessionsFor(run: ClassRun, orders: OrderItem[]) {
  if (run.sessions_json) {
    try {
      const imported = JSON.parse(run.sessions_json) as { key: string; date: string; start_time: string; end_time: string }[];
      if (imported.length) return imported.map((s) => ({ key: s.key, label: `${label(s.date)} ${s.start_time}-${s.end_time}` }));
    } catch { /* Legacy run dates remain usable if a handover payload is incomplete. */ }
  }
  const dates = orders.map((item) => selectedCourseDate(item.product_options))
    .find((date) => date?.start === run.start_day && date.dates && date.dates.length >= 2 && date.dates.length <= 14 && new Set(date.dates).size === date.dates.length)?.dates;
  const start = Date.parse(run.start_day ?? ""), end = Date.parse(run.end_day ?? "");
  const span = Math.min(14, Math.max(1, Math.floor((end - start) / dayMs) + 1 || 1));
  const days = dates ?? Array.from({ length: span }, (_, i) => Number.isFinite(start) ? new Date(start + i * dayMs).toISOString().slice(0, 10) : "");
  return days.flatMap((day, i) => ["AM", "PM"].map((part) => ({
    key: `d${i + 1}${part.toLowerCase()}`, label: `Day ${i + 1}${day ? " · " + label(day) : ""} · ${part}`,
  })));
}

interface Mark extends Enrolment { session_key: string; is_present: number; reason_of_absence: string | null; is_walkin: number; }
const markKey = (email: string, session: string) => email.toLowerCase() + "|" + session;
const marksSql = `SELECT learner_email, learner_name, session_key, is_present, reason_of_absence, is_walkin
  FROM mmd_course_run_attendance WHERE run_id = ?`;

function combineRoster(people: Enrolment[], orders: OrderItem[], run: ClassRun, marks: Mark[]) {
  const list = people.length || run.managed ? people : orders.filter((item) => selectedCourseDate(item.product_options)?.start === run.start_day);
  const participants = new Map<string, { learner_name: string; learner_email: string; walkin: boolean }>();
  for (const person of list) {
    const key = person.learner_email?.trim().toLowerCase();
    if (key && !participants.has(key)) participants.set(key, { learner_name: person.learner_name, learner_email: person.learner_email, walkin: false });
  }
  for (const mark of marks) {
    const key = mark.learner_email.toLowerCase();
    const person = participants.get(key);
    if (person && mark.is_walkin) person.walkin = true;
    else if (!person && (!run.managed || mark.is_walkin)) participants.set(key, { ...mark, walkin: Boolean(mark.is_walkin) });
  }
  return [...participants.values()];
}

export async function attendancePage(actor: Actor, id: number, today: string, requested: string) {
  const wanted = id ? await getRun(id) : null;
  const run = wanted && await canTakeAttendance(wanted, actor) ? wanted : null;
  const options = id ? [] : await q<ClassRun>(`SELECT ${classSelect} ${classJoin}
    WHERE ${onWebsite} AND cr.course_start_date IS NOT NULL AND (cr.course_end_date IS NULL OR cr.course_end_date >= ?)
     AND (? = 0 OR cr.trainer_user_id = ? OR (cr.trainer_user_id IS NULL AND EXISTS (
       SELECT 1 FROM courses_trainers ct WHERE ct.relation_id = cr.trainer_option_id AND LOWER(ct.email) = LOWER(?))))
    ORDER BY cr.course_start_date, cr.course_start_time`, [STORE_ID, today, Number(onlyTrainer(actor)), actor.id, actor.email]);
  const html = run ? await attendanceCard(run, today, requested, await isMalaysia()) : id ? '<p role="status">Class not found.</p>' : "";
  const pill = (key: string, value: string) => `<span class="att-pill"><span class="k">${key}</span> ${esc(value)}</span>`;
  return fill(template, {
    FOCUSED: run ? `<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px">
        <div><label class="att-label">Class</label><div style="font-size:14px;font-weight:600;color:var(--t2)">${esc(run.class_id)} · ${esc(run.title)}</div></div>
        <a class="att-btn att-btn-ghost" href="/adminlogin/classes/index/">← Back to Class</a></div>` : "",
    CLASSES: options.map((item) => `<option value="${item.run_id}">${esc(item.class_id)} · ${esc(item.title)} · ${dayLabel(item.start_day)}</option>`).join(""),
    PICKER_STYLE: run ? "display:none" : "",
    PILLS: run ? pill("Class ID", run.class_id) + pill("Code", run.course_sku) + pill("Start", dayLabel(run.start_day)) + pill("End", dayLabel(run.end_day)) : "",
    ROSTER: html,
  });
}

async function attendanceCard(run: ClassRun, today: string, requested: string, malaysia: boolean) {
  const [orders, people, marks] = await Promise.all([q<OrderItem>(orderSql, [run.product_id]), enrolments(run.run_id), q<Mark>(marksSql, [run.run_id])]);
  const sessions = sessionsFor(run, orders);
  const current = sessions.find((item) => item.key === requested) ?? sessions[0];
  const roster = combineRoster(people, orders, run, marks);
  const index = new Map(marks.map((mark) => [markKey(mark.learner_email, mark.session_key), mark]));
  const counts = new Map(sessions.map((session) => [session.key, roster.filter((person) => index.get(markKey(person.learner_email, session.key))?.is_present).length]));
  const rows = sessions.map((session) => `<tbody data-att-session="${esc(session.key)}"${session === current ? "" : " hidden"}>`
    + (roster.map((person, i) => {
      const mark = index.get(markKey(person.learner_email, session.key));
      const present = Boolean(mark?.is_present);
      const displayName = esc(person.learner_name || "—");
      return `<tr data-email="${esc(person.learner_email)}"${mark ? " data-att-saved" : ""}${person.walkin ? ' class="walkin"' : ""}>
        <td><input type="checkbox" data-att-select aria-label="Select ${displayName}"></td><td style="color:var(--t5)">${i + 1}</td>
        <td>${displayName}${person.walkin ? '<span class="att-badge-walkin">Walk-in</span>' : ""}</td>
        <td style="color:var(--t4);font-size:12px">${esc(person.learner_email)}</td>
        <td><label style="display:inline-flex;align-items:center;gap:8px;cursor:pointer">
          <input type="checkbox" data-att-present aria-label="Present for ${displayName}"${present ? " checked" : ""} style="width:16px;height:16px;accent-color:#22c55e">
          <span class="att-present-lbl" style="color:${present ? "#22c55e" : "#f87171"}">${present ? "Present" : "Absent"}</span>
        </label></td>
        <td><input type="text" data-att-reason class="att-reason" maxlength="500" placeholder="Enter reason..." value="${esc(mark?.reason_of_absence ?? "")}"${present ? " hidden" : ""}></td>
        <td>${person.walkin && !run.managed ? '<button type="button" data-att-remove class="att-btn att-btn-danger">Remove</button>' : ""}</td></tr>`;
    }).join("") || '<tr><td colspan="7" class="att-empty">No learners enrolled. Use “+ Add Learner”.</td></tr>') + "</tbody>").join("");
  return fill(classTemplate("attendance-card"), {
    RUN: run.run_id, ACTIVE: esc(current.key), REFRESH: `${path}?run_id=${run.run_id}&amp;session=${encodeURIComponent(current.key)}`,
    EXPORT_SESSION: `${exportPath}?run_id=${run.run_id}&amp;session=${encodeURIComponent(current.key)}`,
    EXPORT_ALL: `${exportPath}?run_id=${run.run_id}&amp;session=all`,
    SESSIONS: sessions.map((s) => `<button type="button" class="att-session" data-active="${Number(s === current)}" data-session="${esc(s.key)}">
      ${esc(s.label)} <span data-att-count>${counts.get(s.key) ? "(" + counts.get(s.key) + "✓)" : ""}</span></button>`).join(""),
    ROWS: rows, PRESENT: counts.get(current.key) ?? 0, ABSENT: roster.length - (counts.get(current.key) ?? 0), TOTAL: roster.length,
    CORRECTION: malaysia && !!run.end_day && run.end_day < today
      ? '<label>Correction reason <input id="att-correction" class="att-reason" maxlength="500" placeholder="Reason for correction"></label>' : "",
  });
}

interface RecordInput { email: string; session: string; present: boolean; reason: string; }

export async function exportAttendance(actor: Actor, id: number, selected: string) {
  const run = await getRun(id);
  if (!run || !await canTakeAttendance(run, actor)) return null;
  const [orders, people, marks] = await Promise.all([q<OrderItem>(orderSql, [run.product_id]), enrolments(id), q<Mark>(marksSql, [id])]);
  const sessions = sessionsFor(run, orders);
  const all = selected === "all";
  const picked = all ? sessions : sessions.filter((session) => session.key === selected);
  if (!picked.length) return null;
  const roster = combineRoster(people, orders, run, marks).sort((a, b) => a.learner_name.localeCompare(b.learner_name));
  const markIndex = new Map(marks.map((item) => [markKey(item.learner_email, item.session_key), item]));
  const details = [[run.title], ["Class ID", run.class_id], ["Course Code", run.course_sku], ["Start", dayLabel(run.start_day)], ["End", dayLabel(run.end_day)], []];
  const sheets = picked.map((session, i) => ({
    name: "Session " + (i + 1),
    rows: [...details, [session.label], ["#", "Learner", "Email", "Attendance", "Reason of Absence"],
      ...roster.map((person, index) => {
        const mark = markIndex.get(markKey(person.learner_email, session.key));
        return [index + 1, person.learner_name, person.learner_email, mark ? (mark.is_present ? "Present" : "Absent") : "", mark?.reason_of_absence ?? ""];
      })],
  }));
  if (all) sheets.unshift({ name: "Summary", rows: [...details, ["#", "Learner", "Email", ...sessions.map((item) => item.label)],
    ...roster.map((person, index) => [index + 1, person.learner_name, person.learner_email, ...sessions.map(({ key }) => {
      const mark = markIndex.get(markKey(person.learner_email, key));
      return mark ? mark.is_present ? "Present" : "Absent" : "";
    })])] });
  return { bytes: attendanceWorkbook(sheets), name: `${run.class_id || run.run_id}-attendance${all ? "" : "-session"}`.replace(/[^\w-]/g, "-") + ".xlsx" };
}
export async function saveAttendance(actor: Actor, id: number, items: string, why: string, today: string) {
  let records: RecordInput[];
  try {
    records = JSON.parse(items) as RecordInput[];
    if (!Array.isArray(records) || records.length > 1500 || records.some((r) => !r || typeof r.email !== "string"
      || typeof r.session !== "string" || typeof r.present !== "boolean" || typeof r.reason !== "string")) return failure("Invalid attendance records.");
  } catch { return failure("Invalid attendance records."); }

  const malaysia = await isMalaysia();
  return transaction(async (conn) => {
    const run = await getRun(id, conn);
    if (!run || !await canTakeAttendance(run, actor, conn)) return failure("Class not found.");
    const [orders] = await conn.query<OrderItem[]>(orderSql, [run.product_id]);
    const [people] = await conn.query<Enrolment[]>("SELECT learner_email, learner_name FROM course_run_enrolments WHERE run_id = ?", [id]);
    const [marks] = await conn.query<Mark[]>(marksSql, [id]);
    const roster = new Map(combineRoster(people, orders, run, marks).map((person) => [person.learner_email.toLowerCase(), person]));
    const index = new Map(marks.map((mark) => [markKey(mark.learner_email, mark.session_key), mark]));
    const sessions = new Set(sessionsFor(run, orders).map((session) => session.key));
    const seen = new Set<string>();
    for (const rec of records) {
      const key = markKey(rec.email, rec.session);
      if (!roster.has(rec.email.toLowerCase()) || !sessions.has(rec.session) || seen.has(key)) return failure("The roster or session changed. Refresh attendance and try again.");
      seen.add(key);
    }
    const finished = malaysia && !!run.end_day && run.end_day < today;
    const needsLog = (rec: RecordInput) => finished && Number(rec.present) !== Number(index.get(markKey(rec.email, rec.session))?.is_present ?? 0);
    if (records.some(needsLog) && why.trim().length < 5) return failure("This class has finished. Enter a reason for the correction (at least 5 characters) before saving.");
    for (const rec of records) {
      const person = roster.get(rec.email.toLowerCase())!;
      if (needsLog(rec)) await conn.query(`INSERT INTO mmd_course_run_attendance_log
        (run_id, class_id, learner_email, session_key, old_present, new_present, reason, changed_by_admin_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [id, run.class_id, person.learner_email, rec.session,
        index.get(markKey(rec.email, rec.session))?.is_present ?? null, Number(rec.present), why.trim().slice(0, 500), actor.id]);
      await conn.query(`INSERT INTO mmd_course_run_attendance
        (run_id, class_id, learner_email, session_key, learner_name, is_present, reason_of_absence, is_walkin, marked_by_admin_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE learner_name = VALUES(learner_name), is_present = VALUES(is_present),
          reason_of_absence = VALUES(reason_of_absence), marked_by_admin_id = VALUES(marked_by_admin_id)`,
      [id, run.class_id, person.learner_email, rec.session, person.learner_name, Number(rec.present),
        rec.present ? null : rec.reason.trim().slice(0, 500) || null, Number(person.walkin), actor.id]);
    }
    return success("Attendance saved.");
  });
}

export async function changeWalkIn(actor: Actor, id: number, action: string, email: string, name: string) {
  const address = email.toLowerCase();
  if (!emailPattern.test(address) || address.length > 128 || name.length > 255) return failure("Please enter a valid email address.");
  return transaction(async (conn) => {
    const run = await getRun(id, conn);
    if (!run || !await canTakeAttendance(run, actor, conn)) return failure("Class not found.");
    const [[existing]] = await conn.query<RowDataPacket[]>("SELECT MAX(is_walkin) walkin, COUNT(*) n FROM mmd_course_run_attendance WHERE run_id = ? AND learner_email = ?", [id, address]);
    if (action === "attendance-remove") {
      if (!existing.walkin || run.managed) return failure("Only independent walk-in learners can be removed here.");
      await conn.query("DELETE FROM mmd_course_run_attendance WHERE run_id = ? AND learner_email = ?", [id, address]);
      await conn.query("DELETE FROM course_run_enrolments WHERE run_id = ? AND learner_email = ?", [id, address]);
      return success("Learner removed.");
    }
    const [[enrolled]] = await conn.query<RowDataPacket[]>("SELECT enrolment_id FROM course_run_enrolments WHERE run_id = ? AND learner_email = ?", [id, address]);
    if (existing.n || enrolled) return failure("This learner is already on the roster.");
    if (!name.trim()) return failure("Name and email are required.");
    const [firstname, ...rest] = name.trim().split(/\s+/);
    await provisionLearner(conn, { email: address, firstname, lastname: rest.join(" ") || "-" });
    const account = await findLearner(address, conn, true);
    if (!account) return failure("A learner account could not be opened for this email.");
    const fullName = [account.firstname, account.lastname === "-" ? "" : account.lastname].filter(Boolean).join(" ") || name;
    await conn.query("INSERT INTO course_run_enrolments (product_id, run_id, learner_email, learner_name) VALUES (?, ?, ?, ?)",
      [run.product_id, id, address, fullName]);
    if (run.managed) await conn.query(`UPDATE mmd_tms_member_link m JOIN mmd_tms_run_link l ON l.link_id = m.link_id
      SET m.independent_membership = 1 WHERE l.run_id = ? AND LOWER(m.email) = ?`, [id, address]);
    const [orders] = await conn.query<OrderItem[]>(orderSql, [run.product_id]);
    await conn.query(`INSERT INTO mmd_course_run_attendance
      (run_id, class_id, learner_email, session_key, learner_name, customer_id, is_present, is_walkin, marked_by_admin_id)
      VALUES (?, ?, ?, ?, ?, ?, 0, 1, ?)`, [id, run.class_id, address, sessionsFor(run, orders)[0].key, fullName, account.customerId, actor.id]);
    return success("Learner added.");
  });
}

