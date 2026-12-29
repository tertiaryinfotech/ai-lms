// Lead inboxes in the admin (Marketing menu). One data-driven grid for every inbox that shares the
// PHP lead-grid shape: a table of submissions, status / reply-draft / MailerLite columns, search and
// the pager. Source of each column: app/code/local/MMD/<Module>/Block/Adminhtml/<Lead>/Grid.php.
//
// Rules copied from the PHP grids:
//  - Rows are ordered by submission date, newest first (defaultSort created_at DESC).
//  - Submission dates are shown in Singapore time from the UTC value in the table.
//  - Message columns are truncated to the PHP limit, then "...".
//  - MailerLite cell follows MMD_Leads_Block_Adminhtml_Leads_Grid_Renderer_Mailerlite.
//  - Hiring splits one table into three inboxes by the `roles` field (MMD_Hiring grid collection).

import { escapeHtml } from "./emailTemplate.js";
import { q } from "./db.js";

const pageSizes = [20, 30, 50, 100, 200] as const;
const storeZone = "Asia/Singapore";
/** Marketing ACL (admin/mmd_marketing/*_leads) plus the roles that hold the admin menu. */
export const leadRoles = ["admin", "training_provider", "marketing"];

type Row = Record<string, any>;
type Cell = (row: Row) => string;
type Column = { label: string; cell: Cell };
type Inbox = {
  title: string;
  table: string;
  /** Sidebar path when it isn't `/adminlogin/<key>lead/`. */
  path?: string;
  search: string[];
  statuses: Record<string, string>;
  columns: Column[];
  /** Extra WHERE clause for a hiring split (receives the request's sub-type). */
  scope?: (sub: string) => { sql: string; args: unknown[] } | null;
};

const statusNew = { new: "New", replied: "Replied", closed: "Closed" };
const statusReviewed = { new: "New", reviewed: "Reviewed", closed: "Closed" };
const statusConfirmed = { new: "New", confirmed: "Confirmed", closed: "Closed" };
const draftLabels: Record<string, string> = {
  pending_review: "Pending approval", changes_requested: "Changes requested", approved_sent: "Approved & sent",
};
const yn: Record<string, string> = { yes: "Yes", no: "No", "": "-" };

const plain = (value: unknown) => (value == null || value === "" ? "" : escapeHtml(String(value)));
const dateTime = (utc: string | null) => {
  if (!utc) return "";
  const at = new Date(`${utc}Z`);
  const day = at.toLocaleDateString("en-US", { timeZone: storeZone, month: "short", day: "numeric", year: "numeric" });
  const time = at.toLocaleTimeString("en-US", { timeZone: storeZone, hour: "numeric", minute: "2-digit", second: "2-digit" });
  return `${day} ${time}`;
};
const truncate = (length: number, ellipsis = "..."): Cell => (r) => {
  const value = r.message ?? "";
  return escapeHtml(value.length > length ? `${value.slice(0, length)}${ellipsis}` : value);
};
const options = (map: Record<string, string>, key: string): Cell => (r) => plain(map[r[key]] ?? r[key]);
const text = (key: string): Cell => (r) => plain(r[key]);
const date = (key: string): Cell => (r) => plain(dateTime(r[key]));

/** MailerLite renderer: checked when sent, a reason label when it can't be sent, otherwise an unchecked box. */
const mailerlite: Cell = (r) => {
  if (r.mailerlite_status === "sent") return `<input type="checkbox" disabled checked title="Sent to MailerLite" aria-label="Sent to MailerLite">`;
  const labels: Record<string, string> = { unsubscribed: "Unsubscribed", blocked: "Blocked", excluded: "Excluded", skipped: "Excluded" };
  if (labels[r.mailerlite_status]) return `<span class="rm-badge">${labels[r.mailerlite_status]}</span>`;
  return `<input type="checkbox" disabled aria-label="Not sent to MailerLite">`;
};
const draft: Cell = (r) => plain(draftLabels[r.draft_status] ?? "");

/** Columns shared by the Corporate, Customised and Franchise grids (all with a reply draft). */
const withDraft = (...cols: Column[]) => [...cols, { label: "Reply Draft", cell: draft }, { label: "MailerLite", cell: mailerlite }];
const id = { label: "ID", cell: text("lead_id") };
const submitted = { label: "Submission Date", cell: date("created_at") };
const message = (label: string, length: number) => ({ label, cell: truncate(length) });
const status = (map: Record<string, string>) => ({ label: "Status", cell: options(map, "status") });

/** Hiring sub-types: the roles field the form submits decides the inbox. */
function hiringScope(sub: string) {
  if (sub === "interns") return { sql: "roles LIKE ?", args: ["%Intern%"] };
  if (sub === "associate") return { sql: "roles LIKE ?", args: ["Associate%"] };
  if (sub === "hiring") {
    return { sql: "(roles IS NULL OR (roles NOT LIKE ? AND roles NOT LIKE ?))", args: ["%Intern%", "Associate%"] };
  }
  return null;
}

const hiringCols: Column[] = [
  id, submitted, { label: "Name", cell: text("name") }, { label: "Email", cell: text("email") },
  { label: "Phone", cell: text("telephone") }, { label: "Role", cell: text("roles") },
  { label: "Nationality", cell: text("nationality") }, { label: "Institution", cell: text("institution") },
  { label: "Race", cell: text("race") }, { label: "Gender", cell: text("gender") },
  { label: "Qualification", cell: text("highest_qualification") }, { label: "Marital", cell: text("marital_status") },
  { label: "Age", cell: text("age_range") }, { label: "Years Exp.", cell: text("years_experience") },
  { label: "Expertise", cell: text("expertise") }, { label: "LinkedIn/Resume", cell: text("linkedin") },
  message("Cover Note", 60), status(statusNew), { label: "MailerLite", cell: mailerlite },
];

const developmentCols = (table: string, label: string): Inbox => ({
  title: label,
  table,
  search: ["name", "email", "company", "expertise"],
  statuses: statusNew,
  columns: [
    id, submitted, { label: "Name", cell: text("name") }, { label: "Email", cell: text("email") },
    { label: "Phone / WhatsApp", cell: text("telephone") }, { label: "Company", cell: text("company") },
    { label: "Expertise / Topic", cell: text("expertise") }, message("Message", 80),
    { label: "Store", cell: text("store_code") }, status(statusNew),
  ],
});

export const leadInboxes: Record<string, Inbox> = {
  corporate: {
    title: "Corporate Application Leads", table: "mmd_corporate_lead",
    search: ["name", "email", "company", "training_topic"], statuses: statusNew,
    columns: withDraft(
      id, submitted, { label: "Name", cell: text("name") }, { label: "Email", cell: text("email") },
      { label: "Phone", cell: text("telephone") }, { label: "Company", cell: text("company") },
      { label: "Pax", cell: text("num_pax") }, { label: "Topic", cell: text("training_topic") },
      { label: "Preferred Dates", cell: text("preferred_dates") }, message("Message", 60), status(statusNew),
    ),
  },
  customised: {
    title: "Customised Training Leads", table: "mmd_customised_lead",
    search: ["name", "email", "company", "training_topic"], statuses: statusNew,
    columns: withDraft(
      id, submitted, { label: "Name", cell: text("name") }, { label: "Email", cell: text("email") },
      { label: "Phone", cell: text("telephone") }, { label: "Company", cell: text("company") },
      { label: "Pax", cell: text("num_pax") }, { label: "Topic", cell: text("training_topic") },
      { label: "Preferred Dates", cell: text("preferred_dates") }, message("Message", 60), status(statusNew),
    ),
  },
  franchise: {
    title: "Franchise Enquiries", table: "mmd_franchise_lead",
    search: ["name", "email", "company", "country"], statuses: statusNew,
    columns: withDraft(
      id, submitted, { label: "Name", cell: text("name") }, { label: "Email", cell: text("email") },
      { label: "Phone / WhatsApp", cell: text("telephone") }, { label: "Country / Region", cell: text("country") },
      { label: "Company", cell: text("company") }, message("Message", 80), status(statusNew),
    ),
  },
  trainer: {
    title: "Trainer Applications", table: "mmd_trainer_lead",
    search: ["name", "email", "expertise", "qualification"], statuses: statusNew,
    columns: [
      id, submitted, { label: "Name", cell: text("name") }, { label: "Email", cell: text("email") },
      { label: "Phone", cell: text("telephone") }, { label: "Qualification", cell: text("qualification") },
      { label: "Expertise", cell: text("expertise") }, { label: "ACLP", cell: options(yn, "aclp") },
      { label: "TAEPP", cell: options(yn, "taepp") }, { label: "Years Exp.", cell: text("years_experience") },
      message("Message", 70), status(statusNew),
    ],
  },
  refund: {
    title: "Refund Requests", table: "mmd_refund_lead",
    search: ["name", "email", "course", "order_ref"], statuses: statusReviewed,
    columns: [
      id, { label: "Submission Date", cell: date("created_at") }, { label: "Name", cell: text("name") },
      { label: "NRIC", cell: text("nric") }, { label: "Email", cell: text("email") }, { label: "Phone", cell: text("telephone") },
      { label: "Course Title", cell: text("course") }, { label: "Course Code", cell: text("course_code") },
      { label: "Order / Invoice", cell: text("order_ref") }, { label: "Net Paid", cell: text("net_amount_paid") },
      { label: "SF Claimed", cell: text("skillsfuture_claimed") }, { label: "Refund Amt", cell: text("refund_amount") },
      message("Message", 50), status(statusReviewed),
    ],
  },
  feedback: {
    title: "Course Feedback", table: "mmd_coursefeedback_lead",
    search: ["name", "email", "course", "trainer"], statuses: statusReviewed,
    columns: [
      id, submitted, { label: "Name", cell: text("name") }, { label: "Email", cell: text("email") },
      { label: "Course", cell: text("course") }, { label: "Trainer", cell: text("trainer") },
      { label: "Objectives", cell: text("rating_objectives") }, { label: "Trainer", cell: text("rating_trainer") },
      { label: "Env.", cell: text("rating_environment") }, message("Comments", 60), status(statusReviewed),
    ],
  },
  appeal: {
    title: "Appeal Applications", table: "mmd_appeal_lead",
    search: ["name", "email", "course", "course_code"], statuses: statusReviewed,
    columns: [
      id, { label: "Submission Date", cell: date("created_at") }, { label: "Name", cell: text("name") },
      { label: "NRIC", cell: text("nric") }, { label: "Email", cell: text("email") }, { label: "Phone", cell: text("telephone") },
      { label: "Course Title", cell: text("course") }, { label: "Course Code", cell: text("course_code") },
      { label: "Start Date", cell: text("course_start_date") }, { label: "End Date", cell: text("course_end_date") },
      { label: "Assessment Date", cell: text("assessment_date") }, message("Reason", 50), status(statusReviewed),
    ],
  },
  coursedev: developmentCols("mmd_coursedev_lead", "Course Development Leads"),
  wpl: developmentCols("mmd_wpl_lead", "WPL Leads"),
  sctp: developmentCols("mmd_sctp_lead", "SCTP Leads"),
  reschedule: {
    title: "Reschedule Leads", table: "mmd_reschedule_lead", statuses: statusConfirmed,
    search: ["name", "email", "course", "course_code"],
    columns: [
      id, { label: "Submitted", cell: date("created_at") }, { label: "Name", cell: text("name") },
      { label: "Email", cell: text("email") }, { label: "Phone", cell: text("telephone") },
      { label: "Code", cell: text("course_code") }, { label: "Course Title", cell: text("course") },
      { label: "Class Date", cell: text("course_start_date") }, { label: "Preferred Date", cell: text("next_course_start_date") },
      { label: "WSQ", cell: options({ "0": "No", "1": "Yes" }, "is_wsq") },
      { label: "LMS", cell: (r) => plain(({ "": "—", pending_push: "Pending push", pushed: "Pushed", failed: "Push failed" } as Record<string, string>)[r.lms_status ?? ""] ?? r.lms_status) },
      status(statusConfirmed),
    ],
  },
  leads: {
    title: "Leads", table: "mmd_lead", path: "/adminlogin/leads/", statuses: statusNew,
    search: ["name", "email", "telephone", "courses_interested", "comment"],
    columns: [
      { label: "Date", cell: date("created_at") }, { label: "Name", cell: text("name") },
      { label: "Email", cell: text("email") }, { label: "Tel", cell: text("telephone") },
      { label: "Course Interested", cell: text("courses_interested") },
      { label: "Message", cell: truncate(80, "…") }, status(statusNew),
      { label: "Auto-Reply", cell: options({ pending: "Pending", sent: "Sent", failed: "Failed", skipped: "Skipped" }, "auto_reply_status") },
      { label: "MailerLite", cell: mailerlite },
    ],
  },
  hiring: {
    title: "Hiring Applications", table: "mmd_hiring_lead",
    search: ["name", "email", "expertise", "roles"], statuses: statusNew,
    columns: hiringCols,
    scope: hiringScope,
  },
};
export const leadInboxTypes = Object.keys(leadInboxes);

export async function leadInboxHtml(type: string, params: { q?: string; status?: string; page?: string; limit?: string; sub?: string }) {
  const inbox = leadInboxes[type];
  if (!inbox) return null;
  const search = (params.q ?? "").trim();
  const statusFilter = Object.hasOwn(inbox.statuses, params.status ?? "") ? String(params.status) : "";
  const limit = (pageSizes as readonly number[]).includes(Number(params.limit)) ? Number(params.limit) : 20;

  const where: string[] = [];
  const args: unknown[] = [];
  if (inbox.scope) {
    const scoped = inbox.scope(params.sub ?? "");
    if (scoped) { where.push(`(${scoped.sql})`); args.push(...scoped.args); }
  }
  if (search) {
    where.push(`(${inbox.search.map((c) => `${c} LIKE ?`).join(" OR ")})`);
    for (let i = 0; i < inbox.search.length; i++) args.push(`%${search}%`);
  }
  if (statusFilter) { where.push("status = ?"); args.push(statusFilter); }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const [{ n: total }] = await q<{ n: number }>(`SELECT COUNT(*) n FROM ${inbox.table} ${whereSql}`, args);
  const pages = Math.max(1, Math.ceil(Number(total) / limit));
  const page = Math.min(Math.max(1, Number(params.page) || 1), pages);
  const rows = await q<Row>(
    `SELECT *, DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%s') created_at FROM ${inbox.table} ${whereSql}
       ORDER BY created_at DESC, lead_id DESC LIMIT ? OFFSET ?`,
    [...args, limit, (page - 1) * limit],
  );

  const base = inbox.path ?? (type === "hiring" ? `/adminlogin/hiringlead/index/type/${params.sub ?? ""}/` : `/adminlogin/${type}lead/`);
  const link = (p: number) => {
    const u = new URLSearchParams({ limit: String(limit) });
    if (search) u.set("q", search);
    if (statusFilter) u.set("status", statusFilter);
    if (p > 1) u.set("page", String(p));
    return `${base}?${u}`;
  };
  const from = Number(total) === 0 ? 0 : (page - 1) * limit + 1;
  const to = Math.min(page * limit, Number(total));
  const pager = pages > 1 ? [
    `<a href="${link(Math.max(1, page - 1))}" class="rm-pagination-btn${page <= 1 ? " disabled" : ""}">&#8592; Prev</a>`,
    ...Array.from({ length: pages }, (_, i) => i + 1)
      .filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 1)
      .map((n) => `<a href="${link(n)}" class="rm-pagination-btn${n === page ? " active" : ""}">${n}</a>`),
    `<a href="${link(Math.min(pages, page + 1))}" class="rm-pagination-btn${page >= pages ? " disabled" : ""}">Next &#8594;</a>`,
  ].join("") : "";

  const body = rows.map((row) => `<tr class="rm-row">
      <td style="text-align:center;"><input type="checkbox" value="${Number(row.lead_id)}" aria-label="Select lead ${Number(row.lead_id)}"></td>
      ${inbox.columns.map((c) => `<td>${c.cell(row)}</td>`).join("")}
    </tr>`).join("\n");

  return `<div class="rm-wrap">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;gap:12px;flex-wrap:wrap;">
      <h2 class="rm-title" style="margin:0">${escapeHtml(inbox.title)}</h2>
      <div style="display:flex;gap:10px;align-items:center;">
        <span class="rm-pagination-summary"><b id="lead-selected">0</b> items selected</span>
        <select class="rm-select" id="lead-actions" disabled aria-label="Actions"><option value="">Actions</option><option value="mailerlite">Send to MailerLite</option></select>
        <button type="button" class="rm-btn-ghost" id="lead-submit" disabled title="MailerLite submit is not built yet">Submit</button>
      </div>
    </div>
    <form class="rm-filters" method="get" action="${base}">
      <div class="rm-search">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
        <input type="search" name="q" value="${escapeHtml(search)}" autocomplete="off" placeholder="Search..." />
      </div>
      <select class="rm-select" name="status" onchange="this.form.submit()" aria-label="Status">
        <option value="">All Status</option>${Object.entries(inbox.statuses).map(([v, l]) => `<option value="${v}"${v === statusFilter ? " selected" : ""}>${l}</option>`).join("")}
      </select>
      <select class="rm-select" name="limit" onchange="this.form.submit()" aria-label="Records per page">
        ${pageSizes.map((n) => `<option value="${n}"${n === limit ? " selected" : ""}>${n} per page</option>`).join("")}
      </select>
    </form>
    <div style="overflow-x:auto;">
    <table class="rm-table" id="rm-table">
      <thead><tr><th style="width:34px;text-align:center;"><input type="checkbox" id="lead-all" aria-label="Select all leads on this page"></th>${inbox.columns.map((c) => `<th>${escapeHtml(c.label)}</th>`).join("")}</tr></thead>
      <tbody>${body || `<tr><td colspan="${inbox.columns.length + 1}" style="text-align:center;color:var(--t5, #64748b);padding:24px;">No records found.</td></tr>`}</tbody>
    </table>
    </div>
    <div class="rm-pagination" style="display:flex;justify-content:space-between;align-items:center;margin-top:16px;gap:12px;flex-wrap:wrap;">
      <span class="rm-pagination-summary">Showing <b>${from}-${to}</b> of <b>${Number(total).toLocaleString("en-US")}</b> records</span>
      <div class="rm-pagination-buttons" style="display:flex;gap:6px;align-items:center;">${pager}</div>
    </div>
  </div>`;
}
