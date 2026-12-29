// Reviews, Featured Reviews, Ratings and Funding Tags in the admin (Catalog menu), read-only lists.
// Matches the PHP grids: app/code/local/MMD/Adminhtml/Block/Review/Grid.php (column order and per-rating
// columns), app/code/local/MMD/Reviews (featured page) and the stock Magento tag and rating grids.
//
// Scope: the Singapore store (store 1), as the PHP grids show. Write actions (status, featured toggles,
// mass actions, edit forms) are not built yet.

import { escapeHtml } from "./emailTemplate.js";
import { q } from "./db.js";

const storeId = 1;
const pageSize = 20;
const storeZone = "Asia/Singapore";

type Row = Record<string, any>;

const dateTime = (utc: string | null) => {
  if (!utc) return "";
  const at = new Date(`${utc}Z`);
  const day = at.toLocaleDateString("en-US", { timeZone: storeZone, month: "short", day: "numeric", year: "numeric" });
  const time = at.toLocaleTimeString("en-US", { timeZone: storeZone, hour: "numeric", minute: "2-digit", second: "2-digit" });
  return `${day} ${time}`;
};

/** Short column header for a rating question (MMD Review Grid::_shortRatingLabel). */
function ratingLabel(code: string, id: number) {
  const c = code.toLowerCase();
  const map: [string, string][] = [
    ["expect", "Expectation"], ["trainer", "Trainer"], ["knowledge", "Trainer"], ["environment", "Environment"],
    ["venue", "Venue"], ["material", "Material"], ["content", "Content"], ["overall", "Overall"],
    ["recommend", "Recommend"], ["pace", "Pace"], ["support", "Support"],
  ];
  return map.find(([needle]) => c.includes(needle))?.[1] ?? `Q${id}`;
}

/** Review rows in the Singapore store, joined to the course name and SKU, with the store's title and nickname. */
const reviewFrom = `FROM review r
  JOIN review_store rs ON rs.review_id = r.review_id AND rs.store_id = ${storeId}
  LEFT JOIN review_detail d1 ON d1.review_id = r.review_id AND d1.store_id = ${storeId}
  LEFT JOIN review_detail d0 ON d0.review_id = r.review_id AND d0.store_id = 0
  LEFT JOIN review_status st ON st.status_id = r.status_id
  JOIN catalog_product_entity p ON p.entity_id = r.entity_pk_value AND r.entity_id = 1
  LEFT JOIN catalog_product_entity_varchar pn ON pn.entity_id = p.entity_id AND pn.store_id = 0
       AND pn.attribute_id = (SELECT attribute_id FROM eav_attribute WHERE attribute_code = 'name' AND entity_type_id = 4 LIMIT 1)`;
const reviewCols = `r.review_id, r.created_at, r.is_featured, r.status_id, st.status_code,
  COALESCE(d1.title, d0.title) title, COALESCE(d1.nickname, d0.nickname) nickname,
  COALESCE(d1.customer_id, d0.customer_id) customer_id, pn.value course, p.sku sku`;

/** Rating questions in position order (Review Grid rating columns). */
async function ratingQuestions() {
  return q<{ rating_id: number; rating_code: string; position: number }>(
    "SELECT rating_id, rating_code, position FROM rating ORDER BY position, rating_id",
  );
}

async function votesFor(reviewIds: number[]) {
  if (!reviewIds.length) return new Map<number, Map<number, number>>();
  const rows = await q<{ review_id: number; rating_id: number; value: number }>(
    "SELECT review_id, rating_id, value FROM rating_option_vote WHERE review_id IN (?)", [reviewIds],
  );
  const byReview = new Map<number, Map<number, number>>();
  for (const r of rows) {
    const m = byReview.get(Number(r.review_id)) ?? new Map<number, number>();
    m.set(Number(r.rating_id), Number(r.value));
    byReview.set(Number(r.review_id), m);
  }
  return byReview;
}

const statusLabel: Record<string, string> = { Approved: "Approved", Pending: "Pending", "Not Approved": "Not Approved" };
const esc = (value: unknown) => (value == null || value === "" ? "" : escapeHtml(String(value)));
const pagerHtml = (base: string, params: URLSearchParams, page: number, pages: number) => {
  if (pages <= 1) return "";
  const link = (p: number) => {
    const u = new URLSearchParams(params);
    if (p > 1) u.set("page", String(p)); else u.delete("page");
    return `${base}?${u}`;
  };
  return [
    `<a href="${link(Math.max(1, page - 1))}" class="rm-pagination-btn${page <= 1 ? " disabled" : ""}">&#8592; Prev</a>`,
    ...Array.from({ length: pages }, (_, i) => i + 1)
      .filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 1)
      .map((n) => `<a href="${link(n)}" class="rm-pagination-btn${n === page ? " active" : ""}">${n}</a>`),
    `<a href="${link(Math.min(pages, page + 1))}" class="rm-pagination-btn${page >= pages ? " disabled" : ""}">Next &#8594;</a>`,
  ].join("");
};
const summaryHtml = (from: number, to: number, total: number, noun: string) =>
  `<span class="rm-pagination-summary">Showing <b>${from}-${to}</b> of <b>${total.toLocaleString("en-US")}</b> ${noun}</span>`;
const shell = (title: string, controls: string, body: string, pagerBlock: string) => `<div class="rm-wrap">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;gap:12px;flex-wrap:wrap;">
      <h2 class="rm-title" style="margin:0">${escapeHtml(title)}</h2>${controls}
    </div>
    ${body}
    <div class="rm-pagination" style="display:flex;justify-content:space-between;align-items:center;margin-top:16px;gap:12px;flex-wrap:wrap;">
      ${pagerBlock}
    </div>
  </div>`;

/** Catalog > Reviews & Ratings: All Reviews, Pending Reviews and Featured Reviews. */
export async function reviewsPageHtml(view: "all" | "pending" | "featured", params: { q?: string; status?: string; page?: string }) {
  const search = (params.q ?? "").trim();
  const where: string[] = [];
  const args: unknown[] = [];
  if (view === "pending") where.push("r.status_id = 2");
  if (view === "featured") where.push("r.is_featured = 1");
  if (view === "all" && ["1", "2", "3"].includes(params.status ?? "")) { where.push("r.status_id = ?"); args.push(Number(params.status)); }
  if (search) {
    where.push("(COALESCE(d1.title, d0.title) LIKE ? OR COALESCE(d1.nickname, d0.nickname) LIKE ? OR pn.value LIKE ? OR p.sku LIKE ?)");
    args.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const [{ n: total }] = await q<{ n: number }>(`SELECT COUNT(*) n ${reviewFrom} ${whereSql}`, args);
  // The featured list is one page in PHP (25 rows); the other lists page 20 at a time.
  const size = view === "featured" ? Math.max(pageSize, Number(total)) : pageSize;
  const pages = Math.max(1, Math.ceil(Number(total) / size));
  const page = Math.min(Math.max(1, Number(params.page) || 1), pages);
  const rows = await q<Row>(`SELECT ${reviewCols} ${reviewFrom} ${whereSql} ORDER BY r.created_at DESC, r.review_id DESC LIMIT ? OFFSET ?`,
    [...args, size, (page - 1) * size]);
  const ids = rows.map((r) => Number(r.review_id));
  const votes = await votesFor(ids);
  const questions = view === "featured" ? [] : await ratingQuestions();
  const base = view === "all" ? "/adminlogin/catalog_product_review/index/" : view === "pending" ? "/adminlogin/catalog_product_review/pending/" : "/adminlogin/featuredreviews/index/";
  const pagerParams = new URLSearchParams();
  if (search) pagerParams.set("q", search);
  if (view === "all" && params.status) pagerParams.set("status", params.status);
  const from = Number(total) === 0 ? 0 : (page - 1) * size + 1;
  const to = Math.min(page * size, Number(total));

  let heads: string;
  let body: string;
  if (view === "featured") {
    heads = ["Date", "Learner", "Course", "Course Code", "Rating", "Review", "Status", "Actions"].map((h) => `<th>${h}</th>`).join("");
    body = rows.map((r) => {
      const v = votes.get(Number(r.review_id)) ?? new Map<number, number>();
      const avg = v.size ? ([...v.values()].reduce((a, b) => a + b, 0) / v.size).toFixed(1) : "";
      return `<tr class="rm-row"><td>${esc(dateTime(r.created_at))}</td><td>${esc(r.nickname)}</td><td>${esc(r.course)}</td>
        <td>${esc(r.sku)}</td><td>${avg ? `${avg}/5` : ""}</td><td>${esc(r.title)}</td><td>${esc(statusLabel[r.status_code] ?? r.status_code)}</td>
        <td><span class="rm-badge">Remove from featured</span></td></tr>`;
    }).join("\n");
  } else {
    const showStatus = view === "all";
    heads = ["ID", "Created On", "Nickname", "Course Title", "Course Code", "Review Summary",
      ...questions.map((k) => ratingLabel(k.rating_code, Number(k.rating_id))), "Type", ...(showStatus ? ["Status"] : []), "Featured", "Actions",
    ].map((h) => `<th>${h}</th>`).join("");
    body = rows.map((r) => {
      const v = votes.get(Number(r.review_id)) ?? new Map<number, number>();
      const cells = questions.map((k) => `<td style="text-align:center">${v.get(Number(k.rating_id)) ?? ""}</td>`).join("");
      return `<tr class="rm-row"><td>${Number(r.review_id)}</td><td>${esc(dateTime(r.created_at))}</td><td>${esc(r.nickname)}</td>
        <td>${esc(r.course)}</td><td>${esc(r.sku)}</td><td>${esc(r.title)}</td>${cells}<td>${r.customer_id ? "Customer" : "Guest"}</td>
        ${showStatus ? `<td>${esc(statusLabel[r.status_code] ?? r.status_code)}</td>` : ""}
        <td>${r.is_featured ? "Yes" : "No"}</td><td><span class="rm-badge">Edit</span></td></tr>`;
    }).join("\n");
  }
  const titles = { all: "All Reviews", pending: "Pending Reviews", featured: "Featured Reviews" };
  const controls = `<form class="rm-filters" method="get" action="${base}" style="margin:0">
      <div class="rm-search"><input type="search" name="q" value="${escapeHtml(search)}" autocomplete="off" placeholder="Search..." /></div>
    </form>`;
  const table = `<div style="overflow-x:auto;"><table class="rm-table" id="rm-table"><thead><tr>${heads}</tr></thead>
    <tbody>${body || `<tr><td colspan="20" style="text-align:center;color:var(--t5, #64748b);padding:24px;">No records found.</td></tr>`}</tbody></table></div>`;
  return shell(titles[view], controls, table, `${summaryHtml(from, to, Number(total), "records")}<div class="rm-pagination-buttons" style="display:flex;gap:6px;align-items:center;">${pagerHtml(base, pagerParams, page, pages)}</div>`);
}

/** Catalog > Ratings: the rating questions (stock Magento rating grid). */
export async function ratingsPageHtml() {
  const rows = await ratingQuestions();
  const body = rows.map((r) => `<tr class="rm-row"><td>${Number(r.rating_id)}</td><td>${esc(r.rating_code)}</td>
    <td>${Number(r.position)}</td><td><span class="rm-badge">Edit</span></td></tr>`).join("\n");
  return shell("Ratings", "", `<div style="overflow-x:auto;"><table class="rm-table" id="rm-table"><thead><tr><th>ID</th><th>Rating Name</th><th>Sort Order</th><th>Actions</th></tr></thead>
    <tbody>${body || `<tr><td colspan="4" style="text-align:center;padding:24px;">No records found.</td></tr>`}</tbody></table></div>`,
    `<span class="rm-pagination-summary">Showing <b>1-${rows.length}</b> of <b>${rows.length}</b> records</span>`);
}

/** Catalog > Funding Tags: All Tags and Pending Tags (stock Magento tag grid; status 1 = enabled, 2 = pending). */
export async function tagsPageHtml(view: "all" | "pending", params: { q?: string; status?: string; page?: string }) {
  const search = (params.q ?? "").trim();
  const where: string[] = [];
  const args: unknown[] = [];
  if (view === "pending") where.push("t.status = 2");
  if (view === "all" && ["0", "1", "2"].includes(params.status ?? "")) { where.push("t.status = ?"); args.push(Number(params.status)); }
  if (search) { where.push("t.name LIKE ?"); args.push(`%${search}%`); }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const from = `FROM tag t LEFT JOIN tag_summary s ON s.tag_id = t.tag_id AND s.store_id = 0`;
  const [{ n: total }] = await q<{ n: number }>(`SELECT COUNT(*) n ${from} ${whereSql}`, args);
  const pages = Math.max(1, Math.ceil(Number(total) / pageSize));
  const page = Math.min(Math.max(1, Number(params.page) || 1), pages);
  const rows = await q<Row>(`SELECT t.tag_id, t.name, t.status, COALESCE(s.products, 0) products, COALESCE(s.customers, 0) customers
    ${from} ${whereSql} ORDER BY t.tag_id DESC LIMIT ? OFFSET ?`, [...args, pageSize, (page - 1) * pageSize]);
  const statusName: Record<number, string> = { 0: "Disabled", 1: "Enabled", 2: "Pending" };
  const base = view === "all" ? "/adminlogin/tag/index/" : "/adminlogin/tag/pending/";
  const pagerParams = new URLSearchParams();
  if (search) pagerParams.set("q", search);
  const body = rows.map((r) => `<tr class="rm-row"><td>${esc(r.name)}</td><td>${Number(r.products)}</td><td>${Number(r.customers)}</td>
    ${view === "all" ? `<td>${statusName[Number(r.status)] ?? r.status}</td>` : ""}<td><span class="rm-badge">Edit</span></td></tr>`).join("\n");
  const from2 = Number(total) === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, Number(total));
  const controls = `<form class="rm-filters" method="get" action="${base}" style="margin:0">
      <div class="rm-search"><input type="search" name="q" value="${escapeHtml(search)}" autocomplete="off" placeholder="Search..." /></div>
    </form>`;
  const table = `<div style="overflow-x:auto;"><table class="rm-table" id="rm-table"><thead><tr><th>Funding Tag</th><th>Courses</th><th>Customers</th>${view === "all" ? "<th>Status</th>" : ""}<th>Actions</th></tr></thead>
    <tbody>${body || `<tr><td colspan="5" style="text-align:center;color:var(--t5, #64748b);padding:24px;">No records found.</td></tr>`}</tbody></table></div>`;
  return shell(view === "all" ? "All Tags" : "Pending Tags", controls, table,
    `${summaryHtml(from2, to, Number(total), "records")}<div class="rm-pagination-buttons" style="display:flex;gap:6px;align-items:center;">${pagerHtml(base, pagerParams, page, pages)}</div>`);
}
