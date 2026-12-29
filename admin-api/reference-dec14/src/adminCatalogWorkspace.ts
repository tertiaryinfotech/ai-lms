import type { RowDataPacket } from "mysql2/promise";
import { q } from "./db.js";
import { escapeHtml as esc } from "./emailTemplate.js";
import { field, failure, positiveId, success, transaction } from "./adminClassData.js";
import { actionLink, actionPath, decimal, fieldsCard, filterForm, grid, hidden, pageWindow, paging, scopeFor, searchLike, storeBar, title, url, type Query } from "./adminWorkspaceUi.js";

const orderPath = "/adminlogin/sales_order/", searchPath = "/adminlogin/catalog_search/", categoryPath = "/adminlogin/catalog_category/";
const schedulesPath = "/adminlogin/customoptions_options/", calendarPath = "/adminlogin/calendar/index/";
const allStores = (column: string) => `(?=0 OR ${column}=?)`;
const idField = (body: Record<string, unknown>) => positiveId(body.id);
const flag = (value: unknown) => Number(value === "1");
const yesNo: [string,string][] = [["1","Yes"],["0","No"]];
const dashboardCourse = (id: number) => url("/adminlogin/dashboard/", { mode: "editing", course_id: id });
const dateText = (s: string | null) => esc(s ? s.slice(0, 19) : "—");
const statusText = (s: string) => esc(s.replace(/_/g, " ").replace(/\b[a-z]/g, (c) => c.toUpperCase()));

interface Order {
  entity_id: number; number: string; created: string; store: string; name: string; email: string; status: string; currency: string; total: number;
  subtotal?: number; tax?: number; discount?: number; method?: string; customer_id?: number;
}

export async function registrationsPage(params: Query, id = 0) {
  if (id) {
    const [o] = await q<Order>(`SELECT o.entity_id,o.increment_id number, DATE_FORMAT(o.created_at,'%Y-%m-%d %H:%i:%s') created,
      COALESCE(s.name,'Admin') store, TRIM(CONCAT_WS(' ',o.customer_firstname,o.customer_lastname)) name,o.customer_email email,
      o.status,o.order_currency_code currency,o.grand_total total,o.subtotal,o.tax_amount tax,o.discount_amount discount,o.customer_id,p.method
      FROM sales_flat_order o LEFT JOIN core_store s ON s.store_id=o.store_id
      LEFT JOIN sales_flat_order_payment p ON p.parent_id=o.entity_id WHERE o.entity_id=? LIMIT 1`, [id]);
    if (!o) return title("Registration", '<p role="status">Registration not found.</p>');
    const items = await q<{ sku: string; name: string; price: number; qty: number; total: number }>(`SELECT sku,name,price,qty_ordered qty,row_total total
      FROM sales_flat_order_item WHERE order_id=? AND parent_item_id IS NULL ORDER BY item_id`, [id]);
    const summary = [["Registration #", esc(o.number)], ["Status", statusText(o.status)], ["Purchased On", dateText(o.created)],
      ["Store View", esc(o.store)], ["Learner", o.customer_id ? actionLink(o.name, `/adminlogin/customer/edit/id/${o.customer_id}/`) : esc(o.name)],
      ["Email", esc(o.email)], ["Payment Method", statusText(o.method ?? "—")], ["Subtotal", decimal(o.subtotal ?? 0, o.currency)],
      ["Discount", decimal(o.discount ?? 0, o.currency)], ["Tax", decimal(o.tax ?? 0,o.currency)], ["Grand Total", decimal(o.total,o.currency)]];
    return title("Registration #" + o.number, actionLink("Back", orderPath)
      + grid("registration-info","Registration Information",["Field","Value"],summary)
      + grid("registration-items","Registered Courses",["Course","Course Code","Price","Participants","Subtotal"],
        items.map((item) => [esc(item.name),esc(item.sku),decimal(item.price,o.currency),String(Number(item.qty)),decimal(item.total,o.currency)])));
  }
  const scope = await scopeFor(params);
  const filters = `FROM sales_flat_order_grid g JOIN sales_flat_order o ON o.entity_id=g.entity_id
    WHERE ${allStores("g.store_id")} AND (g.increment_id LIKE ? OR COALESCE(g.billing_name,'') LIKE ? OR COALESCE(o.customer_email,'') LIKE ?)
      AND (?='' OR g.status=?)`;
  const args = [scope.id, scope.id, ...Array<string>(3).fill(searchLike(params.q)), params.status ?? "", params.status ?? ""];
  const [[count], statuses] = await Promise.all([
    q<{ n: number }>(`SELECT COUNT(*) n ${filters}`,args),
    q<{ status: string; label: string }>("SELECT status,label FROM sales_order_status ORDER BY label"),
  ]);
  const page = pageWindow(params, count.n);
  const rows = await q<Order>(`SELECT g.entity_id,g.increment_id number,DATE_FORMAT(g.created_at,'%Y-%m-%d %H:%i:%s') created,
    COALESCE(s.name,'Admin') store,COALESCE(g.billing_name,'') name,o.customer_email email,g.status,g.order_currency_code currency,g.grand_total total
    ${filters.replace("WHERE", "LEFT JOIN core_store s ON s.store_id=g.store_id WHERE")} ORDER BY g.created_at DESC,g.entity_id DESC LIMIT ? OFFSET ?`,
  [...args,page.limit,page.offset]);
  const select = `<select class="mm-select-sm" name="status" aria-label="Status"><option value="">All statuses</option>${statuses.map((s) =>
    `<option value="${esc(s.status)}"${params.status === s.status ? " selected" : ""}>${esc(s.label)}</option>`).join("")}</select>`;
  return title("Registrations", storeBar(orderPath,params,scope) + grid("sales_order_grid","Registrations",
    ["Registration #","Purchased On","Store View","Learner","Email","Status","Grand Total","Action"],
    rows.map((r) => [esc(r.number),dateText(r.created),esc(r.store),esc(r.name),esc(r.email),statusText(r.status),decimal(r.total,r.currency),
      actionLink("View", `/adminlogin/sales_order/view/order_id/${r.entity_id}/`)]),
    { filters: filterForm(orderPath,{...params,store:String(scope.id)},"Search by registration, learner or email",select), pager: paging(orderPath, params, page) }));
}

interface SearchTerm { query_id: number; query_text: string; redirect: string | null; synonym_for: string | null; popularity: number; num_results: number; store_id: number; display_in_terms: number; store: string }
function searchBack(params: Query) {
  return url(searchPath, Object.fromEntries(["store","q","page"].filter((key) => params[key]).map((key) => [key,params[key]])));
}

export async function searchTermsPage(params: Query, id = 0) {
  const scope = await scopeFor(params);
  if (id) {
    const [term] = await q<SearchTerm>(`SELECT t.*, COALESCE(s.name,'All Stores') store FROM catalogsearch_query t
      LEFT JOIN core_store s ON s.store_id=t.store_id WHERE t.query_id=?`, [id]);
    if (!term) return title("Edit Search Term", '<p role="status">Search term not found.</p>');
    const f = [
      { name:"query_text",label:"Search Query",value:term.query_text },
      { name:"redirect",label:"Redirect URL",value:term.redirect ?? "" },
      { name:"synonym_for",label:"Synonym For",value:term.synonym_for ?? "" },
      { name:"display_in_terms",label:"Display in Suggested Terms",value:String(term.display_in_terms),choices:yesNo },
      { name:"store_view",label:"Store View",value:term.store,readOnly:true },
    ];
    return title("Edit Search Term", `<form method="post" action="${actionPath("search-save")}">
      ${hidden("id",id)}${["q","page","store"].map((key) => hidden(key,params[key] ?? "")).join("")}
      ${fieldsCard("General Information",f)}${actionLink("Back",searchBack(params))} <button class="mm-btn-primary" type="submit">Save Search Term</button></form>`,params.msg);
  }
  const where = `FROM catalogsearch_query t LEFT JOIN core_store s ON s.store_id=t.store_id
    WHERE ${allStores("t.store_id")} AND (t.query_text LIKE ? OR COALESCE(t.redirect,'') LIKE ?)`;
  const args = [scope.id,scope.id,searchLike(params.q),searchLike(params.q)];
  const [{ n }] = await q<{ n: number }>("SELECT COUNT(*) n " + where,args);
  const page = pageWindow(params,n);
  const rows = await q<SearchTerm>(`SELECT t.*, COALESCE(s.name,'All Stores') store ${where}
    ORDER BY t.popularity DESC,t.query_id DESC LIMIT ? OFFSET ?`,[...args,page.limit,page.offset]);
  return title("Search Terms", storeBar(searchPath,params,scope) + grid("catalog_search_grid","Search",
    ["Search Query","Store View","Results","Hits","Synonym For","Redirect URL","Action"],
    rows.map((r) => [esc(r.query_text),esc(r.store),String(r.num_results),String(r.popularity),esc(r.synonym_for ?? ""),esc(r.redirect ?? ""),
      actionLink("Edit",url(`/adminlogin/catalog_search/edit/id/${r.query_id}/`,{ q:params.q ?? "", store:scope.id, page:page.page }))]),
    { filters:filterForm(searchPath,{ ...params,store:String(scope.id) },"Search terms or redirects"), pager:paging(searchPath,params,page) }),params.msg);
}

const hosts: Record<string,string> = { SG:"tertiarycourses.com.sg",MY:"tertiarycourses.com.my",GH:"tertiarycourses.com.gh",
  NG:"tertiarycourses.com.ng",BT:"tertiarycourses.bt",IN:"tertiarycourses.co.in" };

export async function saveSearchTerm(body: Record<string,unknown>) {
  const id = idField(body), keyword = field(body,"query_text"), target = field(body,"redirect"), synonym = field(body,"synonym_for");
  if (!id || !keyword || keyword.length>255 || target.length>255 || synonym.length>255) return failure("Enter a query and a valid redirect.");
  return transaction(async (conn) => {
    const [[row]] = await conn.query<RowDataPacket[]>("SELECT query_id,store_id,redirect FROM catalogsearch_query WHERE query_id=? FOR UPDATE",[id]);
    if (!row) return failure("Search term not found.");
    const [same] = await conn.query<RowDataPacket[]>("SELECT query_id FROM catalogsearch_query WHERE query_text=? AND store_id=? AND query_id<>? LIMIT 1",[keyword,row.store_id,id]);
    if (same.length) return failure("That search term already exists for this store.");
    if (target && target !== row.redirect) {
      const scope = await scopeFor({ store:String(row.store_id) });
      const host = hosts[scope.selected?.country ?? "SG"];
      try {
        const parsed = new URL(target,"https://www." + host);
        if (!/^(https?:\/\/|\/(?![\/\\]))/i.test(target) || !["http:","https:"].includes(parsed.protocol)
          || ![host,"www."+host].includes(parsed.hostname) || parsed.username || parsed.password || parsed.port || parsed.pathname === "/") {
          return failure("Enter a page URL on this term’s store domain.");
        }
      } catch { return failure("Enter a valid page URL."); }
    }
    const [[course]] = await conn.query<RowDataPacket[]>(`SELECT rw.request_path FROM catalog_product_entity p
      JOIN catalog_product_website w ON w.product_id=p.entity_id JOIN core_store s ON s.website_id=w.website_id AND s.store_id=?
      JOIN catalog_product_entity_int st ON st.entity_id=p.entity_id AND st.store_id=0 AND st.value=1
      JOIN eav_attribute a ON a.attribute_id=st.attribute_id AND a.attribute_code='status' AND a.entity_type_id=4
      JOIN core_url_rewrite rw ON rw.product_id=p.entity_id AND rw.store_id=s.store_id AND rw.category_id IS NULL AND rw.is_system=1
      WHERE p.sku=? LIMIT 1`,[row.store_id,keyword]);
    if (course && (!target || !target.split(/[?#]/)[0].endsWith("/" + course.request_path))) {
      return failure("A course-code search must redirect to that course.");
    }
    await conn.query(`UPDATE catalogsearch_query SET query_text=?,redirect=?,synonym_for=?,display_in_terms=?,updated_at=UTC_TIMESTAMP()
      WHERE query_id=?`,[keyword,target,synonym,flag(body.display_in_terms),id]);
    return success("Search term saved.");
  });
}

interface CategoryCourse { id: number; name: string; sku: string; position: number; duration: number; views: number; course_title: string }
async function categoryCourses(id: number, scope: Awaited<ReturnType<typeof scopeFor>>) {
  return q<CategoryCourse>(`SELECT p.entity_id id,p.sku,cc.position,COALESCE(n.value,p.sku) name,COALESCE(nd.value,n.value,p.sku) course_title,
    COALESCE(d.value,0) duration,(SELECT COUNT(*) FROM report_event e JOIN report_event_types t ON t.event_type_id=e.event_type_id
      WHERE e.object_id=p.entity_id AND t.event_name='catalog_product_view' AND (?=0 OR e.store_id=?)) views
    FROM catalog_category_product cc JOIN catalog_product_entity p ON p.entity_id=cc.product_id
    LEFT JOIN catalog_product_entity_varchar n ON n.entity_id=p.entity_id AND n.store_id=0
      AND n.attribute_id=(SELECT attribute_id FROM eav_attribute WHERE entity_type_id=4 AND attribute_code='name')
    LEFT JOIN catalog_product_entity_varchar nd ON nd.entity_id=p.entity_id AND nd.store_id=?
      AND nd.attribute_id=n.attribute_id
    LEFT JOIN catalog_product_entity_int d ON d.entity_id=p.entity_id AND d.store_id=0
      AND d.attribute_id=(SELECT attribute_id FROM eav_attribute WHERE entity_type_id=4 AND attribute_code='duration')
    WHERE cc.category_id=? AND (?=0 OR EXISTS(SELECT 1 FROM catalog_product_website w WHERE w.product_id=p.entity_id AND w.website_id=?))
    ORDER BY cc.position,p.entity_id`,[scope.id,scope.id,scope.id,id,scope.selected?.website ?? 0,scope.selected?.website ?? 0]);
}

export async function categoryOrderingPage(params: Query) {
  const scope = await scopeFor(params);
  const cats = await q<{ id:number; name:string; level:number }>(`SELECT c.entity_id id,c.level,COALESCE(x.value,n.value,CONCAT('Category ',c.entity_id)) name
    FROM catalog_category_entity c LEFT JOIN catalog_category_entity_varchar n
      ON n.entity_id=c.entity_id AND n.store_id=0 AND n.attribute_id=(SELECT attribute_id FROM eav_attribute WHERE entity_type_id=3 AND attribute_code='name')
    LEFT JOIN catalog_category_entity_varchar x ON x.entity_id=c.entity_id AND x.attribute_id=n.attribute_id AND x.store_id=?
    WHERE c.level>=2 ORDER BY c.path,c.position`,[scope.id]);
  const id = positiveId(params.id);
  const cat = cats.find((row) => row.id === id);
  const select = `<form class="rm-filters" action="${categoryPath}" method="get">${hidden("store",scope.id)}
    <select name="id" aria-label="Category" required><option value="">Select a category</option>${cats.map((c) =>
      `<option value="${c.id}"${c.id===id?" selected":""}>${"· ".repeat(Math.max(0,c.level-2))}${esc(c.name)}</option>`).join("")}
    </select><button class="mm-btn" type="submit">Open Category</button></form>`;
  if (!cat) return title("Manage Categories",storeBar(categoryPath,params,scope)+select,params.msg);
  const rows = await categoryCourses(id,scope);
  const sort = ["alpha","popularity"].includes(params.sort) ? params.sort : "";
  if (sort) rows.sort((a,b) => {
    const wsq = scope.id === 0 || scope.selected?.country === "SG" ? Number(/^WSQ/i.test(b.name)) - Number(/^WSQ/i.test(a.name)) : 0;
    return wsq || (sort === "popularity" ? Number(b.views)-Number(a.views) || Number(a.duration)-Number(b.duration) : 0)
      || a.name.localeCompare(b.name,undefined,{numeric:true}) || a.id-b.id;
  });
  const tools = actionLink("Sort by Popularity",url(categoryPath,{id,store:scope.id,sort:"popularity"})) + " "
    + actionLink("Sort A–Z (WSQ First)",url(categoryPath,{id,store:scope.id,sort:"alpha"}));
  return title("Manage Categories",storeBar(categoryPath,params,scope)+select + `<form method="post" action="${actionPath("category-save")}">
    ${hidden("id",id)}${hidden("store",scope.id)}
    ${grid("category_products",cat.name,["Course","SKU","Views","Duration","Position"],rows.map((r,i) =>
      [esc(r.course_title),esc(r.sku),String(r.views),String(r.duration),
        `<input class="input-text" type="number" min="0" max="999999" name="position[${r.id}]" aria-label="Position for ${esc(r.sku)}" value="${sort ? (i+1)*10 : r.position}">`]),{ actions:tools })}
      ${rows.length ? '<button class="mm-btn-primary" type="submit">Save Category</button>' : ""}</form>`,params.msg);
}

export async function saveCategoryOrder(body: Record<string,unknown>) {
  const id = idField(body), scope = await scopeFor({store:field(body,"store")});
  const submitted = body.position;
  if (!id || !submitted || typeof submitted !== "object" || Array.isArray(submitted)) return failure("Select a category and course positions.");
  const courses = await categoryCourses(id,scope);
  const allowed = new Set(courses.map((c) => c.id));
  const items = Object.entries(submitted).map(([key,value]) => [positiveId(key),Number(value),String(value)] as const);
  if (!items.length || items.some(([id,n,s]) => !allowed.has(id)||!/^\d{1,6}$/.test(s)||n>999999)) return failure("Course positions must be valid whole numbers in this store scope.");
  return transaction(async (conn) => {
    for (const [product, position] of items) await conn.query("UPDATE catalog_category_product SET position=? WHERE category_id=? AND product_id=?",[position,id,product]);
    return success("Category positions saved.");
  });
}

export async function scheduleTemplatesPage(params: Query, group = 0, distribution = false) {
  const scope = await scopeFor(params);
  const filters = `FROM custom_options_group g WHERE (?=0 OR g.group_id=?) AND g.title LIKE ?`;
  const args = [group,group,searchLike(params.q)];
  const [{ n }] = await q<{ n: number }>("SELECT COUNT(*) n " + filters,args);
  const page = pageWindow(params,n);
  const templates = await q<{ id:number; title:string; active:number; courses:number }>(`SELECT g.group_id id,g.title,g.is_active active,
    (SELECT COUNT(DISTINCT r.product_id) FROM custom_options_relation r WHERE r.group_id=g.group_id
      AND (?=0 OR EXISTS(SELECT 1 FROM catalog_product_website w WHERE w.product_id=r.product_id AND w.website_id=?))) courses
    ${filters} ORDER BY g.title,g.group_id LIMIT ? OFFSET ?`,[scope.selected?.website ?? 0,scope.selected?.website ?? 0,...args,page.limit,page.offset]);
  const path = distribution ? "/adminlogin/customoptions_options/distribution/" : schedulesPath;
  const actions = actionLink("Training Calendar",calendarPath) + " " + actionLink(distribution ? "All Schedules" : "Schedule Distribution",
    distribution ? schedulesPath : "/adminlogin/customoptions_options/distribution/");
  if (group && templates.length) {
    const member = await q<{ id:number; sku:string; name:string }>(`SELECT DISTINCT p.entity_id id,p.sku,COALESCE(pn.value,p.sku) name FROM custom_options_relation r
      JOIN catalog_product_entity p ON p.entity_id=r.product_id LEFT JOIN catalog_product_entity_varchar pn ON pn.entity_id=p.entity_id
      AND pn.store_id=0 AND pn.attribute_id=(SELECT attribute_id FROM eav_attribute WHERE entity_type_id=4 AND attribute_code='name')
      WHERE r.group_id=? AND (?=0 OR EXISTS(SELECT 1 FROM catalog_product_website w WHERE w.product_id=p.entity_id AND w.website_id=?))
      ORDER BY name`,[group,scope.selected?.website ?? 0,scope.selected?.website ?? 0]);
    return title("Schedule Template", storeBar(path,params,scope)+grid("schedule_group",templates[0].title,["Course","Course Code","Action"],
      member.map((r) => [esc(r.name),esc(r.sku),actionLink("Edit Course",dashboardCourse(r.id))]),{actions:actionLink("Back",path)}));
  }
  return title(distribution ? "Schedule Distribution" : "Manage Class Schedule",
    storeBar(path,params,scope)+grid("schedules_grid",distribution?"Schedule Distribution":"Schedule Templates",["Schedule Template","Courses","Status","Action"],
      templates.map((g) => [esc(g.title),String(g.courses),g.active?"Enabled":"Disabled",actionLink("View",url(`/adminlogin/customoptions_options/edit/group_id/${g.id}/`,{store:scope.id}))]),
      { actions,filters:filterForm(path,{...params,store:String(scope.id)},"Search schedule templates"),pager:paging(path,params,page) }));
}

export async function trainingCalendarPage(params: Query, today: string) {
  const scope = await scopeFor(params);
  const month = /^\d{4}-(?:0[1-9]|1[0-2])$/.test(params.month ?? "") ? params.month : today.slice(0,7);
  const start = month+"-01", [year,num] = month.split("-").map(Number);
  const last = new Date(Date.UTC(year,num,0)).toISOString().slice(0,10);
  const rows = await q<{run:number;id:string;sku:string;name:string;start:string;end:string;time:string|null}>(`SELECT r.run_id run,r.class_id id,r.course_sku sku,
    COALESCE(v.value,r.course_sku) name,DATE_FORMAT(r.course_start_date,'%Y-%m-%d') start,
    DATE_FORMAT(COALESCE(r.course_end_date,r.course_start_date),'%Y-%m-%d') end,r.course_start_time time
    FROM course_runs r LEFT JOIN catalog_product_entity_varchar v ON v.entity_id=r.product_id AND v.store_id=0
      AND v.attribute_id=(SELECT attribute_id FROM eav_attribute WHERE entity_type_id=4 AND attribute_code='name')
    WHERE r.course_start_date<=? AND COALESCE(r.course_end_date,r.course_start_date)>=?
      AND (?=0 OR EXISTS(SELECT 1 FROM catalog_product_website w WHERE w.product_id=r.product_id AND w.website_id=?))
    ORDER BY r.course_start_date,r.course_start_time,r.run_id LIMIT 1000`,[last,start,scope.selected?.website ?? 0,scope.selected?.website ?? 0]);
  const shift = (delta:number) => new Date(Date.UTC(year,num-1+delta,1)).toISOString().slice(0,7);
  const navigation = actionLink("← Previous",url(calendarPath,{month:shift(-1),store:scope.id}))+" "
    + actionLink("Next →",url(calendarPath,{month:shift(1),store:scope.id}))+" " +actionLink("Create Class","/adminlogin/dashboard/?panel=create_class");
  return title("Training Calendar",storeBar(calendarPath,params,scope)+grid("training_calendar",new Date(start+"T00:00:00Z").toLocaleDateString("en-SG",{month:"long",year:"numeric",timeZone:"UTC"}),
    ["Class ID","Course","Code","Start","End","Time","Action"], rows.map((r) =>
      [esc(r.id),esc(r.name),esc(r.sku),dateText(r.start),dateText(r.end),esc(r.time?.slice(0,5) ?? "—"),actionLink("Roster",url("/adminlogin/dashboard/",{panel:"assign_learner",run_id:r.run}))]),
      {actions:navigation}));
}

