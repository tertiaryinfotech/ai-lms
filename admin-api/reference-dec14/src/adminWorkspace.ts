import { escapeHtml as esc } from "./emailTemplate.js";
import { q } from "./db.js";
import { currentStaff, storeToday } from "./adminDashboard.js";
import { can, classRoles, failure, field, positiveId } from "./adminClassData.js";
import { categoryOrderingPage, registrationsPage, saveCategoryOrder, saveSearchTerm, scheduleTemplatesPage, searchTermsPage, trainingCalendarPage } from "./adminCatalogWorkspace.js";
import { addCourseDate, courseEditorPage, courseReturn, coursesPage, saveCourseWorkspace } from "./adminCourseWorkspace.js";
import { bankSettings, companySettings, providerSettings, saveSettings, settingsReturn } from "./adminWorkspaceSettings.js";
import { franchisePage, updateFranchise } from "./adminFranchiseWorkspace.js";
import { actionLink, grid, scopeFor, title, url, type Query } from "./adminWorkspaceUi.js";
import { saveAccountTheme } from "./learnerTheme.js";

type Staff = NonNullable<Awaited<ReturnType<typeof currentStaff>>>;
const permissionDenied='<p role="status">Access denied.</p>';
const canCatalog=(staff:Staff)=>can(staff,[...classRoles,"developer"]);
export async function workspacePage(staff:Staff,p:Query) {
  const area=p.area, action=p.action, id=positiveId(p.id);
  if(area==="franchisereport") return staff.roles.includes("franchise_admin")?franchisePage(p):permissionDenied;
  if(area==="calendar" && staff.roles.includes("trainer") && !can(staff,classRoles)) return roleDashboard(staff);
  if(!(area==="catalog_product" || area==="catalog_category" || area==="categorysort" || area==="catalog_search" ? canCatalog(staff) : can(staff,classRoles))) return permissionDenied;
  if(area==="catalog_product") return id?courseEditorPage(id,p):coursesPage(p);
  if(area==="catalog_search") return searchTermsPage(p,id);
  if(area==="catalog_category" || area==="categorysort") return categoryOrderingPage(p);
  if(area==="sales_order") return registrationsPage(p,id);
  if(area==="calendar") return trainingCalendarPage(p,storeToday());
  if(area==="customoptions_options") return scheduleTemplatesPage(p,id,action==="distribution");
  if(area==="system_config") return p.section==="payment"?bankSettings(p):providerSettings(p);
  return null;
}

const apiRows=[
  ["Storefront","/resolve, /pages/*","Course catalogue, category pages and public content"],
  ["Registration","/storefront-actions/*","Cart, course registration, reviews and local email"],
  ["Learner","/learner/*","Account, class and registration views"],
  ["Operations","/pages/adminlogin/workspace","Registration, course, schedule and settings screens"],
  ["Staff","/adminlogin/rolemanagement/*","Staff accounts, approvals and local trainer import"],
  ["Class Management","/adminlogin/class-actions/*","Class, trainer invitations, rosters and manual attendance"],
];
export async function dashboardWorkspacePanel(staff:Staff,p:Query) {
  if(p.mode==="editing" && positiveId(p.course_id)) return canCatalog(staff)?courseEditorPage(positiveId(p.course_id),p):permissionDenied;
  if(p.panel==="courses") return canCatalog(staff)?coursesPage(p):permissionDenied;
  if(p.panel==="companysetting") return can(staff,classRoles)?companySettings(p):permissionDenied;
  if(p.panel==="api_summary") return canCatalog(staff)?title("API Summary",
    grid("api_summary","Local API Routes",["Area","Route","Purpose"],apiRows.map((r)=>r.map(esc)))):permissionDenied;
  if(p.panel==="trainers") {
    if(!can(staff,classRoles)) return permissionDenied;
    const trainers=await q<{name:string;email:string;status:number}>(`SELECT title name,email,status FROM courses_trainers ORDER BY title,trainers_id LIMIT 250`);
    return title("View Trainers",grid("legacy_trainers","Trainer Directory",["Name","Email","Status"],
      trainers.map((r)=>[esc(r.name),esc(r.email??""),r.status?"Active":"Inactive"]),
      {actions:actionLink("Manage Trainer Accounts","/adminlogin/rolemanagement/index/?role=trainer")}));
  }
  if(p.panel==="credentials") return can(staff,classRoles)?title("Credentials",
    actionLink("Company Settings","/adminlogin/dashboard/?panel=companysetting")+" "
    +actionLink("Bank Payment Setup","/adminlogin/system_config/edit/section/payment/")+" "
    +actionLink("LMS Connection Settings","/adminlogin/rolemanagement/index/?role=trainer")):permissionDenied;
  return null;
}

export async function roleDashboard(staff:Staff) {
  if(staff.roles.includes("franchise_admin")&&!can(staff,classRoles)) return franchisePage({});
  if(staff.roles.includes("trainer")&&!can(staff,[...classRoles,"developer","marketing"])) {
    const today=storeToday();
    const classes=await q<{id:string;code:string;title:string;day:string;run:number}>(`SELECT cr.class_id id,cr.course_sku code,
      COALESCE(v.value,cr.course_sku) title,DATE_FORMAT(cr.course_start_date,'%Y-%m-%d') day,cr.run_id run FROM course_runs cr
      LEFT JOIN catalog_product_entity_varchar v ON v.entity_id=cr.product_id AND v.store_id=0
        AND v.attribute_id=(SELECT attribute_id FROM eav_attribute WHERE entity_type_id=4 AND attribute_code='name')
      WHERE COALESCE(cr.course_end_date,cr.course_start_date)>=? AND (cr.trainer_user_id=? OR
        (COALESCE(cr.trainer_user_id,0)=0 AND EXISTS (SELECT 1 FROM courses_trainers t WHERE t.relation_id=cr.trainer_option_id AND t.email=?)))
      ORDER BY cr.course_start_date LIMIT 50`,[today,staff.id,staff.email]);
    return title("Trainer Dashboard",grid("trainer_classes","My Classes",["Class ID","Course","Course Code","Start Date","Attendance"],
      classes.map((c)=>[esc(c.id),esc(c.title),esc(c.code),esc(c.day),actionLink("E-Attendance",url("/adminlogin/attendance/index/",{run_id:c.run}))])));
  }
  if(staff.roles.includes("developer")&&!can(staff,classRoles)) return title("Developer Dashboard",
    actionLink("Manage Courses","/adminlogin/catalog_product/")+" "+actionLink("Course Categories","/adminlogin/catalog_category/"));
  if(staff.roles.includes("marketing")&&!can(staff,classRoles)) {
    const summary=await q<{n:number;hits:number}>(`SELECT COUNT(*) n, COALESCE(SUM(popularity),0) hits FROM catalogsearch_query`);
    return title("Marketing Dashboard",grid("marketing_search","Search activity",["Search Terms","Searches"],summary.map((r)=>[String(r.n),String(r.hits)])));
  }
  return null;
}

export async function workspaceSave(staff:Staff,action:string,body:Record<string,unknown>) {
  const id=positiveId(body.id), store=positiveId(body.store);
  if(action==="admin-theme") {
    const persisted=await saveAccountTheme({operatorId:staff.id},field(body,"pref"));
    return persisted?{success:true,message:"Theme saved."}:failure("Invalid theme.");
  }
  if(action.startsWith("franchise-")) {
    if(!staff.roles.includes("franchise_admin") || !["franchise-settings","franchise-fee","franchise-pull","franchise-sync"].includes(action)) return failure("Access denied.");
    const section=action==="franchise-settings"?"settings":action==="franchise-fee"?"fees":action==="franchise-sync"?field(body,"op"):"completed";
    const result=await updateFranchise(action,body,staff.email);
    return { ...result, redirect:url("/adminlogin/franchisereport/index/",{section,msg:result.message}) };
  }
  if(["search-save","category-save","course-save","course-date-add"].includes(action)) {
    if(!canCatalog(staff)) return failure("Access denied.");
    const result=action==="search-save"?await saveSearchTerm(body):action==="category-save"?await saveCategoryOrder(body)
      :action==="course-save"?await saveCourseWorkspace(body):await addCourseDate(body);
    const redirect=action==="search-save"
      ? url(result.success?"/adminlogin/catalog_search/":`/adminlogin/catalog_search/edit/id/${id}/`,
        {store,q:field(body,"q"),page:positiveId(body.page)||1})
      :action==="category-save"?url("/adminlogin/catalog_category/",{store,id})
      :courseReturn(body,action==="course-date-add"?"schedule":undefined);
    return {...result,redirect:redirect+(redirect.includes("?")?"&":"?")+new URLSearchParams({msg:result.message})};
  }
  if(!can(staff,classRoles)||!["provider-save","company-save","bank-save"].includes(action)) return failure("Access denied.");
  const result=await saveSettings(action,body);
  const redirect=settingsReturn(action,store);
  return {...result,redirect:redirect+(redirect.includes("?")?"&":"?")+new URLSearchParams({msg:result.message})};
}

export { scopeFor };

