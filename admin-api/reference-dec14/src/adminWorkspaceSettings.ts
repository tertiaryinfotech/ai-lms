import type { PoolConnection } from "mysql2/promise";
import { q } from "./db.js";
import { escapeHtml as esc } from "./emailTemplate.js";
import { field, failure, positiveId, success, transaction } from "./adminClassData.js";
import { phpUnserialize } from "./phpUnserialize.js";
import { phpSerialize } from "./registrations.js";
import { actionLink, actionPath, fieldsCard, grid, hidden, scopeFor, storeBar, title, url, type Query, type SettingsField } from "./adminWorkspaceUi.js";

const settingsPath = "/adminlogin/system_config/edit/section/courses/", bankPath = "/adminlogin/system_config/edit/section/payment/";
const companyPath = "/adminlogin/dashboard/?panel=companysetting";
const bankPrefix = "payment/bankpayment/";
const bankColumns = [["account_holder","Account Holder"],["account_number","Account Number"],["bank_name","Bank Name"],["sort_code","Bank Code"],
  ["branch_code","Branch Code"],["iban","IBAN"],["bic","BIC"]] as const;
const yesNo: [string,string][] = [["0","No"],["1","Yes"]];
const provider: SettingsField[] = [
  ["provider_code","Provider Attribute"],["pro_spec_code","Provider Specialty Attribute"],["provider_area_code","Area Attribute"],
].map(([name,label]) => ({name:"courses/general/"+name,label,value:""}));
const identity: SettingsField[] = [
  {name:"details/name",label:"Company Name",value:"Tertiary Infotech Academy Pte Ltd"},
  {name:"details/short_name",label:"Company Short Name",value:"Tertiary Infotech"},
  {name:"details/uen",label:"UEN",value:""},
  {name:"details/address",label:"Address",value:"",kind:"textarea"},
  {name:"details/email",label:"Email",value:"",kind:"email"},
  {name:"details/tel",label:"Contact Number",value:""},
  {name:"details/website",label:"Website",value:"",kind:"url"},
  {name:"support/name",label:"Support Team Name",value:"Tertiary Infotech Academy"},
  {name:"support/email",label:"Support Email",value:"",kind:"email"},
  {name:"support/tel",label:"Support Number",value:""},
  {name:"gst/rate",label:"GST Rate (%)",value:"9",kind:"number"},
  {name:"gst/registered",label:"GST Registered",value:"1",choices:yesNo},
].map((f) => ({...f,name:"mmd_company/"+f.name})) as SettingsField[];

async function config(paths:string[], scope?:Awaited<ReturnType<typeof scopeFor>>) {
  const store=scope?.id ?? 0, website=scope?.selected?.website ?? 0;
  const rows=await q<{path:string;value:string}>(`SELECT path,value FROM core_config_data WHERE path IN (?) AND (
     (scope='default' AND scope_id=0) OR (scope='websites' AND scope_id=?) OR (scope='stores' AND scope_id=?))
     ORDER BY FIELD(scope,'default','websites','stores')`,[paths,website,store]);
  return Object.fromEntries(rows.map((r)=>[r.path,r.value]));
}
const form = (action:string, content:string, store?:number) => `<form method="post" action="${actionPath(action)}">
  ${store!==undefined?hidden("store",store):""}${content}<p><button type="submit" class="mm-btn-primary">Save Config</button></p></form>`;

async function writeConfig(conn:PoolConnection,data:Record<string,string>,store=0) {
  const rows=Object.entries(data).map(([path,value])=>[store?"stores":"default",store,path,value]);
  if(rows.length) await conn.query(`INSERT INTO core_config_data (scope,scope_id,path,value) VALUES ? ON DUPLICATE KEY UPDATE value=VALUES(value)`,[rows]);
}
const fieldValues=(fields:SettingsField[],data:Record<string,string>)=>fields.map((f)=>({...f,value:data[f.name]??f.value}));
export async function providerSettings(params:Query) {
  const scope=await scopeFor(params), values=await config(provider.map((f)=>f.name),scope);
  return title("Provider Manager",storeBar(settingsPath,params,scope)+form("provider-save",fieldsCard("General Settings",fieldValues(provider,values)),scope.id),params.msg);
}
export async function companySettings(params:Query) {
  const data=await config(identity.map((f)=>f.name));
  const groups=[["Company Details","details"],["Company Support Details","support"],["GST","gst"]];
  return title("Company Setting",form("company-save",groups.map(([label,key])=>
    fieldsCard(label,fieldValues(identity.filter((f)=>f.name.includes("/"+key+"/")),data))).join(""))
    + `<p>${actionLink("Bank Payment Setup",bankPath)}</p>`,params.msg);
}

async function bankFields():Promise<SettingsField[]> {
  const statuses=await q<{id:string;label:string}>(`SELECT s.status id,s.label FROM sales_order_status s ORDER BY s.label`);
  return ([
    {name:"active",label:"Enabled",value:"0",choices:yesNo},
    {name:"title",label:"Title",value:"Internet Bank Transfer"},
    {name:"order_status",label:"New order status",value:"pending",choices:statuses.map((r)=>[r.id,r.label])},
    {name:"sort_order",label:"Sort order",value:"0",kind:"number"},
    {name:"min_order_total",label:"Minimum Order Total",value:"",kind:"number"},
    {name:"max_order_total",label:"Maximum Order Total",value:"",kind:"number"},
    {name:"paywithinxdays",label:"Pay within X days",value:"",kind:"number"},
    {name:"customtext",label:"Custom text",value:"",kind:"textarea"},
    {name:"show_bank_accounts_in_pdf",label:"Show bank accounts in PDF",value:"0",choices:yesNo},
    {name:"show_customtext_in_pdf",label:"Show custom text in PDF",value:"0",choices:yesNo},
  ] as SettingsField[]).map((f)=>({...f,name:bankPrefix+f.name}));
}
function accountRows(stored:string) {
  try {
    const decoded=phpUnserialize(stored);
    if (!decoded || typeof decoded!=="object" || Array.isArray(decoded)) return [];
    const data=decoded as Record<string,unknown>;
    const list=bankColumns.map(([key])=>Array.isArray(data[key])?data[key] as unknown[]:data[key]&&typeof data[key]==="object"?Object.values(data[key]):[]);
    const size=Math.max(...list.map((items)=>items.length));
    return Array.from({length:size},(_,i)=>list.map((items)=>String(items[i]??"")));
  } catch { return []; }
}
export async function bankSettings(params:Query) {
  const scope=await scopeFor(params), fields=await bankFields();
  const values=await config([...fields.map((f)=>f.name),bankPrefix+"bank_accounts"],scope);
  const stored=accountRows(values[bankPrefix+"bank_accounts"]??"");
  const blank=bankColumns.map(()=>"");
  const accounts=grid("bank_accounts","Bank Accounts",bankColumns.map(([,label])=>label),
    [...stored,blank].map((row,index)=>row.map((value,i)=>`<input class="input-text" name="bank[${index}][${bankColumns[i][0]}]"
      aria-label="${bankColumns[i][1]}, account ${index+1}" maxlength="120" value="${esc(value)}">`)));
  return title("Bank Payment Setup",storeBar(bankPath,params,scope)+form("bank-save",fieldsCard("Internet Bank Transfer",fieldValues(fields,values))+accounts,scope.id),params.msg);
}

export async function saveSettings(action:string,body:Record<string,unknown>) {
  const scope=await scopeFor({store:field(body,"store")});
  const fields=action==="company-save"?identity:action==="provider-save"?provider:await bankFields();
  const out:Record<string,string>={};
  for (const item of fields) {
    const val=field(body,item.name);
    if (val.length>65500 || item.choices && !item.choices.some(([key])=>key===val)) return failure("Check " + item.label + ".");
    if (item.kind==="number" && val && (!/^\d+(?:\.\d+)?$/.test(val)||!Number.isFinite(Number(val)))) return failure("Enter a valid " + item.label + ".");
    if (item.kind==="email" && val && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) return failure("Enter a valid " + item.label + ".");
    if (item.kind==="url" && val && !/^https?:\/\/[^\s]+$/.test(val)) return failure("Enter a valid " + item.label + ".");
    if (val!=="" || typeof body[item.name]==="string") out[item.name]=val;
  }
  if (action==="bank-save") {
    const raw=body.bank;
    const accounts=raw && typeof raw==="object"?Object.values(raw).filter((r)=>r&&typeof r==="object") as Record<string,unknown>[]:[];
    if(accounts.length>50) return failure("Save at most 50 bank accounts.");
    const active=accounts.map((a)=>bankColumns.map(([key])=>field(a,key))).filter((a)=>a.some(Boolean));
    if(active.some((row)=>!row[0]||!row[1]||!row[2]||row.some((item)=>item.length>120))) return failure("Enter a holder, account number and bank name for each account.");
    const data=Object.fromEntries(bankColumns.map(([key],i)=>[key,active.map((r)=>r[i])]));
    out[bankPrefix+"bank_accounts"]=phpSerialize(data);
  }
  return transaction(async(conn)=>{
    await writeConfig(conn,out,action==="company-save"?0:scope.id);
    return success("Configuration saved.");
  });
}
export const settingsReturn=(action:string,store:number)=>action==="company-save"?companyPath:url(action==="bank-save"?bankPath:settingsPath,{store});

