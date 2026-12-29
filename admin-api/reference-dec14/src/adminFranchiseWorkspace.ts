import type { RowDataPacket } from "mysql2/promise";
import { q } from "./db.js";
import { escapeHtml as esc } from "./emailTemplate.js";
import { field, failure, positiveId, success, transaction } from "./adminClassData.js";
import { loopbackBase } from "./adminTrainerSync.js";
import { actionLink, actionPath, decimal, fieldsCard, grid, hidden, title, url, type Query } from "./adminWorkspaceUi.js";

const path="/adminlogin/franchisereport/index/";
const prefix="mmd/franchise_report/react_local_";
const sections=[["","Franchise Control Center"],["completed","Completed Classes"],["fees","Fees & Payments"],["courses","Course Sync"],
  ["categories","Category Sync"],["schedules","Schedule Sync"],["settings","Partner Settings"]];
const countries=["my","gh"] as const;
const partnerLabel={my:"Malaysia",gh:"Ghana"};
async function partnerSettings() {
  const [a,b]=await Promise.all(countries.map(async (partner)=>{
    const rows=await q<{path:string;value:string}>("SELECT path,value FROM core_config_data WHERE scope='default' AND scope_id=0 AND path IN (?)",
      [[prefix+partner+"_url",prefix+partner+"_key"]]);
    return {partner,url:rows.find((r)=>r.path.endsWith("_url"))?.value ?? "",key:rows.find((r)=>r.path.endsWith("_key"))?.value ?? ""};
  }));
  return [a,b];
}

export async function franchisePage(params: Query) {
  const key=sections.some(([k])=>k===params.section)?params.section:"";
  const name=sections.find(([k])=>k===key)![1];
  const nav='<div id="adminActionsRow"><ul class="tabs tabs-relocated">'+sections.map(([id,label])=>
    `<li><a class="${id===key?"active":""}" href="${esc(url(path,id?{section:id}:{}))}"><span>${esc(label)}</span></a></li>`).join("")+"</ul></div>";
  let content:string;
  if (key==="fees") {
    const fees=await q<{id:number;source_country:string;class_code:string;course_title:string;start_date:string;billable_learners:number;currency:string;amount:number;status:string;note:string|null}>(
      `SELECT id,source_country,class_code,course_title,DATE_FORMAT(start_date,'%Y-%m-%d') start_date,
      billable_learners,currency,amount,status,note FROM mmd_franchise_class_fee ORDER BY start_date DESC,id DESC LIMIT 100`);
    content=grid("franchise_fees","Fees & Payments",["Franchise","Class ID","Course","Start Date","Billable Learners","Amount","Status","Action"],
      fees.map((r)=>[esc(r.source_country),esc(r.class_code),esc(r.course_title),esc(r.start_date),String(r.billable_learners),
        decimal(r.amount,r.currency),esc(r.status),`<form action="${actionPath("franchise-fee")}" method="post">${hidden("id",r.id)}
        ${hidden("status",r.status==="completed"?"pending":"completed")}<input class="input-text" name="note" aria-label="Fee note" maxlength="255"
         value="${esc(r.note ?? "")}"> <button class="mm-btn" type="submit">${r.status==="completed"?"Revert to Pending":"Mark as Paid"}</button></form>`]));
  } else if (key==="completed") {
    const classes=await q<{country:string;code:string;title:string;start:string;trainer:string;learners:number}>(`SELECT source_country country,class_code code,
      course_title title,DATE_FORMAT(start_date,'%Y-%m-%d') start,trainer_name trainer,learners_attended learners
      FROM mmd_franchise_completed_classes ORDER BY start_date DESC,id DESC LIMIT 100`);
    content=grid("franchise_completed","Completed Classes",["Franchise","Class ID","Course","Start Date","Trainer","Attended"],
      classes.map((r)=>[esc(r.country),esc(r.code),esc(r.title),esc(r.start),esc(r.trainer??""),String(r.learners)]))
      + `<form action="${actionPath("franchise-pull")}" method="post"><button class="mm-btn" type="submit">Pull Now</button></form>`;
  } else if (key==="settings") {
    const settings=await partnerSettings();
    content=settings.map((p)=>`<form action="${actionPath("franchise-settings")}" method="post">
      ${hidden("partner",p.partner)}${fieldsCard(partnerLabel[p.partner],[{name:"partner_url",label:"Partner Base URL",value:p.url,kind:"url"}])}
      <label>Local API Key ${p.key?"(set)":""} <input type="password" class="input-text" name="partner_key" autocomplete="new-password"></label>
      <button class="mm-btn-primary" type="submit">Save Partner Settings</button></form>`).join("");
  } else if (key) {
    content=grid("franchise_sync",name,["Partner","Configured","Action"],(await partnerSettings()).map((p)=>[partnerLabel[p.partner],p.key && p.url?"Yes":"No",
      `<form action="${actionPath("franchise-sync")}" method="post">${hidden("partner",p.partner)}${hidden("op",key)}
        <button class="mm-btn" type="submit"${!p.key || !p.url ? " disabled" : ""}>Sync ${esc(key)}</button></form>`]),
      {actions:actionLink("Partner Settings",url(path,{section:"settings"}))});
  } else {
    const [summary,rows]=await Promise.all([
      q<{country:string;classes:number;learners:number;attended:number;certs:number}>(`SELECT source_country country,COUNT(*) classes,
        COALESCE(SUM(enrolled),0) learners,COALESCE(SUM(attended),0) attended,COALESCE(SUM(certs_issued),0) certs
        FROM mmd_franchise_classes GROUP BY source_country ORDER BY source_country`),
      q<{country:string;code:string;title:string;start:string;status:string;enrolled:number}>(`SELECT source_country country,class_code code,course_title title,
        DATE_FORMAT(start_date,'%Y-%m-%d') start,status,enrolled FROM mmd_franchise_classes ORDER BY start_date DESC,id DESC LIMIT 100`),
    ]);
    content=grid("franchise_summary","Franchise Summary",["Franchise","Classes","Learners","Attended","Certificates"],
      summary.map((r)=>[esc(r.country),String(r.classes),String(r.learners),String(r.attended),String(r.certs)]))
      +grid("franchise_classes","Class Ledger",["Franchise","Class ID","Course","Start Date","Status","Enrolled"],
        rows.map((r)=>[esc(r.country),esc(r.code),esc(r.title),esc(r.start),esc(r.status??""),String(r.enrolled)]));
  }
  return title(name,nav+content,params.msg);
}

export async function updateFranchise(action:string,body:Record<string,unknown>,email:string) {
  if(action==="franchise-sync") {
    const op=field(body,"op");
    if(!["courses","categories","schedules"].includes(op))return failure("Invalid sync operation.");
    const partner=(await partnerSettings()).find((item)=>item.partner===field(body,"partner"));
    const base=loopbackBase(partner?.url ?? "");
    if(!partner?.key || !base)return failure("Configure a loopback partner fixture first.");
    try{
      const res=await fetch(base+"/courses/api_sync_trigger", {method:"POST",headers:{"x-api-key":partner.key,Accept:"application/json"},
        body:new URLSearchParams({op}),redirect:"error",signal:AbortSignal.timeout(30000)});
      if(!res.ok)return failure(`The local partner returned HTTP ${res.status}.`);
      const result=await res.json() as {success?:boolean;created?:number;updated?:number;errors?:number};
      if(result.success!==true)return failure("The local partner rejected the sync.");
      return success(`Synced ${op} to ${partnerLabel[partner.partner]}. Created ${positiveId(result.created)}, updated ${positiveId(result.updated)}, errors ${positiveId(result.errors)}.`);
    }catch {return failure("The local partner fixture could not be reached.");}
  }
  if(action==="franchise-settings") {
    const partner=countries.find((x)=>x===field(body,"partner")), partnerUrl=loopbackBase(field(body,"partner_url")), key=field(body,"partner_key");
    if(!partner || !partnerUrl || key.length>512 || /[^\x21-\x7e]/.test(key)) return failure("Enter a valid loopback partner URL and key.");
    const rows=[[prefix+partner+"_url",partnerUrl],...(key?[[prefix+partner+"_key",key]]:[])];
    await q("INSERT INTO core_config_data (scope,scope_id,path,value) VALUES ? ON DUPLICATE KEY UPDATE value=VALUES(value)",
      [rows.map(([path,val])=>["default",0,path,val])]);
    return success("Partner settings saved.");
  }
  if(action==="franchise-fee") {
    const id=positiveId(body.id), status=field(body,"status"),note=field(body,"note").slice(0,255);
    if (!id||!["pending","completed"].includes(status)) return failure("Invalid fee row or status.");
    return transaction(async(conn)=>{
      const [[row]]=await conn.query<RowDataPacket[]>("SELECT id FROM mmd_franchise_class_fee WHERE id=? FOR UPDATE",[id]);
      if(!row) return failure("Fee row not found.");
      await conn.query(`UPDATE mmd_franchise_class_fee SET status=?,paid_at=IF(?='completed',UTC_TIMESTAMP(),NULL),paid_by=?,note=? WHERE id=?`,
        [status,status,status==="completed"?email.slice(0,128):null,note||null,id]);
      return success(status==="completed"?"Marked as paid.":"Reverted to pending.");
    });
  }
  return pullCompleted();
}

async function pullCompleted() {
  const partners=(await partnerSettings()).filter((p)=>p.key&&loopbackBase(p.url));
  if(!partners.length) return failure("Add a loopback fixture in Partner Settings before pulling.");
  let count=0;
  for(const p of partners) {
    for(let page=1;page<=100;page++) {
      try {
        const response=await fetch(loopbackBase(p.url)+"/courses/api_completed_classes?"+new URLSearchParams({page:String(page),page_size:"200"}),
          {headers:{"x-api-key":p.key,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(10000)});
        if(!response.ok) return failure(partnerLabel[p.partner]+" fixture returned HTTP "+response.status+".");
        const data=await response.json() as { success?:boolean; classes?:Record<string,unknown>[]; data?:Record<string,unknown>[]; total_pages?:number };
        const rows=data.classes??data.data;
        if(data.success!==true||!Array.isArray(rows)||rows.length>200) return failure("The partner fixture returned an invalid class page.");
        for(const row of rows) {
          const code=field(row,"class_code") || field(row,"class_id"), start=field(row,"start_date"), end=field(row,"end_date")||start;
          if(!code||!/^\d{4}-\d\d-\d\d$/.test(start)||!/^\d{4}-\d\d-\d\d$/.test(end)) continue;
          await q(`INSERT INTO mmd_franchise_completed_classes
            (source_country,class_code,course_title,course_code,start_date,end_date,trainer_name,learners_attended,pulled_at)
            VALUES (?,?,?,?,?,?,?,?,UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE course_title=VALUES(course_title), course_code=VALUES(course_code),
            start_date=VALUES(start_date),end_date=VALUES(end_date),trainer_name=VALUES(trainer_name),learners_attended=VALUES(learners_attended),pulled_at=VALUES(pulled_at)`,
            [p.partner.toUpperCase(),code.slice(0,64),field(row,"course_title").slice(0,255),field(row,"course_code").slice(0,64),start,end,
              field(row,"trainer_name").slice(0,128),positiveId(row.learners_attended)]);
          count++;
        }
        if(page >= (positiveId(data.total_pages) || 1)) break;
      }catch { return failure(partnerLabel[p.partner]+" fixture could not be reached or returned invalid data."); }
    }
  }
  return success("Pulled "+count+" completed classes.");
}

