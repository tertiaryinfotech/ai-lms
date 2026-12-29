// /adminlogin/dashboard (Admin Dashboard): the staff sign-in and the admin dashboard panel of
// dashboard/index.phtml. KPI counts use the same rules as the PHP page: a class is read from its "Course Date"
// option label (store-local date), "completed" is limited to the last 90 days, and trainers are "assigned" when
// the course's trainers attribute is set. Templates: snippets/admin/*.html (the PHP markup as rendered).

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { q, STORE_ID } from "./db.js";
import { escapeHtml } from "./emailTemplate.js";
import { formatCurrency } from "./currency.js";
import { phpUnserialize, type PhpData } from "./phpUnserialize.js";
import { readAdminSession } from "./adminSession.js";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "snippets/admin");
const read = (file: string) => readFileSync(path.join(dir, file), "utf8");
export const adminTemplates = {
  login: read("login.html"), loginHead: read("login-head.html"), sidebar: read("shell-sidebar.html"),
  topbar: read("shell-topbar.html"), dashboard: read("dashboard.html"),
};

/** Roles that may sign in at /adminlogin (the admin dashboard is the one built so far). */
const staffRoles = ["admin", "training_provider", "franchise_admin", "developer", "marketing", "trainer"];

export async function staffAccount(userId: number | null) {
  if (!userId) return null;
  const [user] = await q<{ user_id: number; email: string; firstname: string; lastname: string; is_active: number }>(
    "SELECT user_id, email, firstname, lastname, is_active FROM admin_user WHERE user_id = ?", [userId],
  );
  if (!user || Number(user.is_active) !== 1) return null;
  const roles = (await q<{ role_code: string }>("SELECT role_code FROM mmd_user_role_map WHERE user_id = ?", [userId])).map((r) => r.role_code);
  const staff = roles.filter((role) => staffRoles.includes(role));
  return staff.length ? { id: user.user_id, email: user.email, name: `${user.firstname} ${user.lastname}`.trim(), roles: staff } : null;
}

export async function currentStaff(cookieHeader: string | undefined) {
  return staffAccount(readAdminSession(cookieHeader));
}

const storeCode = async () => (await q<{ code: string }>("SELECT code FROM core_store WHERE store_id = ?", [STORE_ID]))[0]?.code ?? "";
export const storeToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
// Date.UTC rolls an impossible day over (31 Feb -> 3 Mar), as PHP's strtotime does; Date.parse would give NaN.
const ymd = (date: string) => { const [y, m, d] = date.split("-").map(Number); return Date.UTC(y, m - 1, d); };
const months: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
/** "24 Apr 2027" or "24/25 Apr 2027" -> [start, end] as YYYY-MM-DD (the PHP KPI regex). */
function labelRange(label: string): [string, string] | null {
  const m = label.match(/(\d{1,2})(?:\/(\d{1,2}))?\s+([A-Za-z]{3,})\s+(\d{4})/);
  if (!m) return null;
  const month = months[m[3].slice(0, 3).toLowerCase()];
  if (!month) return null;
  const iso = (day: string) => new Date(Date.UTC(Number(m[4]), month - 1, Number(day))).toISOString().slice(0, 10);
  return [iso(m[1]), iso(m[2] ?? m[1])];
}

async function kpis() {
  const today = storeToday();
  // Branchscope: the dashboard counts the courses on the active store's website (Singapore by default).
  const sessions = await q<{ product_id: number; label: string }>(
    `SELECT cpo.product_id, ott.title label FROM catalog_product_option cpo
       JOIN core_store st ON st.store_id = ?
       JOIN catalog_product_website pwx ON pwx.product_id = cpo.product_id AND pwx.website_id = st.website_id
       JOIN catalog_product_option_title ot ON ot.option_id = cpo.option_id AND ot.store_id = 0
       JOIN catalog_product_option_type_value ov ON ov.option_id = cpo.option_id
       JOIN catalog_product_option_type_title ott ON ott.option_type_id = ov.option_type_id AND ott.store_id = 0
      WHERE ot.title = 'Course Date'`, [STORE_ID],
  );
  const last90 = ymd(today) - 90 * 86400000;
  let ongoing = 0, upcoming = 0, completed = 0;
  const upcomingProducts = new Set<number>();
  for (const session of sessions) {
    const range = labelRange(session.label);
    if (!range) continue;
    const [start, end] = range.map(ymd);
    const now = ymd(today);
    if (start <= now && end >= now) ongoing++;
    else if (start > now) { upcoming++; upcomingProducts.add(session.product_id); }
    else if (start >= last90) completed++;
  }
  let assigned = 0;
  if (upcomingProducts.size) {
    const [attribute] = await q<{ attribute_id: number }>("SELECT attribute_id FROM eav_attribute WHERE entity_type_id = 4 AND attribute_code = 'trainers'");
    const ids = [...upcomingProducts].join(",");
    const [row] = await q<{ n: number }>(
      `SELECT COUNT(DISTINCT entity_id) n FROM catalog_product_entity_text WHERE attribute_id = ? AND entity_id IN (${ids}) AND value IS NOT NULL AND value <> ''`,
      [attribute?.attribute_id ?? 170],
    );
    assigned = Number(row?.n ?? 0);
  }
  return { ongoing, upcoming, completed, assigned, missing: Math.max(0, upcomingProducts.size - assigned) };
}

const badgeClass = (status: string) => `badge-${status.replace(/[^a-z]/gi, "").toLowerCase()}`;
const dmy = (utc: string) => {
  const [y, mo, d] = utc.slice(0, 10).split("-");
  return `${d}/${mo}/${y}`;
};
const trunc = (value: string, max: string) => `<td class="dash-summary-trunc" style="max-width:${max};" title="${escapeHtml(value)}">${escapeHtml(value)}</td>`;

async function latestRows() {
  const branch = ({ singapore: "SG", malaysia: "MY", ghana: "GH" } as Record<string, string>)[await storeCode()] ?? "";
  const orders = await q<any>(
    `SELECT o.entity_id, o.increment_id, DATE_FORMAT(o.created_at, '%Y-%m-%d') created_day, o.customer_email, o.customer_firstname, o.customer_lastname,
            o.subtotal, o.tax_amount, o.grand_total, o.status, o.order_currency_code,
            COALESCE(NULLIF(TRIM(CONCAT_WS(' ', ba.firstname, ba.lastname)), ''), TRIM(CONCAT_WS(' ', o.customer_firstname, o.customer_lastname))) billing_name,
            ba.telephone billing_tel,
            (SELECT GROUP_CONCAT(name SEPARATOR ', ') FROM sales_flat_order_item WHERE order_id = o.entity_id AND parent_item_id IS NULL) courses,
            (SELECT product_options FROM sales_flat_order_item WHERE order_id = o.entity_id AND parent_item_id IS NULL ORDER BY item_id LIMIT 1) options,
            (SELECT method FROM sales_flat_order_payment WHERE parent_id = o.entity_id LIMIT 1) method
       FROM sales_flat_order o LEFT JOIN sales_flat_order_address ba ON ba.entity_id = o.billing_address_id
      WHERE o.store_id = ? ORDER BY o.created_at DESC LIMIT 20`, [STORE_ID],
  );
  return orders.map((o) => {
    let courseDate = "";
    try {
      const data = o.options ? phpUnserialize(o.options) as Record<string, PhpData> : null;
      const option = (Array.isArray(data?.options) ? data.options as any[] : []).find((x) => x?.label === "Course Date");
      courseDate = String(option?.print_value ?? option?.value ?? "");
    } catch { /* unreadable options: no date */ }
    const status = String(o.status ?? "");
    const label = status.replace(/_/g, " ").replace(/^./, (c: string) => c.toUpperCase()).replace(/ /g, "_");
    const money = (n: string) => formatCurrency(o.order_currency_code, Number(n));
    const learner = String(o.billing_name || `${o.customer_firstname ?? ""} ${o.customer_lastname ?? ""}`.trim());
    return `<tr>
                        <td style="font-family:monospace;"><a href="/adminlogin/sales_order/view/order_id/${o.entity_id}/">${escapeHtml(o.increment_id)}</a></td>
                        <td>${dmy(o.created_day)}</td>
                        ${trunc(learner, "140px")}
                        ${trunc(o.customer_email, "180px")}
                        <td>${escapeHtml(o.billing_tel ?? "")}</td>
                        ${trunc(o.courses ?? "", "240px")}
                        <td>${escapeHtml(courseDate)}</td>
                        <td style="font-family:monospace;color:var(--t2, #cbd5e1);">${escapeHtml(branch)}</td>
                        <td style="text-align:right;">${money(o.subtotal)}</td>
                        <td style="text-align:right;color:var(--t4, #94a3b8);">${money(o.tax_amount)}</td>
                        <td style="text-align:right;font-weight:600;">${money(o.grand_total)}</td>
                        <td>${escapeHtml(o.method ?? "")}</td>
                        <td><span class="dash-badge ${badgeClass(status)}">${escapeHtml(label)}</span></td>
                    </tr>`;
  }).join("\n");
}

/** The dashboard panel (KPIs + Latest 20 Registrations), filled from the database. */
export async function dashboardPanel() {
  const [counts, rows, confirmed] = await Promise.all([kpis(), latestRows(), confirmedClasses()]);
  const n = (value: number) => value.toLocaleString("en-US");
  return adminTemplates.dashboard
    .replace("{{KPI_ONGOING}}", n(counts.ongoing)).replace("{{KPI_UPCOMING}}", n(counts.upcoming))
    .replace("{{KPI_COMPLETED}}", n(counts.completed)).replace("{{KPI_ASSIGNED}}", n(counts.assigned))
    .replace("{{KPI_MISSING}}", n(counts.missing)).replace("{{LATEST_ROWS}}", rows)
    .replace("{{CONFIRMED_TOTAL}}",n(confirmed.total)).replace("{{CONFIRMED_ROWS}}",confirmed.html);
}

async function confirmedClasses() {
  const where = `WHERE (cr.trainer_user_id>0 OR cr.trainer_option_id>0) AND cr.course_start_date IS NOT NULL
    AND COALESCE(cr.course_end_date,cr.course_start_date)>=?`;
  const today = storeToday();
  const [total,rows] = await Promise.all([
    q<{n:number}>(`SELECT COUNT(*) n FROM course_runs cr ${where}`,[today]),
    q<{run_id:number;class_id:string;sku:string;course:string;start:string;end:string;time:string;trainer:string;learners:number;mode:number}>(`SELECT
      cr.run_id,cr.class_id,COALESCE(NULLIF(TRIM(p.sku),''),cr.course_sku) sku,COALESCE(n.value,cr.course_sku) course,
      DATE_FORMAT(cr.course_start_date,'%d %b %Y') start,DATE_FORMAT(cr.course_end_date,'%d %b %Y') end,
      CONCAT_WS(' – ',TIME_FORMAT(cr.course_start_time,'%H:%i'),TIME_FORMAT(cr.course_end_time,'%H:%i')) time,
      COALESCE(NULLIF(TRIM(CONCAT_WS(' ',u.firstname,u.lastname)),''),o.value,'') trainer,cr.mode_of_training mode,
      (SELECT COUNT(*) FROM course_run_enrolments e WHERE e.run_id=cr.run_id) learners
      FROM course_runs cr LEFT JOIN catalog_product_entity p ON p.entity_id=cr.product_id
      LEFT JOIN catalog_product_entity_varchar n ON n.entity_id=cr.product_id AND n.store_id=0
        AND n.attribute_id=(SELECT attribute_id FROM eav_attribute WHERE entity_type_id=4 AND attribute_code='name')
      LEFT JOIN admin_user u ON u.user_id=cr.trainer_user_id
      LEFT JOIN eav_attribute_option_value o ON o.option_id=cr.trainer_option_id AND o.store_id=0
      ${where} ORDER BY cr.course_start_date,cr.course_start_time,cr.class_id LIMIT 50`,[today]),
  ]);
  const types = ["","Classroom","Online","Asynchronous","Blended"];
  return {
    total:total[0]?.n ?? 0,
    html:rows.map((r) => `<tr><td><a href="/adminlogin/dashboard/?panel=assign_learner&amp;run_id=${r.run_id}">${escapeHtml(r.class_id??"")}</a></td>
      ${[r.course,r.sku,types[r.mode]||"—",r.start,r.end,r.time,r.trainer,String(r.learners),"Confirmed"].map((v) => `<td>${escapeHtml(v??"—")}</td>`).join("")}</tr>`).join("")
      || '<tr><td colspan="10" class="dash-summary-empty">No confirmed classes from today onwards.</td></tr>',
  };
}

/** Sidebar + header for a signed-in staff member. Links to pages not ported yet still point at /adminlogin/. */
export function adminShell(staff: { email: string; roles?: string[] }, now = new Date()) {
  const sg = new Date(now.getTime() + 8 * 3600 * 1000);
  const date = sg.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" }).replace(",", "");
  const time = sg.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "UTC" });
  const topbar = adminTemplates.topbar.replace("{{EMAIL}}", escapeHtml(staff.email)).replace("{{DATE}}", date).replace("{{TIME}}", time);
  const navs = [
    ["admin","admin-custom"],["training_provider","superadmin-custom"],["franchise_admin","franchise"],
    ["developer","developer"],["marketing","marketing"],["trainer","trainer"],
  ];
  const selected = navs.find(([role]) => staff.roles?.includes(role))?.[1] ?? "admin-custom";
  const sidebar = adminTemplates.sidebar
    .replace(/id="sidebar-nav-([a-z-]+)" style="[^"]*"/g, (_, id: string) =>
      `id="sidebar-nav-${id}" style="${id === selected ? "" : "display:none;"}"`)
    .replaceAll("/mmd/customoptions_options/", "/adminlogin/customoptions_options/");
  return { sidebar, topbar };
}

/** The admin page shell (page.phtml): sidebar, header, the content in the main column, and the footer. */
export function adminPage(staff: { email: string; roles?: string[] }, content: string) {
  const shell = adminShell(staff);
  return `<div class="wrapper admin-sidebar-layout"><aside class="admin-sidebar" id="admin-sidebar">${shell.sidebar.replace(/^<aside[^>]*>/, "")}`
    + `<div class="admin-main">${shell.topbar}<div class="middle" id="anchor-content"><div id="page:main-container">${content}</div></div>`
    + `<div class="admin-page-footer">Powered by <strong>Tertiary Infotech Academy Pte Ltd</strong></div></div></div>`;
}
