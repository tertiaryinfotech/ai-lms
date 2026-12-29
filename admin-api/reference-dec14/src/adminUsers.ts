// Users in the admin: the three role views of rolemanagement/management.phtml — Manage Learners (?role=learner),
// Manage Trainers (?role=trainer) and Admin Users (?role=admin).
//
// Rules copied from the PHP page:
//  - Staff come from admin_user; storefront learners from customer_entity. Pure-learner shadow accounts
//    (their only role is 'learner') are left out of the staff views.
//  - Learners are shown for the active branch only (the Singapore default), with the branch read from the
//    store code, else from the email (rm_inferStoreFromEmail).
//  - Learners are ordered by their first order (newest first); staff by first name.

import { escapeHtml } from "./emailTemplate.js";
import { q } from "./db.js";
import { readFileSync } from "node:fs";
import { fill } from "./adminClassData.js";
import { learnerMailerLiteStatuses, type MailerLiteStatus } from "./adminLearnerMailerLite.js";
import { trainerSyncHtml } from "./adminTrainerSync.js";

const kpis = readFileSync(new URL("./snippets/admin/users-kpis.html", import.meta.url), "utf8");
const mailerBar = readFileSync(new URL("./snippets/admin/users-mailerlite.html", import.meta.url), "utf8");

export const userViews = ["learner", "trainer", "admin"] as const;
export type UserView = (typeof userViews)[number];
const pageSize = 50;
const roleOrder = ["learner", "trainer", "developer", "marketing", "admin", "training_provider", "franchise_admin"];
const roleLabel: Record<string, string> = {
  learner: "Learner", trainer: "Trainer", developer: "Developer", marketing: "Marketing", admin: "Admin",
  training_provider: "Training Provider", franchise_admin: "Franchise Admin",
};
const roleColor: Record<string, [string, string, string]> = {
  learner: ["rgba(245,158,11,.12)", "#f59e0b", "#f59e0b"], trainer: ["rgba(16,185,129,.12)", "#10b981", "#10b981"],
  developer: ["rgba(6,182,212,.12)", "#06b6d4", "#06b6d4"], marketing: ["rgba(168,85,247,.12)", "#a855f7", "#a855f7"],
  admin: ["rgba(239,68,68,.12)", "#ef4444", "#ef4444"], training_provider: ["rgba(59,130,246,.12)", "#3b82f6", "#3b82f6"],
  franchise_admin: ["#1f2937", "#94a3b8", "#64748b"],
};
const titles: Record<UserView, string> = { learner: "Manage Learners", trainer: "Manage Trainers", admin: "Admin Users" };

const dmy = (day: string | null) => {
  if (!day) return "—";
  const [y, m, d] = day.split("-").map(Number);
  return `${String(d).padStart(2, "0")} ${new Date(Date.UTC(y, m - 1, d)).toLocaleString("en-US", { month: "short", timeZone: "UTC" })} ${y}`;
};

/** Row actions for staff (RolemanagementController: edit, enable / disable, delete). Your own account has none. */
function actions(p: Person, actorId: number, view: UserView) {
  const id = Number(p.key.slice(1));
  if (id === actorId) return `<td><span style="color:var(--t5, #64748b);font-size:12px;">your account</span></td>`;
  return `<td><div class="rm-actions" style="display:flex;gap:8px;align-items:center;">
    <a href="${view === "trainer" ? `/adminlogin/rolemanagement/index/?role=trainer&amp;trainer_id=${id}` : `/adminlogin/rolemanagement/user/?id=${id}`}" class="rm-icon rm-icon-edit" title="Edit" aria-label="Edit">Edit</a>
    <form method="post" action="/adminlogin/rolemanagement/${view === "trainer" && !p.active ? "approve-trainer" : "toggle"}/" style="display:inline;margin:0;">
      <input type="hidden" name="user_id" value="${id}"><input type="hidden" name="view" value="${view}"><button type="submit" class="rm-icon rm-icon-disable" style="background:none;border:none;color:inherit;cursor:pointer;">${p.active ? "Disable" : view === "trainer" ? "Approve" : "Enable"}</button>
    </form>
    <form method="post" action="/adminlogin/rolemanagement/delete/" style="display:inline;margin:0;" onsubmit="return confirm('Delete this user? This cannot be undone.');">
      <input type="hidden" name="user_id" value="${id}"><button type="submit" class="rm-icon rm-icon-delete" title="Delete" style="background:none;border:none;color:#f87171;cursor:pointer;">Delete</button>
    </form>
  </div></td>`;
}

/** rm_inferStoreFromEmail: the branch a person belongs to, from the store code or the email. */
export function inferStoreFromEmail(email: string) {
  const e = email.toLowerCase().trim();
  if (e === "") return "SG";
  const brand = e.match(/tertiarycourses(?:\.com)?\.(my|gh|ng|in|sg)(?:@|$)/);
  if (brand) return brand[1].toUpperCase();
  for (const [suffix, code] of [[".com.sg", "SG"], [".com.my", "MY"], [".com.gh", "GH"], [".com.ng", "NG"], [".co.in", "IN"]] as const) {
    if (e.endsWith(suffix)) return code;
  }
  return "SG";
}

const roleChips = (roles: string[]) => roles
  .slice()
  .sort((a, b) => (roleOrder.indexOf(a) + 1 || 99) - (roleOrder.indexOf(b) + 1 || 99))
  .map((role) => {
    const [bg, color, dot] = roleColor[role] ?? ["#1f2937", "#94a3b8", "#64748b"];
    return `<span class="rm-badge" style="background:${bg};color:${color};"><span class="rm-badge-dot" style="background:${dot};"></span> ${escapeHtml(roleLabel[role] ?? role)} </span>`;
  }).join(" ");

const statusCell = (active: boolean) => active ? `<span class="rm-status rm-status-active">Active</span>` : `<span class="rm-status rm-status-disabled">Disabled</span>`;

type Person = { key: string; name: string; email: string; tel: string; created: string; roles: string[]; active: boolean; sortName: string; store?: string };

async function staff(view: "trainer" | "admin") {
  const rows = await q<any>(
    `SELECT u.user_id, u.firstname, u.lastname, u.email, u.tel, u.is_active, DATE_FORMAT(u.created, '%Y-%m-%d') created_day,
            GROUP_CONCAT(r.role_code ORDER BY r.role_code) roles
       FROM admin_user u LEFT JOIN mmd_user_role_map r ON r.user_id = u.user_id
      GROUP BY u.user_id
     HAVING roles IS NULL OR roles <> 'learner'
      ORDER BY u.firstname`,
  );
  return rows.map((u): Person => ({
    key: `u${u.user_id}`, name: `${u.firstname ?? ""} ${u.lastname ?? ""}`.trim(), email: u.email, tel: u.tel ?? "", created: u.created_day,
    roles: u.roles ? String(u.roles).split(",") : [], active: Number(u.is_active) === 1, sortName: "",
  })).filter((p) => view === "admin" ? p.roles.includes("admin") : p.roles.includes("trainer"));
}

async function learners(ids?: number[]) {
  const rows = await q<any>(
    `SELECT ce.entity_id, ce.email, ce.is_active, ce.store_id,
            (SELECT v.value FROM customer_entity_varchar v JOIN eav_attribute a ON a.attribute_id = v.attribute_id AND a.attribute_code = 'firstname' AND a.entity_type_id = 1 WHERE v.entity_id = ce.entity_id LIMIT 1) firstname,
            (SELECT v.value FROM customer_entity_varchar v JOIN eav_attribute a ON a.attribute_id = v.attribute_id AND a.attribute_code = 'lastname' AND a.entity_type_id = 1 WHERE v.entity_id = ce.entity_id LIMIT 1) lastname,
            DATE_FORMAT(COALESCE(ord.first_order_at, ce.created_at), '%Y-%m-%d') created_day, ord.last_store_id, ord.first_order_at
       FROM customer_entity ce
       LEFT JOIN (
           SELECT o.customer_id, MIN(o.created_at) first_order_at,
                  SUBSTRING_INDEX(GROUP_CONCAT(o.store_id ORDER BY o.created_at DESC), ',', 1) last_store_id
             FROM sales_flat_order o WHERE o.customer_id IS NOT NULL GROUP BY o.customer_id
       ) ord ON ord.customer_id = ce.entity_id
      ${ids ? "WHERE ce.entity_id IN (?)" : ""}
      ORDER BY COALESCE(ord.first_order_at, ce.created_at) DESC`, ids ? [ids] : [],
  );
  const stores = await q<any>("SELECT store_id, code FROM core_store");
  const branchOf = new Map<number, string>();
  const aliases: Record<string, string> = { DEFAULT: "SG", ADMIN: "SG", SINGAPORE: "SG", MALAYSIA: "MY", GHANA: "GH", NIGERIA: "NG", INDIA: "IN", BHUTAN: "BT" };
  for (const s of stores) {
    const code = String(s.code).toUpperCase();
    branchOf.set(Number(s.store_id), aliases[code] ?? code);
  }
  return rows.map((c): Person & { branch: string; store: string } => ({
    key: `c${c.entity_id}`, name: `${c.firstname ?? ""} ${c.lastname ?? ""}`.trim(), email: c.email, tel: "", created: c.created_day,
    roles: ["learner"], active: Number(c.is_active) === 1, sortName: "",
    store: branchOf.get(Number(c.last_store_id ?? c.store_id)) ?? "",
    branch: (() => {
      const branch = branchOf.get(Number(c.last_store_id ?? c.store_id)) ?? "";
      return ["SG", "MY", "GH", "NG", "IN", "BT"].includes(branch) ? branch : inferStoreFromEmail(c.email);
    })(),
  })).filter((p) => p.branch === "SG");
}
export const learnersForSubmission = (ids: number[]) => ids.length ? learners(ids) : Promise.resolve([]);

function mailerStatus(status?: MailerLiteStatus) {
  if (status?.status === "submitted") return `<input type="checkbox" disabled checked aria-label="Submitted to MailerLite" title="Submitted to MailerLite ${dmy(status.submitted_day)}">`;
  const label = status?.status === "unsubscribed" ? "Unsubscribed" : status?.status === "blocked" ? "Blocked"
    : status?.status === "excluded" ? "Excluded" : "";
  return label ? `<span class="rm-badge">${label}</span>` : '<input type="checkbox" disabled aria-label="Not submitted to MailerLite">';
}

export async function usersPageHtml(view: UserView, params: { page?: string; q?: string; status?: string; msg?: string }, actorId = 0) {
  const people: Person[] = view === "learner" ? await learners() : await staff(view);
  const active = people.filter((person) => person.active).length;
  const search = (params.q ?? "").trim().toLowerCase();
  const status = params.status === "1" || params.status === "0" ? params.status : "";
  const filtered = people.filter((p) => (!search || p.name.toLowerCase().includes(search) || p.email.toLowerCase().includes(search))
    && (status === "" || (status === "1") === p.active));
  const total = filtered.length;
  const pages = total > 0 ? Math.ceil(total / pageSize) : 1;
  const page = Math.min(Math.max(1, Number(params.page) || 1), pages);
  const slice = filtered.slice((page - 1) * pageSize, page * pageSize);
  const learnerView = view === "learner";
  const statuses = learnerView ? await learnerMailerLiteStatuses(slice.map((p) => p.email.toLowerCase())) : new Map<string, MailerLiteStatus>();
  const body = slice.map((p) => {
    const submission = statuses.get(p.email.toLowerCase());
    const selectable = !submission || submission.status === "excluded";
    return `<tr class="rm-row">
      ${learnerView ? `<td style="text-align:center;">${selectable ? `<input type="checkbox" class="ml-cb" value="${Number(p.key.slice(1))}" aria-label="Select ${escapeHtml(p.name || p.email)}">` : ""}</td>` : ""}
      <td><span class="rm-name">${escapeHtml(p.name || "(no name)")}</span></td>
      <td><span class="rm-email">${escapeHtml(p.email)}</span></td>
      <td><span class="rm-email">${p.tel ? escapeHtml(p.tel) : `<span style="color:var(--t5, #475569)">—</span>`}</span></td>
      <td><span class="rm-email" style="font-variant-numeric:tabular-nums">${dmy(p.created)}</span></td>
      <td><div class="rm-roles">${roleChips(p.roles)}</div></td>
      <td>${statusCell(p.active)}</td>
      ${learnerView ? `<td style="text-align:center;">${mailerStatus(submission)}</td><td><div class="rm-actions">
        <a href="/adminlogin/customer/edit/id/${Number(p.key.slice(1))}/" class="rm-icon rm-icon-edit" title="Edit Learner" aria-label="Edit Learner">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg></a></div></td>`
        : actions(p, actorId, view)}
    </tr>`;
  }).join("\n");
  const pagerNumbers = [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const link = (p: number) => {
    const u = new URLSearchParams({ role: view });
    if (params.q?.trim()) u.set("q", params.q.trim());
    if (status) u.set("status", status);
    if (p > 1) u.set("page", String(p));
    return `/adminlogin/rolemanagement/index/?${u}`;
  };
  let last = 0;
  const numbers = pagerNumbers.map((n) => {
    const gap = last && n - last > 1 ? `<span class="rm-pagination-ellipsis">…</span>` : "";
    last = n;
    return `${gap}<a href="${link(n)}" class="rm-pagination-btn${n === page ? " active" : ""}">${n}</a>`;
  }).join("");
  const pager = pages > 1 ? `<a href="${link(Math.max(1, page - 1))}" class="rm-pagination-btn${page <= 1 ? " disabled" : ""}">&#8592; Prev</a>${numbers}`
    + `<a href="${link(Math.min(pages, page + 1))}" class="rm-pagination-btn${page >= pages ? " disabled" : ""}">Next &#8594;</a>` : "";
  const summary = total === 0 ? "No users" : `Showing ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total.toLocaleString("en-US")}`;
  return `<div class="rm-wrap">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
      <h2 class="rm-title" style="margin:0">${titles[view]}</h2>
      ${learnerView ? "" : `<a href="/adminlogin/rolemanagement/user/" style="padding:8px 18px;background:#2563eb;color:#fff !important;border-radius:8px;font-size:13px;font-weight:600;text-decoration:none !important;">+ Add ${view === "trainer" ? "Trainer" : "User"}</a>`}
    </div>
    ${view !== "admin" ? fill(kpis, { TOTAL: people.length.toLocaleString("en-US"), ACTIVE: active.toLocaleString("en-US"),
      INACTIVE: (people.length - active).toLocaleString("en-US"), NOUN: learnerView ? "Learners" : "Trainers" }) : ""}
    ${view === "trainer" ? await trainerSyncHtml() : ""}
    ${view === "trainer" && active !== people.length ? `<div id="trainer-approval" class="trn-kpi-card" style="margin-bottom:16px">
      <a href="/adminlogin/rolemanagement/index/?role=trainer&amp;status=0">Trainer sign-ups to approve (${people.length - active})</a>
    </div>` : ""}
    ${params.msg ? `<p class="${/success|^Trainer approved\.$/i.test(params.msg) ? "success-msg" : "error-msg"}" role="status">${escapeHtml(params.msg)}</p>` : ""}
    <form class="rm-filters" method="get" action="/adminlogin/rolemanagement/index/">
      <input type="hidden" name="role" value="${view}">
      <div class="rm-search">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
        <input type="search" name="q" value="${escapeHtml(params.q ?? "")}" autocomplete="off" placeholder="Search by name or email..." />
      </div>
      <select class="rm-select" name="status" onchange="this.form.submit()">
        <option value="">All Status</option><option value="1"${status === "1" ? " selected" : ""}>Active</option><option value="0"${status === "0" ? " selected" : ""}>Disabled</option>
      </select>
    </form>
    ${learnerView ? mailerBar : ""}
    <div style="overflow-x:auto;">
    <table class="rm-table" id="rm-table">
      <thead><tr>${learnerView ? '<th style="width:34px;text-align:center;"><input type="checkbox" id="ml-all" aria-label="Select all unsubmitted learners on this page"></th>' : ""}<th>Full Name</th><th>Email</th><th>Tel</th><th>Created</th><th>Roles</th><th>Status</th>${learnerView ? "<th>MailerLite</th>" : ""}<th>Actions</th></tr></thead>
      <tbody>${body || `<tr><td colspan="${learnerView ? 9 : 7}" style="text-align:center;color:var(--t5, #64748b);padding:24px;">No users match these filters.</td></tr>`}</tbody>
    </table>
    </div>
    <div class="rm-pagination" style="display:flex;justify-content:space-between;align-items:center;margin-top:16px;gap:12px;flex-wrap:wrap;">
      <span class="rm-pagination-summary">${summary}</span>
      <div class="rm-pagination-buttons" style="display:flex;gap:6px;align-items:center;">${pager}</div>
    </div>
  </div>`;
}

