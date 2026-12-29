import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { q, STORE_ID } from "./db.js";
import { escapeHtml as esc } from "./emailTemplate.js";
import { field, failure, positiveId, success, transaction } from "./adminClassData.js";
import { localCourseCover, publicHtml, R2 } from "./catalog.js";
import { courseBadges, syncCourseBadges } from "./adminCourseBadges.js";
import { lessonTopics, type LessonTopic } from "./learnerLesson.js";
import { courseDate } from "./learnerSchedule.js";
import { actionLink, actionPath, decimal, fieldsCard, filterForm, grid, hidden, pageWindow, paging, scopeFor, searchLike, storeBar, title, url, type Query, type SettingsField } from "./adminWorkspaceUi.js";

const dashboard = "/adminlogin/dashboard/";
const listing = "/adminlogin/catalog_product/";
const descriptionMarker = /<!--\s*LSN_DATA:\s*\[[\s\S]*?\]\s*-->/gi;
const editable = ["name","description","short_description","meta_title","meta_description","meta_keyword","price","course_image_url"] as const;
const back = (id: number, store: number, tab = "general") => url(dashboard,{course_id:id,mode:"editing",store,tab});

export async function coursesPage(params: Query) {
  const scope = await scopeFor(params), view = scope.id;
  const from = `FROM catalog_product_entity p
    LEFT JOIN catalog_product_entity_varchar n ON n.entity_id=p.entity_id AND n.store_id=0 AND n.attribute_id=aName()
    LEFT JOIN catalog_product_entity_varchar v ON v.entity_id=p.entity_id AND v.store_id=? AND v.attribute_id=n.attribute_id
    LEFT JOIN catalog_product_entity_int st ON st.entity_id=p.entity_id AND st.store_id=0 AND st.attribute_id=aStatus()
    LEFT JOIN catalog_product_entity_decimal pr ON pr.entity_id=p.entity_id AND pr.store_id=0 AND pr.attribute_id=aPrice()
    WHERE (p.sku LIKE ? OR COALESCE(v.value,n.value,'') LIKE ?)
    AND (?=0 OR EXISTS(SELECT 1 FROM catalog_product_website w WHERE w.product_id=p.entity_id AND w.website_id=?))`
    .replace("aName()", "(SELECT attribute_id FROM eav_attribute WHERE entity_type_id=4 AND attribute_code='name')")
    .replace("aStatus()", "(SELECT attribute_id FROM eav_attribute WHERE entity_type_id=4 AND attribute_code='status')")
    .replace("aPrice()", "(SELECT attribute_id FROM eav_attribute WHERE entity_type_id=4 AND attribute_code='price')");
  const website = scope.selected?.website ?? 0;
  const args = [view, searchLike(params.q),searchLike(params.q),website,website];
  const [{n}] = await q<{n:number}>("SELECT COUNT(*) n " + from,args);
  const pg = pageWindow(params,n);
  const rows = await q<{id:number;sku:string;name:string;enabled:number;price:number}>(`SELECT p.entity_id id,p.sku,
    COALESCE(v.value,n.value,p.sku) name,st.value enabled,pr.value price ${from}
    ORDER BY p.entity_id DESC LIMIT ? OFFSET ?`,[...args,pg.limit,pg.offset]);
  return title("Manage Courses",storeBar(listing,params,scope)+grid("manage_courses","Courses",["Course Code","Course Name","Status","List Price","Actions"],
    rows.map((r) => [esc(r.sku),esc(r.name),r.enabled===1?"Enabled":"Disabled",decimal(r.price),actionLink("Edit Course", back(r.id,view))]),
    {filters:filterForm(listing,{...params,store:String(view)},"Search by course title or code"),pager:paging(listing,params,pg)}));
}

interface Attribute extends RowDataPacket { attribute_id: number; attribute_code: string; backend_type: string }
const typeTables = ["datetime","decimal","int","text","varchar"];
async function courseValues(id:number, store:number) {
  const rows = await q<{code:string;value:string}>(typeTables.map((type) =>
    `SELECT a.attribute_code code,CAST(v.value AS CHAR) value FROM catalog_product_entity_${type} v JOIN eav_attribute a ON a.attribute_id=v.attribute_id
      WHERE v.entity_id=? AND v.store_id IN (0,?) AND a.entity_type_id=4 AND a.attribute_code IN (?)`).join(" UNION ALL "),
  typeTables.flatMap(() => [id,store,[...editable,"status","visibility","url_key","image","duration"]]));
  if (store) {
    const overrides = await q<{code:string;value:string}>(typeTables.map((type) =>
      `SELECT a.attribute_code code,CAST(v.value AS CHAR) value FROM catalog_product_entity_${type} v JOIN eav_attribute a ON a.attribute_id=v.attribute_id
        WHERE v.entity_id=? AND v.store_id=? AND a.entity_type_id=4 AND a.attribute_code IN (?)`).join(" UNION ALL "),
    typeTables.flatMap(() => [id,store,[...editable,"status","visibility","url_key","image","duration"]]));
    rows.push(...overrides);
  }
  return Object.fromEntries(rows.map((r) => [r.code,r.value]));
}

const rowInput = (name:string,value:string,aria:string,type="text") =>
  `<input class="input-text" type="${type}" name="${name}" value="${esc(value)}" aria-label="${aria}">`;
const safeImage = (src:string) => /^(?:\/(?![\/\\])|https:\/\/[^\s]+$)/.test(src) && !/[\u0000-\u0020\\]/.test(src);
const markers = (s:string) => s.replace(descriptionMarker, "").trim();

export async function courseEditorPage(id:number, params:Query) {
  const scope = await scopeFor(params), store = scope.id;
  const [product] = await q<{id:number;sku:string}>(`SELECT p.entity_id id,p.sku FROM catalog_product_entity p WHERE p.entity_id=?
    AND (?=0 OR EXISTS(SELECT 1 FROM catalog_product_website w WHERE w.product_id=p.entity_id AND w.website_id=?))`,
  [id,scope.selected?.website ?? 0,scope.selected?.website ?? 0]);
  if (!product) return title("Edit Course",'<p role="status">Course not found in this store view.</p>');
  const [v,tags,templates] = await Promise.all([
    courseValues(id,store),
    q<{name:string}>(`SELECT DISTINCT t.name FROM tag_relation r JOIN tag t ON t.tag_id=r.tag_id
      WHERE r.product_id=? AND r.active=1 AND t.status=1 ORDER BY t.name`,[id]),
    q<{name:string}>(`SELECT DISTINCT g.title name FROM custom_options_relation r JOIN custom_options_group g ON g.group_id=r.group_id
      WHERE r.product_id=? ORDER BY g.title`,[id]),
  ]);
  const tabs = [["general","Course Details"],["lesson","Lesson Details"],["schedule","Course Schedule"],["seo","SEO"],["image","Images"],["funding","Funding"]];
  const selected = tabs.some(([key]) => key===params.tab) ? params.tab : "general";
  const navigation = `<div id="adminActionsRow"><ul class="tabs tabs-relocated">${tabs.map(([key,name]) => `<li><a class="${key===selected?"active":""}"
      href="${esc(back(id,store,key))}"${key===selected?' aria-current="page"':""}><span>${name}</span></a></li>`).join("")}</ul></div>`;
  const image = v.course_image_url || "";
  const fields: Record<string,SettingsField[]> = {
    general: [{name:"sku",label:"Course Code",value:product.sku,readOnly:true},
      {name:"name",label:"Course Title",value:v.name ?? product.sku},{name:"price",label:"List Price",value:v.price ?? "",kind:"number"},
      {name:"short_description",label:"Short Description",value:v.short_description ?? "",kind:"textarea"},
      {name:"status",label:"Status",value:Number(v.status)===1?"Enabled":"Disabled",readOnly:true}],
    seo: [{name:"url_key",label:"URL Key",value:v.url_key ?? "",readOnly:true},
      {name:"meta_title",label:"Meta Title",value:v.meta_title ?? ""},{name:"meta_description",label:"Meta Description",value:v.meta_description ?? "",kind:"textarea"},
      {name:"meta_keyword",label:"Meta Keywords",value:v.meta_keyword ?? "",kind:"textarea"}],
    image: [{name:"course_image_url",label:"Course Image URL",value:image}],
    lesson: [{name:"description",label:"Public Course Description",value:markers(v.description ?? ""),kind:"textarea"}],
  };
  const form = (content:string) => `<form id="dcf-form" action="${actionPath("course-save")}" method="post">${hidden("id",id)}${hidden("store",store)}${hidden("tab",selected)}
    ${content}<p><button class="mm-btn-primary" type="submit">Save Course</button></p></form>`;
  let content: string;
  if (selected === "lesson") {
    const topics = JSON.stringify(lessonTopics(v.description ?? "")).replace(/</g,"\\u003c");
    content = form(fieldsCard("Course Description",fields.lesson)+ `<div class="entry-edit"><div class="entry-edit-head"><h4>Lesson Builder</h4></div><fieldset>
      <div id="lsb" data-topics="${esc(topics)}"></div><textarea name="lesson_data" id="lsb-json" hidden>${esc(topics)}</textarea>
      <button type="button" id="lsb-add-topic" class="mm-btn">Add Topic</button></fieldset></div>`);
  } else if (selected === "schedule") {
    const schedule = await q<{kind:string;name:string;id:number;time:number;dep:string;price:number}>(`SELECT ot.title kind,vt.title name,
      v.option_type_id id,v.in_group_id time,v.dependent_ids dep,COALESCE(vp.price,0) price
      FROM catalog_product_option o JOIN catalog_product_option_title ot ON ot.option_id=o.option_id AND ot.store_id=0
      JOIN catalog_product_option_type_value v ON v.option_id=o.option_id
      JOIN catalog_product_option_type_title vt ON vt.option_type_id=v.option_type_id AND vt.store_id=0
      LEFT JOIN catalog_product_option_type_price vp ON vp.option_type_id=v.option_type_id AND vp.store_id=0
      WHERE o.product_id=? AND ot.title IN ('Course Date','Course Time') ORDER BY o.sort_order,v.sort_order,v.option_type_id`,[id]);
    const times = schedule.filter((r) => r.kind === "Course Time" && Number(r.time) > 0);
    const localDateEdit = /^C\d/i.test(product.sku) && (!scope.selected || scope.selected.country==="SG") && times.length && schedule.some((r) => r.kind==="Course Date");
    content = grid("course_schedule_options","Course Schedule",["Option","Label","Course Time Link","Price Adjustment"],
      schedule.map((r) => [esc(r.kind),esc(r.name),esc(r.dep ?? ""),decimal(r.price)]),
      {actions:actionLink("Schedule Templates","/adminlogin/customoptions_options/")})
      + `<p>Schedule Template: ${esc(templates.map((t) => t.name).join(", ") || "—")}</p>`;
    if (localDateEdit) content += `<form method="post" action="${actionPath("course-date-add")}">${hidden("id",id)}${hidden("store",store)}
      ${fieldsCard("Add Course Date",[{name:"label",label:"Course Date Label",value:""},{name:"time_id",label:"Course Time",value:String(times[0].id),
        choices:times.map((t) => [String(t.id),t.name])}])}<button class="mm-btn-primary" type="submit">Add Course Date</button></form>`;
  } else if (selected === "funding") {
    content = form(`<fieldset><legend>Funding Tags</legend>${courseBadges.map((badge) =>
      `<label style="display:block"><input type="checkbox" name="badges[]" value="${esc(badge)}"${tags.some((t)=>t.name===badge)?" checked":""}> ${esc(badge)}</label>`).join("")}</fieldset>`);
  } else {
    content = form(fieldsCard(tabs.find(([key]) => key===selected)![1],fields[selected])
      + (selected==="image" && safeImage(image) && (R2.test(image)||localCourseCover.test(image)) ? `<p><img src="${esc(image)}" alt="Course cover" width="240" referrerpolicy="no-referrer"></p>` : ""));
    if(selected==="image") content += `<form method="post" enctype="multipart/form-data" action="/adminlogin/workspace-action/course-image/">
      ${hidden("id",id)}${hidden("store",store)}<label>Upload Course Cover <input type="file" name="image" accept="image/png,image/jpeg" required></label>
      <button type="submit" class="mm-btn">Upload Image</button></form>`;
  }
  return `<div class="rm-wrap dcf-page" id="course-workspace"><h1 class="dcf-page-title">${esc(v.name ?? product.sku)}</h1><p>${esc(product.sku)}</p>
    ${storeBar(dashboard,{mode:"editing",course_id:String(id),tab:selected},scope)}${navigation}
    ${actionLink("Back to Manage Courses",listing)}${params.msg ? `<p role="status">${esc(params.msg)}</p>` : ""}${content}</div>`;
}

const asString = (value:unknown, max:number) => typeof value === "string" ? value.slice(0,max) : "";
function validLessons(raw: string): LessonTopic[] | null {
  try {
    const data = JSON.parse(raw) as Record<string,unknown>[];
    if (!Array.isArray(data) || data.length > 100) return null;
    return data.map((t) => {
      if (!t || !Array.isArray(t.subsecs) || t.subsecs.length>100) throw new Error("Invalid topic");
      return { title:asString(t.title,255).trim(), subsecs:t.subsecs.map((sub) => {
        if (!sub || !Array.isArray(sub.links) || sub.links.length>100) throw new Error("Invalid subtopic");
        return { title:asString(sub.title,255).trim(), links:sub.links.map((link: Record<string,unknown>) => {
          if (!link || typeof link !== "object") throw new Error("Invalid link");
          const kind = asString(link.type,20).toLowerCase();
          const address = asString(link.url,1000).trim();
          const id = positiveId(link.qid);
          if (kind==="qz") {
            if (!id) throw new Error("Missing quiz");
            return {type:"qz",title:asString(link.title,255),url:"",qid:id};
          }
          if (!/^https?:\/\/[^\s]+$/i.test(address) || !["web","yt","video","youtube"].includes(kind)) throw new Error("Invalid link");
          return {type:kind,title:asString(link.title,255),url:address,qid:0};
        }) };
      }) };
    }).filter((item) => item.title || item.subsecs.length);
  } catch { return null; }
}

async function setCourseValues(conn:PoolConnection,id:number,store:number,values:Record<string,string>) {
  const [attrs] = await conn.query<Attribute[]>("SELECT attribute_id,attribute_code,backend_type FROM eav_attribute WHERE entity_type_id=4 AND attribute_code IN (?)", [Object.keys(values)]);
  for (const a of attrs) {
    if (!typeTables.includes(a.backend_type)) continue;
    await conn.query(`INSERT INTO ?? (entity_type_id,attribute_id,store_id,entity_id,value) VALUES (4,?,?,?,?) ON DUPLICATE KEY UPDATE value=VALUES(value)`,
      ["catalog_product_entity_"+a.backend_type,a.attribute_id,store,id,values[a.attribute_code]]);
  }
  await conn.query("UPDATE catalog_product_entity SET updated_at=UTC_TIMESTAMP() WHERE entity_id=?",[id]);
}

export async function saveCourseWorkspace(body:Record<string,unknown>) {
  const id=positiveId(body.id), scope=await scopeFor({store:field(body,"store")}), store=scope.id, tab=field(body,"tab");
  if (!id) return failure("Course not found.");
  const values: Record<string,string> = {};
  if(tab==="general") {
    const name=field(body,"name"), price=field(body,"price"), description=field(body,"short_description");
    if (!name || name.length>255 || !/^\d{1,9}(?:\.\d{1,4})?$/.test(price) || description.length>64000) return failure("Enter a title and valid list price.");
    Object.assign(values,{name,price,short_description:publicHtml(description)});
  } else if(tab==="seo") {
    for(const key of ["meta_title","meta_description","meta_keyword"]) values[key]=field(body,key).slice(0,255);
  } else if(tab==="image") {
    const src=field(body,"course_image_url");
    if(src && (!safeImage(src)||src.length>255)) return failure("Enter a valid HTTPS or local image URL.");
    values.course_image_url=src;
  } else if(tab==="lesson") {
    const raw=field(body,"lesson_data"), content=field(body,"description");
    const lessons=raw.length<=65500?validLessons(raw):null;
    if (!lessons || content.length>65500) return failure("Check the lesson topics and links.");
    const safe=publicHtml(markers(content));
    const data=JSON.stringify(lessons).replace(/-->/g,"\\u002d\\u002d\\u003e");
    values.description=(lessons.length?"<!-- LSN_DATA: "+data+" -->\n":"")+safe;
  } else if(tab!=="funding") return failure("Select a writable course section.");
  return transaction(async (conn) => {
    const [[product]]=await conn.query<RowDataPacket[]>(`SELECT p.entity_id,p.sku FROM catalog_product_entity p WHERE p.entity_id=?
      AND (?=0 OR EXISTS(SELECT 1 FROM catalog_product_website w WHERE w.product_id=p.entity_id AND w.website_id=?)) FOR UPDATE`,
      [id,scope.selected?.website ?? 0,scope.selected?.website ?? 0]);
    if(!product) return failure("Course not found in this store view.");
    if(tab==="funding") {
      const [[status]]=await conn.query<RowDataPacket[]>(`SELECT v.value FROM catalog_product_entity_int v JOIN eav_attribute a
        ON a.attribute_id=v.attribute_id AND a.attribute_code='status' AND a.entity_type_id=4 WHERE v.entity_id=? AND v.store_id=0`,[id]);
      const badges=Array.isArray(body.badges)?body.badges.filter((b):b is string=>typeof b==="string"):[];
      await syncCourseBadges(conn,id,product.sku,Number(status?.value)===1,badges);
      return success("Funding tags saved.");
    }
    const price=values.price;
    if(price!==undefined) delete values.price;
    if(Object.keys(values).length) await setCourseValues(conn,id,store,values);
    if(price!==undefined) {
      const [[cfg]]=await conn.query<RowDataPacket[]>("SELECT value FROM core_config_data WHERE path='catalog/price/scope' AND scope='default' AND scope_id=0");
      const priceStore=cfg?.value==="1" && scope.selected ? await conn.query<RowDataPacket[]>("SELECT store_id FROM core_store WHERE website_id=?",[scope.selected.website]).then(([rows])=>rows.map((r)=>Number(r.store_id))) : [0];
      for(const site of priceStore) await setCourseValues(conn,id,site,{price});
      await conn.query("UPDATE index_process SET status='require_reindex' WHERE indexer_code='catalog_product_price'");
    }
    return success("Course saved.");
  });
}

export async function addCourseDate(body:Record<string,unknown>) {
  const id=positiveId(body.id), label=field(body,"label"), time=positiveId(body.time_id);
  const scope=await scopeFor({store:field(body,"store")});
  if (!id || !time || !courseDate(label) || label.length>255 || (scope.selected && scope.selected.country!=="SG")) return failure("Enter a valid Singapore course date and time.");
  return transaction(async(conn)=>{
    const [[product]]=await conn.query<RowDataPacket[]>(`SELECT p.entity_id,p.sku FROM catalog_product_entity p
      JOIN catalog_product_website w ON w.product_id=p.entity_id JOIN core_store s ON s.website_id=w.website_id AND s.store_id=?
      WHERE p.entity_id=? FOR UPDATE`,[scope.id || STORE_ID,id]);
    if(!product || !/^C\d/i.test(product.sku)) return failure("This action applies to Singapore non-WSQ courses.");
    const [[timeRow]]=await conn.query<RowDataPacket[]>(`SELECT v.in_group_id FROM catalog_product_option_type_value v JOIN catalog_product_option o ON o.option_id=v.option_id
      JOIN catalog_product_option_title t ON t.option_id=o.option_id AND t.store_id=0 AND t.title='Course Time' WHERE v.option_type_id=? AND o.product_id=?`,[time,id]);
    const [[dateOption]]=await conn.query<RowDataPacket[]>(`SELECT o.option_id FROM catalog_product_option o JOIN catalog_product_option_title t
      ON t.option_id=o.option_id AND t.store_id=0 AND t.title='Course Date' WHERE o.product_id=? ORDER BY o.option_id LIMIT 1`,[id]);
    if(!timeRow?.in_group_id || !dateOption) return failure("The course needs a valid Course Date and linked Course Time option.");
    const [[prior]]=await conn.query<RowDataPacket[]>(`SELECT v.option_type_id FROM catalog_product_option_type_value v
      JOIN catalog_product_option_type_title t ON t.option_type_id=v.option_type_id AND t.store_id=0
      WHERE v.option_id=? AND LOWER(TRIM(t.title))=LOWER(TRIM(?)) LIMIT 1`,[dateOption.option_id,label]);
    if(prior) return failure("This course date is already listed.");
    const [[max]]=await conn.query<RowDataPacket[]>(`SELECT COALESCE(MAX(v.in_group_id),0)+1 group_id,
      COALESCE(MAX(CASE WHEN v.option_id=? THEN v.sort_order END),0)+1 sort
      FROM catalog_product_option_type_value v JOIN catalog_product_option o ON o.option_id=v.option_id WHERE o.product_id=?`,[dateOption.option_id,id]);
    const [insert]=await conn.execute<ResultSetHeader>(`INSERT INTO catalog_product_option_type_value
      (option_id,sku,sort_order,in_group_id,dependent_ids,admin_managed) VALUES (?,'',?,?,?,1)`,[dateOption.option_id,max.sort,max.group_id,String(timeRow.in_group_id)]);
    await conn.query("INSERT INTO catalog_product_option_type_title (option_type_id,store_id,title) VALUES (?,0,?)",[insert.insertId,label]);
    await conn.query("UPDATE index_process SET status='require_reindex' WHERE indexer_code='catalog_product_price'");
    return success("Course date saved.");
  });
}

export const courseReturn = (body:Record<string,unknown>, tab?:string) => back(positiveId(body.id),positiveId(body.store),tab ?? field(body,"tab"));

