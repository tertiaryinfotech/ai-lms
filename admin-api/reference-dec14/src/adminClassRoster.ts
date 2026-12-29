import type { RowDataPacket } from "mysql2/promise";
import { q } from "./db.js";
import { escapeHtml as esc } from "./emailTemplate.js";
import { classJoin, classSelect, classTemplate, emailPattern, failure, fill, getRun, onWebsite, STORE_ID, success, transaction, type ClassRun } from "./adminClassData.js";

const template = classTemplate("roster");
const path = "/adminlogin/dashboard/";
const buckets = ["upcoming", "ongoing", "completed"];
const labels: Record<string, string> = { upcoming: "Upcoming Classes", ongoing: "Ongoing Classes", completed: "Completed Classes" };

export interface Enrolment extends RowDataPacket { learner_email: string; learner_name: string; }

export function enrolments(runId: number) {
  return q<Enrolment>("SELECT learner_email, learner_name FROM course_run_enrolments WHERE run_id = ? ORDER BY learner_name, learner_email", [runId]);
}

function rosterUrl(params: Record<string, string | number> = {}) {
  return path + "?" + new URLSearchParams({ panel: "assign_learner", ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])) });
}

const runBucket = (r: ClassRun, today: string) => r.end_day && r.start_day && r.start_day <= today && r.end_day >= today ? "ongoing"
  : (r.end_day ?? r.start_day ?? today) < today ? "completed" : "upcoming";
const hm = (value: string) => {
  const [hour, minute] = value.split(":").map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")}${hour >= 12 ? "pm" : "am"}`;
};

export async function rosterPage(today: string, params: { run?: number; classId?: string; bucket?: string; q?: string; page?: number }) {
  type ListedRun = ClassRun & { count: number };
  const rows = await q<ListedRun>(`SELECT ${classSelect},
    (SELECT COUNT(DISTINCT learner_email) FROM course_run_enrolments WHERE run_id = cr.run_id AND learner_email <> '') count
    ${classJoin} WHERE ${onWebsite} AND cr.course_sku NOT LIKE 'TGS%' AND
      (cr.course_start_date >= DATE_SUB(?, INTERVAL 2 YEAR) OR cr.run_id = ? OR cr.class_id = ?)
    ORDER BY cr.course_start_date, cr.run_id LIMIT 3000`, [STORE_ID, today, params.run ?? 0, params.classId ?? ""]);
  const selected = rows.find((r) => (params.run && r.run_id === params.run) || (params.classId && r.class_id === params.classId));
  const bucket = selected ? runBucket(selected, today) : buckets.includes(params.bucket ?? "") ? params.bucket! : "upcoming";
  const search = (params.q ?? "").trim().slice(0, 100);
  const inBucket = rows.filter((r) => runBucket(r, today) === bucket);
  const filtered = inBucket.filter((r) => !search || [r.class_id, r.course_sku, r.title].some((value) => value?.toLowerCase().includes(search.toLowerCase())));
  if (selected && !filtered.includes(selected)) filtered.unshift(selected);
  const size = 20, pages = Math.max(1, Math.ceil(filtered.length / size));
  const page = selected ? Math.floor(filtered.indexOf(selected) / size) + 1 : Math.min(pages, Math.max(1, params.page ?? 1));
  const url = (p: number) => esc(rosterUrl({ bucket, q: search, page: p }));
  const people = selected ? await enrolments(selected.run_id) : [];
  const body = filtered.slice((page - 1) * size, page * size).map((run) => {
    const open = selected?.run_id === run.run_id;
    const href = esc(rosterUrl({ bucket, q: search, page, ...(open ? {} : { run_id: run.run_id }) }));
    const start = run.start_day?.split("-").reverse().join("/") ?? "—";
    const time = run.course_start_time && run.course_end_time ? hm(run.course_start_time) + " – " + hm(run.course_end_time) : "";
    return `<tr id="class-${esc(run.class_id)}" data-cr-runid="${run.run_id}">
      <td>${start}${time ? `<br><span style="font-size:11px;color:var(--t4)">${time}</span>` : ""}</td>
      <td><span class="al-run-id">${esc(run.class_id)}</span></td><td>${esc(run.title)}</td><td>${esc(run.course_sku)}</td>
      <td><span class="al-badge ${run.count ? "al-badge-enrolled" : "al-badge-empty"}">${run.count ? run.count + " enrolled" : "No learners"}</span></td>
      <td class="al-td-action"><a class="al-action-btn" href="${href}">${open ? "Close" : "Add / Edit Learners"}</a></td></tr>`
      + (open ? rosterEditor(run.run_id, people, Boolean(run.managed)) : "");
  }).join("");
  return fill(template, {
    COUNT: inBucket.length, BUCKET: labels[bucket], TRAINEES: inBucket.reduce((sum, run) => sum + Number(run.count), 0),
    EMPTY: inBucket.filter((run) => !run.count).length, TAB: bucket, QUERY: esc(search),
    UPCOMING: bucket === "upcoming" ? "active" : "", ONGOING: bucket === "ongoing" ? "active" : "", COMPLETED: bucket === "completed" ? "active" : "",
    UPCOMING_LINK: esc(rosterUrl({ bucket: "upcoming" })), ONGOING_LINK: esc(rosterUrl({ bucket: "ongoing" })),
    COMPLETED_LINK: esc(rosterUrl({ bucket: "completed" })),
    ROWS: body || '<tr><td colspan="6">No classes match your search.</td></tr>',
    SUMMARY: filtered.length ? `Showing ${(page - 1) * size + 1}–${Math.min(page * size, filtered.length)} of ${filtered.length}` : "No classes",
    PAGER: [page > 1 ? `<a class="al-pg-btn" href="${url(page - 1)}">← Prev</a>` : "",
      page < pages ? `<a class="al-pg-btn" href="${url(page + 1)}">Next →</a>` : ""].join(""),
  });
}

function rosterEditor(runId: number, people: Enrolment[], managed: boolean) {
  const editor = classTemplate("roster-editor");
  const current = people.map((person) => `<div class="alm-trainer-row"><div class="alm-trainer-info">
      <div class="alm-trainer-name">${esc(person.learner_name || person.learner_email)}</div>
      ${person.learner_email !== person.learner_name ? `<div class="alm-trainer-email">${esc(person.learner_email)}</div>` : ""}</div>
      <button class="alm-trainer-remove" type="button" data-remove-learner="${esc(person.learner_email)}"${managed ? " disabled" : ""}>Remove</button></div>`).join("");
  return fill(editor, { RUN: runId, COUNT: people.length, LEARNERS: current || '<div class="alm-empty">— No learners enrolled yet —</div>' });
}

export async function findRosterLearners(search: string) {
  if (search.trim().length < 2) return { ...success(""), learners: [] };
  const like = `%${search.slice(0, 100).replace(/[%_\\]/g, "\\$&")}%`;
  const learners = await q<Enrolment>(`SELECT c.email learner_email,
    COALESCE(NULLIF(TRIM(CONCAT_WS(' ', fn.value, ln.value)), ''), c.email) learner_name
    FROM customer_entity c JOIN core_store st ON st.store_id = ? AND st.website_id = c.website_id
    LEFT JOIN customer_entity_varchar fn ON fn.entity_id = c.entity_id
      AND fn.attribute_id = (SELECT attribute_id FROM eav_attribute WHERE entity_type_id = c.entity_type_id AND attribute_code = 'firstname')
    LEFT JOIN customer_entity_varchar ln ON ln.entity_id = c.entity_id
      AND ln.attribute_id = (SELECT attribute_id FROM eav_attribute WHERE entity_type_id = c.entity_type_id AND attribute_code = 'lastname')
    WHERE c.email LIKE ? OR CONCAT_WS(' ', fn.value, ln.value) LIKE ? ORDER BY learner_name LIMIT 20`, [STORE_ID, like, like]);
  return { ...success(""), learners };
}

export async function changeRoster(action: string, id: number, email: string, name: string) {
  const address = email.trim().toLowerCase();
  if (!emailPattern.test(address) || address.length > 128 || name.length > 255) return failure("Valid learner email required.");
  return transaction(async (conn) => {
    const run = await getRun(id, conn);
    if (!run || /^TGS/i.test(run.course_sku)) return failure("Class not found.");
    if (action === "roster-remove") {
      if (run.managed) return failure("TMS owns this class roster.");
      await conn.query("DELETE FROM course_run_enrolments WHERE run_id = ? AND product_id = ? AND learner_email = ?", [id, run.product_id, address]);
      return success("Learner removed.");
    }
    const [[order]] = await conn.query<RowDataPacket[]>(`SELECT NULLIF(TRIM(CONCAT_WS(' ', customer_firstname, customer_lastname)), '') name
      FROM sales_flat_order WHERE customer_email = ? ORDER BY entity_id DESC LIMIT 1`, [address]);
    await conn.query(`INSERT INTO course_run_enrolments (product_id, run_id, learner_email, learner_name)
      VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE enrolment_id = enrolment_id`,
    [run.product_id, id, address, name || order?.name || address]);
    if (run.managed) await conn.query(`UPDATE mmd_tms_member_link m JOIN mmd_tms_run_link l ON l.link_id = m.link_id
      SET m.independent_membership = 1 WHERE l.run_id = ? AND LOWER(m.email) = ?`, [id, address]);
    await conn.query("DELETE FROM course_learner_excludes WHERE product_id = ? AND learner_email = ?", [run.product_id, address]);
    return success("Learner added.");
  });
}

