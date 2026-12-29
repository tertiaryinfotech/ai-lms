import { readFileSync } from "node:fs";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { q } from "./db.js";
import { escapeHtml as esc } from "./emailTemplate.js";
import { emailPattern, failure, field, fill, success, transaction } from "./adminClassData.js";
import { passwordHash } from "./learnerAccounts.js";

const snippet = (name: string) => readFileSync(new URL(`./snippets/admin/detail-learner-${name}.html`, import.meta.url), "utf8");
const overview = snippet("overview"), account = snippet("account");
const fields = ["prefix", "firstname", "middlename", "lastname", "suffix", "dob", "taxvat", "gender", "disable_auto_group_change"];
const kinds = ["varchar", "int", "datetime", "text"] as const;
type Values = Record<string, string>;
type Option = { id: number; name: string };
interface Customer extends RowDataPacket { entity_id: number; website_id: number; group_id: number; email: string; created_at: string; store_name: string; group_name: string; website_name: string }
interface Registration { number: string; ordered: string; status: string; total: string; currency: string; store: string }

async function attributes(entity: "customer_entity" | "customer_address_entity", entityType: string, ids: number[]) {
  if (!ids.length) return new Map<number, Values>();
  const data = await q<{ entity_id: number; attribute_code: string; value: string }>(kinds.map((kind) =>
    `SELECT v.entity_id, a.attribute_code, CAST(v.value AS CHAR) value FROM ${entity}_${kind} v
      JOIN eav_attribute a ON a.attribute_id = v.attribute_id JOIN eav_entity_type t ON t.entity_type_id = a.entity_type_id
      WHERE t.entity_type_code = ? AND v.entity_id IN (?) AND a.attribute_code <> 'password_hash'`,
  ).join(" UNION ALL "), kinds.flatMap(() => [entityType, ids]));
  const output = new Map<number, Values>();
  for (const row of data) {
    const values = output.get(row.entity_id) ?? {};
    values[row.attribute_code] = row.value;
    output.set(row.entity_id, values);
  }
  return output;
}

const options = (rows: Option[], id: number) => rows.map((row) =>
  `<option value="${row.id}"${Number(row.id) === id ? " selected" : ""}>${esc(row.name)}</option>`).join("");
const route = (id: number, tab = "") => `/adminlogin/customer/edit/id/${id}/${tab ? "?tab=" + tab : ""}`;
const date = (value: string | null | undefined) => {
  const point = new Date((value ?? "").slice(0, 19).replace(" ", "T") + "Z");
  if (!Number.isFinite(point.getTime())) return "—";
  const day = point.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
  return day + " " + point.toLocaleTimeString("en-US", { timeZone: "UTC" });
};
const money = (value: string | number, currency: string) => {
  const amount = Number(value);
  return /^[A-Z]{3}$/.test(currency) && Number.isFinite(amount)
    ? new Intl.NumberFormat("en-SG", { style: "currency", currency }).format(amount) : "—";
};
const label = (value: string) => esc(value.replace(/_/g, " ").replace(/\b[a-z]/g, (letter) => letter.toUpperCase()));
const addressHtml = (a: Values) => [`${a.firstname ?? ""} ${a.lastname ?? ""}`.trim(), a.company, a.street, [a.city, a.region, a.postcode].filter(Boolean).join(", "), a.country_id, a.telephone].filter(Boolean).map((v) => esc(v).replace(/\n/g, "<br>")).join("<br>");

function orderGrid(rows: Registration[]) {
  if (!rows.length) return '<p class="a-center">No registrations found.</p>';
  return `<div class="grid"><table class="data"><thead><tr class="headings">${["Registration #", "Purchased On", "Store View", "Status", "Grand Total"].map((h) => `<th>${h}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((o) => `<tr><td>${esc(o.number)}</td><td>${date(o.ordered)}</td><td>${esc(o.store)}</td><td>${label(o.status)}</td><td>${money(o.total, o.currency)}</td></tr>`).join("")}</tbody>
  </table></div>`;
}

export async function learnerDetailHtml(id: number, tab: string, message: string) {
  const [customer] = await q<Customer>(`SELECT c.*,
    DATE_FORMAT(c.created_at,'%Y-%m-%d %H:%i:%s') created_at, COALESCE(st.name,'Admin') store_name,
    COALESCE(w.name,'Admin') website_name, COALESCE(g.customer_group_code,'') group_name
    FROM customer_entity c LEFT JOIN core_store st ON st.store_id=c.store_id LEFT JOIN core_website w ON w.website_id=c.website_id
    LEFT JOIN customer_group g ON g.customer_group_id=c.group_id WHERE c.entity_id=?`, [id]);
  if (!customer) return '<p role="status">Learner not found.</p>';
  const [attrs, addressRows, orders, groups, store, [viewed]] = await Promise.all([
    attributes("customer_entity", "customer", [id]),
    q<{ entity_id: number }>("SELECT entity_id FROM customer_address_entity WHERE parent_id=? ORDER BY entity_id", [id]),
    q<Registration>(`SELECT o.increment_id number, DATE_FORMAT(o.created_at,'%Y-%m-%d %H:%i:%s') ordered, o.status,
      o.grand_total total, o.order_currency_code currency, COALESCE(st.name,'Admin') store
      FROM sales_flat_order o LEFT JOIN core_store st ON st.store_id=o.store_id WHERE o.customer_id=?
      ORDER BY o.created_at DESC, o.entity_id DESC LIMIT 100`, [id]),
    q<Option>("SELECT customer_group_id id, customer_group_code name FROM customer_group ORDER BY customer_group_id"),
    q<Option>("SELECT website_id id, name FROM core_website ORDER BY website_id"),
    q<{ last_login: string | null }>("SELECT DATE_FORMAT(MAX(login_at),'%Y-%m-%d %H:%i:%s') last_login FROM log_customer WHERE customer_id=?", [id]),
  ]);
  const values = attrs.get(id) ?? {};
  const addresses = await attributes("customer_address_entity", "customer_address", addressRows.map((r) => r.entity_id));
  const [totals] = await q<{ lifetime: number | null; average: number | null }>(
    "SELECT SUM(base_grand_total) lifetime, AVG(base_grand_total) average FROM sales_flat_order WHERE customer_id=? AND state NOT IN ('canceled','closed')", [id]);
  const sales = await q<{ website: string; store: string; view: string; lifetime: number; average: number }>(`SELECT
    COALESCE(w.name, 'Admin') website, COALESCE(g.name, 'Admin') store, COALESCE(s.name, 'Admin') view, SUM(o.base_grand_total) lifetime, AVG(o.base_grand_total) average
    FROM sales_flat_order o LEFT JOIN core_store s ON s.store_id=o.store_id LEFT JOIN core_store_group g ON g.group_id=s.group_id
    LEFT JOIN core_website w ON w.website_id=s.website_id WHERE o.customer_id=? AND o.state NOT IN ('canceled','closed') GROUP BY o.store_id`, [id]);
  const tabs = [["overview", "Customer View"], ["account", "Account Information"], ["addresses", "Addresses"], ["orders", "Orders"]];
  const selected = tabs.some(([key]) => key === tab) ? tab : "overview";
  const billing = addresses.get(Number(values.default_billing));
  const fullName = [values.firstname, values.lastname].filter(Boolean).join(" ") || customer.email;
  const panels: Record<string, () => string> = {
    overview: () => fill(overview, {
      LAST_LOGIN: viewed?.last_login ? date(viewed.last_login) : "Never (Offline)", CONFIRMED: values.confirmation ? "Not confirmed" : "Confirmed",
      CREATED: date(customer.created_at), STORE: esc(values.created_in || customer.store_name), GROUP: esc(customer.group_name), BILLING: billing ? addressHtml(billing) : "The customer does not have default billing address.",
      LIFETIME: money(totals?.lifetime ?? 0, "SGD"), AVERAGE: money(totals?.average ?? 0, "SGD"),
      SALES_ROWS: sales.map((s) => `<tr><td>${esc(s.website)}</td><td>${esc(s.store)}</td><td>${esc(s.view)}</td><td>${money(s.lifetime, "SGD")}</td><td>${money(s.average, "SGD")}</td></tr>`).join(""),
      ACTIVITY: `<details class="accordion"><summary>Recent Orders</summary>${orderGrid(orders.slice(0, 5))}</details>`,
    }),
    account: () => fill(account, {
      ...Object.fromEntries(fields.map((name) => [name.toUpperCase(), esc(values[name] ?? "")])),
      EMAIL: esc(customer.email), DOB: esc(values.dob?.slice(0, 10) ?? ""), CREATED_IN: esc(values.created_in || customer.store_name),
      WEBSITE_ID_OPTIONS: options(store, customer.website_id), GROUP_ID_OPTIONS: options(groups, customer.group_id),
      GROUP_CHECKED: Number(values.disable_auto_group_change) ? "checked" : "",
      GENDER_OPTIONS: options([{ id: 0, name: "" }, { id: 1, name: "Male" }, { id: 2, name: "Female" }], Number(values.gender) || 0),
    }),
    addresses: () => `<div class="entry-edit"><div class="entry-edit-head"><h4 class="icon-head">Customer Addresses</h4></div>
      <fieldset>${[...addresses].map(([addressId, value]) => `<address><strong>${String(addressId) === values.default_billing ? "Default Billing Address" : "Address"}</strong><br>${addressHtml(value)}</address>`).join("<hr>") || "No addresses saved."}</fieldset></div>`,
    orders: () => orderGrid(orders),
  };
  return `<div class="customer-details"><div class="columns">
    <div class="main-col" id="content"><div class="main-col-inner">
      <div class="content-header"><h3 class="icon-head head-customer">${esc(fullName)}</h3></div>
      <div id="adminActionsRow"><ul class="tabs tabs-relocated" id="customer_info_tabs">${tabs.map(([key, title]) =>
        `<li><a class="tab-item-link${key === selected ? " active" : ""}" href="${route(id, key)}"${key === selected ? ' aria-current="page"' : ""}><span>${title}</span></a></li>`).join("")}</ul>
      <p class="form-buttons"><a class="mm-btn" href="/adminlogin/rolemanagement/index/?role=learner">Back</a>
      ${selected === "account" ? `<a class="mm-btn" href="${route(id, "account")}">Reset</a><button type="submit" form="edit_form" class="mm-btn-primary">Save Customer</button>`
        : `<a class="mm-btn" href="${route(id, "account")}">Edit Account</a>`}</p></div>
      ${message ? `<p role="status">${esc(message)}</p>` : ""}
      ${selected === "account" ? `<form id="edit_form" action="/adminlogin/rolemanagement/learner-save/" method="post">
        <input type="hidden" name="customer_id" value="${id}">${panels.account()}</form>` : panels[selected]()}
    </div></div></div></div>`;
}

async function saveAttributes(conn: PoolConnection, id: number, updates: Values) {
  const [metadata] = await conn.query<RowDataPacket[]>(`SELECT a.attribute_id,a.backend_type,a.attribute_code FROM eav_attribute a
    JOIN eav_entity_type t ON t.entity_type_id=a.entity_type_id WHERE t.entity_type_code='customer' AND a.attribute_code IN (?)`, [Object.keys(updates)]);
  for (const a of metadata) {
    if (!kinds.includes(a.backend_type)) continue;
    const table = "customer_entity_" + a.backend_type;
    const value = updates[a.attribute_code];
    if (!value) await conn.query("DELETE FROM ?? WHERE attribute_id=? AND entity_id=?", [table, a.attribute_id, id]);
    else await conn.query(`INSERT INTO ?? (entity_type_id,attribute_id,entity_id,value) VALUES (1,?,?,?)
      ON DUPLICATE KEY UPDATE value=VALUES(value)`, [table, a.attribute_id, id, value]);
  }
}

export async function saveLearnerDetails(id: number, body: Record<string, unknown>) {
  const firstname = field(body,"firstname"), lastname = field(body,"lastname"), email = field(body,"email").toLowerCase();
  if (!firstname || !lastname || !emailPattern.test(email) || email.length > 128 || firstname.length > 128 || lastname.length > 128) {
    return failure("Enter valid first name, last name and email.");
  }
  const dob = field(body,"dob");
  const day = dob && /^\d{4}-\d\d-\d\d$/.test(dob) ? new Date(dob + "T00:00:00Z") : null;
  if (dob && (!day || !Number.isFinite(day.getTime()) || day.toISOString().slice(0,10) !== dob)) return failure("Enter the date of birth as YYYY-MM-DD.");
  if (!["", "0", "1", "2"].includes(field(body, "gender"))) return failure("Select a valid gender.");
  const password = typeof body.new_password === "string" ? body.new_password : "";
  if (password && (password.length < 7 || Buffer.byteLength(password) > 72)) return failure("The new password must be 7 to 72 bytes.");
  const hash = password ? await passwordHash(password) : "";
  return transaction(async (conn) => {
    const [[customer]] = await conn.query<Customer[]>("SELECT * FROM customer_entity WHERE entity_id=? FOR UPDATE",[id]);
    if (!customer) return failure("Learner not found.");
    const [[group]] = await conn.query<RowDataPacket[]>("SELECT customer_group_id FROM customer_group WHERE customer_group_id=?", [Number(body.group_id)]);
    if (!group) return failure("Select a valid customer group.");
    const [[duplicate]] = await conn.query<RowDataPacket[]>("SELECT entity_id FROM customer_entity WHERE website_id=? AND email=? AND entity_id<>? LIMIT 1",
      [customer.website_id,email,id]);
    if (duplicate) return failure("A learner in this website already uses that email.");
    const [[shadow]] = await conn.query<RowDataPacket[]>(`SELECT u.user_id, GROUP_CONCAT(r.role_code) roles FROM admin_user u
      JOIN mmd_user_role_map r ON r.user_id=u.user_id WHERE u.email=? GROUP BY u.user_id LIMIT 1`,[customer.email]);
    if (email !== customer.email) {
      const [[occupied]] = await conn.query<RowDataPacket[]>("SELECT user_id FROM admin_user WHERE email=? LIMIT 1",[email]);
      if (occupied || (shadow && shadow.roles !== "learner")) return failure("This email change conflicts with an existing staff account.");
      await conn.query("UPDATE customer_entity SET email=? WHERE entity_id=?",[email,id]);
      await conn.query(`UPDATE course_run_enrolments e JOIN catalog_product_website w
        ON w.product_id=e.product_id AND w.website_id=? SET e.learner_email=? WHERE LOWER(e.learner_email)=LOWER(?)`,
      [customer.website_id,email,customer.email]);
    }
    if (shadow?.roles === "learner") {
      await conn.query("UPDATE admin_user SET email=?, username=?, firstname=?, lastname=? WHERE user_id=?",
        [email,email.slice(0,40),firstname.slice(0,32),lastname.slice(0,32),shadow.user_id]);
      if (hash) await conn.query("UPDATE admin_user SET password=?,mmd_force_password_change=0 WHERE user_id=?",[hash,shadow.user_id]);
    }
    const attrs = Object.fromEntries(fields.map((name) => [name,field(body,name).slice(0,255)]));
    await saveAttributes(conn,id,{...attrs, ...(hash ? {password_hash:hash} : {})});
    await conn.query("UPDATE customer_entity SET group_id=?,updated_at=UTC_TIMESTAMP() WHERE entity_id=?",[group.customer_group_id,id]);
    return success("Learner saved.");
  });
}

