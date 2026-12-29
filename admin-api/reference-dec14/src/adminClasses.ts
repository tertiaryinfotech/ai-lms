// /adminlogin/classes/index/bucket/<all|ongoing|upcoming|completed>/: the Class Management grid, port of
// rolemanager/classes.phtml (Mage ClassesController). Search and state filtering run across the full grid.

import { escapeHtml } from "./emailTemplate.js";
import { q } from "./db.js";
import { invitationBanner, invitationQueues, invitationRow } from "./adminClassInvitations.js";
import { classTemplate, fill } from "./adminClassData.js";

export const classBuckets = ["all", "ongoing", "upcoming", "completed"] as const;
export type ClassBucket = (typeof classBuckets)[number];
const pageSize = 50;
const titleTemplate = classTemplate("grid-title");
const titles: Record<ClassBucket, string> = { all: "All Classes", ongoing: "Ongoing Classes", upcoming: "Upcoming Classes", completed: "Completed Classes" };
const emptyText: Record<ClassBucket, string> = {
  all: "No classes found.", ongoing: "No classes are currently ongoing.", upcoming: "No upcoming classes scheduled.", completed: "No completed classes found.",
};
const tabs: [ClassBucket, string][] = [["all", "All Classes"], ["ongoing", "Ongoing"], ["upcoming", "Upcoming"], ["completed", "Completed"]];
const dash = `<span style="color:var(--t5, #475569)">—</span>`;

const dayLabel = (iso: string | null) => {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-").map(Number);
  return `${String(d).padStart(2, "0")} ${new Date(Date.UTC(y, m - 1, d)).toLocaleString("en-US", { month: "short", timeZone: "UTC" })} ${y}`;
};
const hm = (time: string | null) => (time ? time.slice(0, 5) : "");

export async function classesPageHtml(bucket: ClassBucket, params: { page?: string; q?: string; state?: string }, today: string) {
  const where = {
    all: "cr.course_start_date IS NOT NULL",
    ongoing: "cr.course_start_date <= ? AND (cr.course_end_date IS NULL OR cr.course_end_date >= ?)",
    upcoming: "cr.course_start_date > ?",
    completed: "cr.course_end_date < ?",
  }[bucket];
  // Like the PHP grid: All Classes newest first; Completed by end date; Ongoing and Upcoming soonest first.
  // Ties (same date and time) keep the newest run first, as the PHP grid does.
  const order = bucket === "completed" ? "cr.course_end_date DESC, cr.course_start_date DESC, cr.run_id DESC"
    : bucket === "all" ? "cr.course_start_date DESC, cr.course_start_time DESC, cr.run_id DESC" : "cr.course_start_date ASC, cr.course_start_time ASC, cr.run_id ASC";
  const dateParams = bucket === "ongoing" ? [today, today] : bucket === "all" ? [] : [today];
  const search = (params.q ?? "").trim().slice(0, 100).toLowerCase();
  const state = params.state === "pending" || params.state === "confirmed" ? params.state : "";
  const stateSql = state === "pending" ? "AND COALESCE(cr.trainer_user_id, 0) = 0 AND COALESCE(cr.trainer_option_id, 0) = 0"
    : state === "confirmed" ? "AND (COALESCE(cr.trainer_user_id, 0) > 0 OR COALESCE(cr.trainer_option_id, 0) > 0)" : "";
  const like = `%${search.replace(/[%_\\]/g, "\\$&")}%`;
  const searchSql = search ? "AND (LOWER(cr.class_id) LIKE ? OR LOWER(COALESCE(NULLIF(TRIM(pe.sku), ''), cr.course_sku)) LIKE ? OR LOWER(COALESCE(pn.value, '')) LIKE ?)" : "";
  const searchParams = search ? [like, like, like] : [];
  const from = `FROM course_runs cr
    LEFT JOIN catalog_product_entity pe ON pe.entity_id = cr.product_id
    LEFT JOIN catalog_product_entity_varchar pn ON pn.entity_id = cr.product_id AND pn.store_id = 0
      AND pn.attribute_id = (SELECT a.attribute_id FROM eav_attribute a JOIN eav_entity_type t ON t.entity_type_id = a.entity_type_id
                              WHERE t.entity_type_code = 'catalog_product' AND a.attribute_code = 'name')
   WHERE ${where} ${stateSql} ${searchSql}`;
  const [{ n }] = await q<{ n: number }>(`SELECT COUNT(*) n ${from}`, [...dateParams, ...searchParams]);
  const [nameRow] = await q<{ attribute_id: number }>("SELECT a.attribute_id FROM eav_attribute a JOIN eav_entity_type t ON t.entity_type_id = a.entity_type_id WHERE t.entity_type_code = 'catalog_product' AND a.attribute_code = 'name'");
  const nameAttrId = Number(nameRow?.attribute_id ?? 71);
  const total = Number(n);
  const pages = total > 0 ? Math.ceil(total / pageSize) : 1;
  const page = Math.min(Math.max(1, Math.trunc(Number(params.page)) || 1), pages);
  // Same join shape as the PHP grid, so ties in the sort come back in the same order.
  const rows = await q<any>(
    `SELECT cr.run_id, cr.class_id, cr.product_id, COALESCE(NULLIF(TRIM(pe.sku), ''), cr.course_sku) course_sku,
            DATE_FORMAT(cr.course_start_date, '%Y-%m-%d') start_day, DATE_FORMAT(cr.course_end_date, '%Y-%m-%d') end_day,
            cr.course_start_time, cr.course_end_time, cr.trainer_user_id, cr.trainer_option_id, cr.created_by,
            cr.invitation_paused, cr.invitation_replies_blocked, tms.link_id IS NOT NULL managed,
            COALESCE(pn.value, '(deleted product)') course_title,
            COALESCE(en.enrolled, 0) enrolled, inv.status inv_status, inv.trainer_name inv_trainer
       FROM course_runs cr
       LEFT JOIN mmd_tms_run_link tms ON tms.run_id = cr.run_id
       LEFT JOIN catalog_product_entity pe ON pe.entity_id = cr.product_id
       LEFT JOIN catalog_product_entity_varchar pn ON pn.entity_id = cr.product_id AND pn.attribute_id = ? AND pn.store_id = 0
       LEFT JOIN (SELECT run_id, COUNT(*) AS enrolled FROM course_run_enrolments GROUP BY run_id) en ON en.run_id = cr.run_id
       LEFT JOIN (
           SELECT i.run_id, i.status, i.trainer_name FROM course_run_trainer_invitations i
             INNER JOIN (SELECT run_id, MAX(id) AS max_id FROM course_run_trainer_invitations GROUP BY run_id) latest
               ON latest.run_id = i.run_id AND latest.max_id = i.id
       ) inv ON inv.run_id = cr.run_id
      WHERE ${where} ${stateSql} ${searchSql.replace(/pn\.value|pe\.sku/g, (m) => m)}
      ORDER BY ${order} LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
    [nameAttrId, ...dateParams, ...searchParams],
  );
  const [trainerNames, queues, banner] = await Promise.all([
    runTrainerNames(rows), invitationQueues([...new Set<number>(rows.map((row) => Number(row.product_id)))]), invitationBanner(),
  ]);
  const body = rows.map((r) => {
    const trainer = trainerNames.get(Number(r.run_id)) ?? "";
    const assigned = Number(r.trainer_user_id) > 0 || Number(r.trainer_option_id) > 0;
    const stateLabel = assigned ? "Confirmed" : "Pending";
    const badge = assigned ? "rgba(34,197,94,.15)" : "rgba(245,158,11,.15)";
    const color = assigned ? "#22c55e" : "#f59e0b";
    const time = r.course_start_time && r.course_end_time ? `${hm(r.course_start_time)}–${hm(r.course_end_time)}` : "—";
    const invColors: Record<string, [string, string]> = {
      pending: ["rgba(245,158,11,.15)", "#f59e0b"], accepted: ["rgba(34,197,94,.15)", "#22c55e"], declined: ["rgba(239,68,68,.15)", "#f87171"],
      blocked: ["rgba(100,116,139,.15)", "#94a3b8"], resent: ["rgba(59,130,246,.15)", "#60a5fa"],
    };
    const inv = r.inv_status && invColors[r.inv_status];
    const invLabel = inv ? `${r.inv_status.charAt(0).toUpperCase()}${r.inv_status.slice(1)}${r.inv_trainer ? ` — ${escapeHtml(r.inv_trainer)}` : ""}` : "";
    const classId = String(r.class_id ?? "");
    return `<tr class="rm-row">
      <td><span class="rm-name" style="font-variant-numeric:tabular-nums">${escapeHtml(classId)}</span></td>
      <td><span class="rm-name">${escapeHtml(r.course_title)}</span></td>
      <td><span class="rm-email" style="font-variant-numeric:tabular-nums">${escapeHtml(r.course_sku ?? "")}</span></td>
      <td><span class="rm-email" style="font-variant-numeric:tabular-nums">${dayLabel(r.start_day)}</span></td>
      <td><span class="rm-email" style="font-variant-numeric:tabular-nums">${dayLabel(r.end_day)}</span></td>
      <td><span class="rm-email" style="font-variant-numeric:tabular-nums">${time}</span></td>
      <td><span class="rm-email">${trainer !== "" ? escapeHtml(trainer) : dash}</span></td>
      <td>${inv ? `<span class="rm-badge" style="background:${inv[0]};color:${inv[1]};max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:inline-block;vertical-align:middle;" title="${escapeHtml(invLabel)}">${escapeHtml(invLabel)}</span>` : dash}</td>
      <td><span class="rm-name" style="font-variant-numeric:tabular-nums">${Number(r.enrolled)}</span></td>
      <td><span class="rm-badge" style="background:${badge};color:${color};">${stateLabel}</span></td>
      <td><span class="rm-email" style="font-size:11px;">${r.created_by ? escapeHtml(r.created_by) : dash}</span></td>
      <td><div class="rm-actions">
        <a href="/adminlogin/dashboard/?panel=assign_learner&amp;run_id=${Number(r.run_id)}#class-${encodeURIComponent(classId)}" class="rm-icon rm-icon-edit" title="View roster" aria-label="View roster">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
        </a>
        <a href="/adminlogin/attendance/index/?run_id=${Number(r.run_id)}" class="rm-icon" title="Take attendance" aria-label="Take attendance" style="color:var(--t5, #64748b);vertical-align:middle;">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
        </a>
        ${r.managed ? "" : `<button type="button" class="rm-icon" title="Send invitation / toggle controls" aria-label="Invite controls" aria-expanded="false" aria-controls="cls-expand-${Number(r.run_id)}" data-invitation-run="${Number(r.run_id)}" style="background:none;border:0;cursor:pointer;color:var(--t5,#64748b);">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg></button>`}
      </div></td>
    </tr>${r.managed ? "" : invitationRow(r, queues.get(r.product_id) ?? [])}`;
  }).join("\n");

  const base = `/adminlogin/classes/index/bucket/${bucket}/`;
  const qs = (p: number) => {
    const u = new URLSearchParams();
    if (search) u.set("q", params.q!.trim());
    if (state) u.set("state", state);
    if (p > 1) u.set("page", String(p));
    const s = u.toString();
    return base + (s ? `?${s}` : "");
  };
  const pagerPages = [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  let pager = "";
  if (pages > 1) {
    let last = 0;
    const numbers = pagerPages.map((n) => {
      const gap = last && n - last > 1 ? `<span class="rm-pagination-ellipsis">…</span>` : "";
      last = n;
      return `${gap}<a href="${qs(n)}" class="rm-pagination-btn${n === page ? " active" : ""}">${n}</a>`;
    }).join("");
    pager = `<a href="${qs(Math.max(1, page - 1))}" class="rm-pagination-btn${page <= 1 ? " disabled" : ""}">&#8592; Prev</a>${numbers}`
      + `<a href="${qs(Math.min(pages, page + 1))}" class="rm-pagination-btn${page >= pages ? " disabled" : ""}">Next &#8594;</a>`;
  }
  const tabLinks = tabs.map(([key, label]) => `<a href="/adminlogin/classes/index/bucket/${key}/" style="padding:8px 16px;font-size:13px;font-weight:${key === bucket ? 600 : 400};color:${key === bucket ? "#60a5fa" : "#64748b"};border-bottom:2px solid ${key === bucket ? "#60a5fa" : "transparent"};text-decoration:none;margin-bottom:-1px;">${label}</a>`).join("");
  const stateOption = (value: string, label: string) => `<option value="${value}"${state === value ? " selected" : ""}>${label}</option>`;
  return `<div class="rm-wrap">
    ${fill(titleTemplate, { TITLE: titles[bucket] })}
    ${banner}
    <div style="display:flex;gap:0;margin-bottom:20px;border-bottom:1px solid var(--b1, #1e293b);">${tabLinks}</div>
    <form class="rm-filters" method="get" action="${base}">
      <div class="rm-search">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
        <input type="search" name="q" value="${escapeHtml(params.q ?? "")}" autocomplete="off" placeholder="Search class ID, course code, or course title..." />
      </div>
      <select class="rm-select" name="state" onchange="this.form.submit()">
        ${stateOption("", "All States")}${stateOption("pending", "Pending")}${stateOption("confirmed", "Confirmed")}
      </select>
    </form>
    <div style="overflow-x:auto;">
    <table class="rm-table" id="rm-table">
      <thead><tr><th>Class ID</th><th>Course</th><th>Course Code</th><th>Start Date</th><th>End Date</th><th>Time</th><th>Trainer</th><th>Invitation</th><th>Enrolled</th><th>State</th><th>Created By</th><th>Actions</th></tr></thead>
      <tbody>${body || `<tr><td colspan="12" style="text-align:center;color:var(--t5, #64748b);padding:24px;">${emptyText[bucket]}</td></tr>`}</tbody>
    </table>
    </div>
    <div class="rm-pagination" style="display:flex;justify-content:space-between;align-items:center;margin-top:16px;gap:12px;flex-wrap:wrap;">
      <span class="rm-pagination-summary">${total === 0 ? "No classes" : `Showing ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total.toLocaleString("en-US")}`}</span>
      <div class="rm-pagination-buttons" style="display:flex;gap:6px;align-items:center;">${pager}</div>
    </div>
  </div>`;
}

/** Trainer shown on a class: the account pointer first, then the legacy option label (resolveRunTrainerNames). */
async function runTrainerNames(rows: any[]) {
  const out = new Map<number, string>();
  const users = [...new Set(rows.filter((r) => Number(r.trainer_user_id) > 0).map((r) => Number(r.trainer_user_id)))];
  const options = [...new Set(rows.filter((r) => !(Number(r.trainer_user_id) > 0) && Number(r.trainer_option_id) > 0).map((r) => Number(r.trainer_option_id)))];
  const userNames = new Map<number, string>();
  if (users.length) {
    for (const u of await q<any>(`SELECT user_id, TRIM(CONCAT(COALESCE(firstname,''),' ',COALESCE(lastname,''))) name, email FROM admin_user WHERE user_id IN (${users.join(",")})`)) {
      userNames.set(Number(u.user_id), String(u.name).trim() || u.email);
    }
  }
  const optionNames = new Map<number, string>();
  if (options.length) {
    for (const o of await q<any>(`SELECT option_id, value FROM eav_attribute_option_value WHERE option_id IN (${options.join(",")}) AND store_id = 0`)) {
      optionNames.set(Number(o.option_id), String(o.value));
    }
  }
  for (const r of rows) {
    const name = Number(r.trainer_user_id) > 0 && userNames.has(Number(r.trainer_user_id)) ? userNames.get(Number(r.trainer_user_id))!
      : Number(r.trainer_option_id) > 0 && optionNames.has(Number(r.trainer_option_id)) ? optionNames.get(Number(r.trainer_option_id))! : "";
    out.set(Number(r.run_id), name);
  }
  return out;
}

