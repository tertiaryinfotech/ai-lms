// Contact Us leads: port of MMD_Leads (lead row, auto-reply with a recommended course) and
// MMD_LeadMail (the staff notification). MailerLite subscription (MMD_Marketing) is not called locally:
// the lead keeps mailerlite_status NULL, as on a site without a MailerLite group configured.

import type { ResultSetHeader } from "mysql2/promise";
import { PRODUCT, values } from "./catalog.js";
import { pool, q, STORE_ID } from "./db.js";
import { emailTemplate, escapeHtml, filterTemplate } from "./emailTemplate.js";
import { addressList, identity, sendMail, storefrontUrl } from "./mail.js";
import { storeConfig } from "./registrationPricing.js";

export type Lead = {
  name: string; email: string; telephone: string; company: string; courses: string; courseCode: string; comment: string;
  ip: string; userAgent: string;
};

const storeCode = async () => (await q<{ code: string }>("SELECT code FROM core_store WHERE store_id = ?", [STORE_ID]))[0]?.code ?? "";

export async function saveLead(lead: Lead) {
  const [result] = await pool.execute<ResultSetHeader>(
    `INSERT INTO mmd_lead (store_id, store_code, name, email, telephone, company, courses_interested, course_code, comment, ip, user_agent, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
    [STORE_ID, await storeCode(), lead.name, lead.email, lead.telephone, lead.company, lead.courses, lead.courseCode, lead.comment, lead.ip, lead.userAgent.slice(0, 255)],
  );
  return result.insertId;
}

/** MMD_LeadMail_Helper_Data::notify: the branded "New <lead type>" email to the sales mailbox. */
export async function notifyLead(id: number, leadType: string, lead: Lead, rows: [string, string][], extraTo: string[]) {
  const [template] = await q<{ template_id: number }>("SELECT template_id FROM core_email_template WHERE template_code = 'MMD Lead Notification'");
  if (!template) return false;
  const config = await storeConfig(["mmd_leadmail/notify/to_email", "mmd_leadmail/notify/cc", "contacts/email/sender_email_identity"]);
  const details = rows.filter(([, value]) => value.trim()).map(([label, value]) =>
    `<tr><td style="padding:8px 0;width:170px;color:#64748b;border-bottom:1px solid #eef2f7;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:8px 0;border-bottom:1px solid #eef2f7;color:#0f172a;">${escapeHtml(value).replace(/(\r\n|\n|\r)/g, "<br />$1")}</td></tr>`).join("");
  const vars = {
    lead_type: escapeHtml(leadType), lead_name: escapeHtml(lead.name), lead_email: escapeHtml(lead.email),
    telephone: escapeHtml(lead.telephone.trim() ? lead.telephone : "-"), details_html: details,
    message: escapeHtml(lead.comment.trim() ? lead.comment : "-"),
  };
  const { text, subject } = await emailTemplate(template.template_id);
  await sendMail({
    id: `lead-${id}-notify`, from: await identity(config["contacts/email/sender_email_identity"] || "general"),
    to: [config["mmd_leadmail/notify/to_email"] ?? "sales@tertiarycourses.com.sg", ...extraTo],
    cc: addressList(config["mmd_leadmail/notify/cc"] ?? "angch@tertiaryinfotech.com,tansc@tertiaryinfotech.com"),
    replyTo: lead.email, subject: filterTemplate(subject, vars), html: filterTemplate(text, vars),
  });
  return true;
}

// MMD_Leads_Helper_Data::_synonymMap: enquiry words -> concept keywords found in WSQ course names.
const synonyms: Record<string, string[]> = {
  claude: ["ai", "agentic", "coding", "vibe"], chatgpt: ["ai", "chatgpt", "generative", "prompt"], gpt: ["ai", "generative"],
  openai: ["ai", "generative"], copilot: ["ai", "coding", "vibe"], cursor: ["ai", "coding", "vibe"], codex: ["ai", "coding", "vibe"],
  gemini: ["ai", "generative"], llm: ["ai", "generative", "nlp"], genai: ["ai", "generative"], chatbot: ["ai", "chatbot", "agent"],
  bot: ["agent", "automation"], prompt: ["prompt", "generative", "ai"],
  agent: ["agentic", "ai", "automation"], agents: ["agentic", "ai", "automation"], agentic: ["agentic", "ai"],
  automation: ["automation", "agentic", "workflow"], automate: ["automation", "agentic"], workflow: ["workflow", "automation", "agentic"],
  workflows: ["workflow", "automation", "agentic"], n8n: ["n8n", "automation", "agentic"], zapier: ["automation", "agentic"],
  rpa: ["automation"], langflow: ["agentic", "ai", "langflow"], flowise: ["agentic", "ai", "flowise"],
  vibe: ["vibe", "coding"], coding: ["coding", "vibe", "programming"], code: ["coding", "programming"], program: ["programming", "coding"],
  programming: ["programming", "coding"], developer: ["coding", "web", "app"], fullstack: ["full stack", "web", "coding"],
  python: ["python", "programming"], javascript: ["javascript", "web", "coding"], react: ["react", "web", "app"], flutter: ["flutter", "app", "mobile"],
  machine: ["machine learning", "ai"], learning: ["machine learning"], ml: ["machine learning", "ai"], deep: ["deep learning", "ai"],
  data: ["data", "analytics"], analytics: ["analytics", "data"], analysis: ["analytics", "data"], tensorflow: ["tensorflow", "machine learning"],
  pytorch: ["pytorch", "machine learning"], powerbi: ["power bi", "analytics"], tableau: ["tableau", "analytics"], excel: ["excel", "spreadsheet"],
  sql: ["sql", "database"], statistics: ["statistics", "data"],
  web: ["web", "app"], website: ["web"], app: ["app", "web"], apps: ["app", "web"], mobile: ["app", "mobile"], cloud: ["cloud", "aws"],
  aws: ["aws", "cloud"], bedrock: ["aws", "ai", "generative"],
  cyber: ["cybersecurity", "security"], cybersecurity: ["cybersecurity", "security"], security: ["cybersecurity", "security"],
  marketing: ["marketing", "digital marketing"], digital: ["digital marketing", "marketing"], seo: ["seo", "marketing"],
  social: ["social media", "marketing"], ads: ["ads", "marketing"], ppc: ["ppc", "ads", "marketing"],
  design: ["design", "ui"], ui: ["ui", "design"], ux: ["ux", "design"], image: ["image", "generative"], video: ["video", "generative"],
  graphic: ["design", "graphic"], blockchain: ["blockchain", "web3"], web3: ["web3", "blockchain"], crypto: ["blockchain", "web3"],
};
const stopWords = new Set(["and", "the", "for", "with", "how", "can", "you", "are", "our", "your", "please", "course", "courses", "class",
  "classes", "training", "trainings", "about", "info", "information", "interested", "interest", "want", "would", "like", "know", "more",
  "this", "that", "need", "looking", "learn", "learning", "enquiry", "enquire", "register", "registration", "have", "any", "some", "will",
  "from", "into", "what", "when", "where", "which", "pls", "kindly"]);
const keepShort = new Set(["ai", "ml", "ux", "ui", "vr", "ar", "bi", "3d"]);

function keywords(text: string) {
  const raw = new Set<string>();
  for (const word of text.toLowerCase().split(/[^a-z0-9]+/)) {
    if (!word || word === "wsq" || word === "tgs" || stopWords.has(word)) continue;
    if (word.length < 3 && !keepShort.has(word)) continue;
    raw.add(word);
  }
  const expanded = new Set([...raw].flatMap((word) => synonyms[word] ?? []));
  return { raw: [...raw], expanded: [...expanded] };
}

type Spec = { kind: "wsq" | "generic"; skuPrefix: string; excludePrefix: string };

/** Enabled, visible courses of this store, optionally limited to a SKU substring. */
async function courses(spec: Spec, skuContains?: string) {
  const rows = await q<{ id: number; sku: string }>(
    `SELECT p.entity_id id, p.sku FROM catalog_product_entity p
       JOIN catalog_product_website w ON w.product_id = p.entity_id JOIN core_store s ON s.website_id = w.website_id AND s.store_id = ?
      WHERE (? = '' OR p.sku LIKE CONCAT(?, '%')) AND (? = '' OR p.sku NOT LIKE CONCAT(?, '%')) AND (? IS NULL OR p.sku LIKE CONCAT('%', ?, '%'))
      ORDER BY p.entity_id`,
    [STORE_ID, spec.skuPrefix, spec.skuPrefix, spec.excludePrefix, spec.excludePrefix, skuContains ?? null, skuContains ?? null],
  );
  const data = await values(PRODUCT, rows.map((r) => r.id), ["name", "url_key", "status", "visibility"]);
  return rows.map((r): Record<string, any> => ({ ...r, ...data.get(r.id)! }))
    .filter((p) => Number(p.status) === 1 && Number(p.visibility) !== 1)
    .map((p) => ({ sku: p.sku, name: String(p.name ?? ""), url: `${storefrontUrl}${p.url_key}.html` }));
}

/** MMD_Leads_Helper_Data::recommendCourse. */
async function recommend(lead: Lead) {
  const code = await storeCode();
  const spec: Spec | null = code === "singapore" ? { kind: "wsq", skuPrefix: "TGS-", excludePrefix: "" }
    : code === "nigeria" ? { kind: "generic", skuPrefix: "", excludePrefix: "TGS-" } : null;
  if (!spec) return null;
  const given = lead.courseCode.trim().toUpperCase();
  let course = given ? (await courses(spec, given))[0] : undefined;
  if (!course) {
    const words = keywords(`${lead.courses} ${lead.comment} ${lead.courseCode}`.trim());
    if (!words.raw.length && !words.expanded.length) return null;
    let best = 0;
    for (const candidate of await courses(spec)) {
      const name = candidate.name.toLowerCase();
      let score = 0;
      for (const word of words.raw) if (new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(name)) score += 3;
      for (const concept of words.expanded) if (name.includes(concept)) score += 1;
      if (score > best) { best = score; course = candidate; }
    }
    if (best < 3) return null;
  }
  return course ? { ...course, kind: spec.kind } : null;
}

/** MMD_Leads_Helper_Data::buildCourseInfoHtml. */
async function courseInfoHtml(lead: Lead) {
  const rec = await recommend(lead);
  if (!rec) {
    return `<p style="margin:0 0 14px;">Our training consultants will personally follow up to recommend the best-fit course for your goals. In the meantime, you are welcome to browse our full course catalogue here: <a href="${storefrontUrl}" style="color:#2563eb;">${storefrontUrl}</a></p>`;
  }
  const wsq = rec.kind === "wsq";
  const msf = escapeHtml("https://www.myskillsfuture.gov.sg/content/portal/en/training-exchange/course-directory/course-detail.html?courseReferenceNumber=" + encodeURIComponent(rec.sku));
  const portalRow = wsq ? `<div><strong>Apply now at MySkillsFuture Portal:</strong> <a href="${msf}" style="color:#2563eb;">${msf}</a></div>` : "";
  const url = escapeHtml(rec.url);
  return `<p style="margin:0 0 12px;">${wsq ? "We recommend the following WSQ course based on your query:" : "We recommend the following course based on your query:"}</p>`
    + '<table cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 14px; border:1px solid #e2e8f0; border-radius:8px; background:#f8fafc;">'
    + '<tr><td style="padding:16px 18px; font-size:14px; line-height:1.6; color:#0f172a;">'
    + `<div style="margin-bottom:4px;"><strong>Course Title:</strong> ${escapeHtml(rec.name)}</div>`
    + `<div style="margin-bottom:4px;"><strong>Course Code:</strong> ${escapeHtml(rec.sku)}</div>`
    + `<div${portalRow ? ' style="margin-bottom:4px;"' : ""}><strong>Course Link:</strong> <a href="${url}" style="color:#2563eb;">${url}</a></div>`
    + portalRow + "</td></tr></table>"
    + '<p style="margin:0 0 12px;">You can find more information about the course, such as the course info, and available course run dates on the link above.</p>'
    + (wsq ? '<p style="margin:0 0 14px;">No upfront payment is required when registering. We will apply the Workforce Skills Qualifications (WSQ) subsidy on your behalf, and you may use your SkillsFuture Singapore Credit to offset the remaining course fee.</p>' : "");
}

/** MMD_Leads_Helper_Data::sendAutoReply: acknowledgement to the visitor, CC the training team. */
export async function sendAutoReply(id: number, lead: Lead) {
  const config = await storeConfig(["mmd_leads/auto_reply/enabled", "mmd_leads/auto_reply/email_template", "mmd_leads/auto_reply/cc", "contacts/email/sender_email_identity", "general/store_information/name"]);
  const setStatus = (status: string) => pool.execute(
    `UPDATE mmd_lead SET auto_reply_status = ?, auto_replied_at = IF(? = 'sent', UTC_TIMESTAMP(), auto_replied_at), updated_at = UTC_TIMESTAMP() WHERE lead_id = ?`, [status, status, id],
  );
  if (config["mmd_leads/auto_reply/enabled"] === "0") return setStatus("skipped");
  try {
    const brands: Record<string, string> = { singapore: "Tertiary Courses Singapore", malaysia: "Tertiary Courses Malaysia", nigeria: "Tertiary Courses Nigeria" };
    const frontendName = config["general/store_information/name"] ?? "";
    const vars = {
      lead_name: lead.name.trim().split(/\s+/)[0] || "Learner",
      course_info_html: await courseInfoHtml(lead),
      contact_html: '<p style="margin:0 0 14px;">If you have any questions or need assistance on course registration, simply reply to this email and our training consultants will be glad to help.</p>',
      "store.frontend_name": frontendName,
      store_brand: brands[await storeCode()] ?? (frontendName || "Tertiary Infotech Academy"),
    };
    const { text, subject } = await emailTemplate(config["mmd_leads/auto_reply/email_template"] ?? "");
    await sendMail({
      id: `lead-${id}-auto-reply`, from: await identity(config["contacts/email/sender_email_identity"] || "general"),
      to: [lead.email], cc: addressList(config["mmd_leads/auto_reply/cc"] ?? "angch@tertiaryinfotech.com,tansc@tertiaryinfotech.com"),
      subject: filterTemplate(subject, vars), html: filterTemplate(text, vars),
    });
    await setStatus("sent");
  } catch (error) {
    console.error("Lead auto-reply failed:", (error as Error).message);
    await setStatus("failed");
  }
}
