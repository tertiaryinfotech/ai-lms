// PSEA Withdrawal Form submission (/psea-submission/): port of MMD_Psea. Singapore only. The learner's
// filled MOE form is checked (PDF/JPG/PNG by extension and file signature, max 8 MB) and emailed to the
// ops mailboxes with the file attached. Nothing is stored.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { layoutHtml } from "./cmsPage.js";
import { q, STORE_ID } from "./db.js";
import { escapeHtml } from "./emailTemplate.js";
import { identity, sendMail } from "./mail.js";
import { turnstileHtml, verifyTurnstile } from "./turnstile.js";

const template = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "snippets/pages/psea.html"), "utf8");
const MAX_FILE_BYTES = 8388608;
const TO_EMAIL = "enquiry@tertiaryinfotech.com";
const CC_EMAIL = "sales@tertiarycourses.com.sg";

export const pseaAvailable = async () =>
  (await q<{ code: string }>("SELECT code FROM core_store WHERE store_id = ?", [STORE_ID]))[0]?.code === "singapore";

// Session messages of MMD_Psea_IndexController, carried in the redirect as a code.
const messages: Record<string, string> = {
  sent: "Thank you! Your PSEA Withdrawal Form has been submitted. Our team will process it and get back to you shortly.",
  spam: "Spam check failed. Please refresh the page and try again.",
  details: "Please fill in your name and a valid email address.",
  attach: "Please attach your filled PSEA Withdrawal Form.",
  size: "The attached file is too large — please keep it under 8 MB.",
  upload: "The file upload failed. Please try again.",
  type: "Please attach the form as a PDF, JPG or PNG file.",
  send: "We could not send your submission. Please try again later or email it to enquiry@tertiaryinfotech.com.",
  failed: "Unable to submit your request. Please, try again later",
};

export async function pseaPageHtml(params: { course?: string; msg?: string; ext?: string }) {
  const code = params.msg ?? "";
  let text = messages[code];
  if (code === "mime" && /^(pdf|jpe?g|png)$/.test(params.ext ?? "")) text = `The attached file does not look like a valid ${params.ext!.toUpperCase()} file.`;
  const html = text ? `<ul class="messages"><li class="${code === "sent" ? "success-msg" : "error-msg"}"><ul><li><span>${escapeHtml(text)}</span></li></ul></li></ul>` : "";
  return layoutHtml("col1-layout", template
    .replace("{{MESSAGES}}", html)
    .replace("{{COURSE}}", escapeHtml(params.course ?? ""))
    .replace("{{TURNSTILE}}", turnstileHtml("")), "");
}

const signatures: Record<string, { mime: string; test: (b: Buffer) => boolean }> = {
  pdf: { mime: "application/pdf", test: (b) => b.subarray(0, 5).toString("latin1") === "%PDF-" },
  jpg: { mime: "image/jpeg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  jpeg: { mime: "image/jpeg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  png: { mime: "image/png", test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
};

class PseaError extends Error {
  constructor(public code: string, public ext = "") { super(code); }
}

function emailHtml(data: Record<string, string>, attachName: string) {
  const e = escapeHtml;
  const nl2br = (s: string) => e(s).replace(/(\r\n|\n|\r)/g, "<br />$1");
  const row = (label: string, value: string) => value.trim() === "" ? "" :
    `<tr><td style="padding:8px 0;width:170px;color:#64748b;border-bottom:1px solid #eef2f7;vertical-align:top;">${e(label)}</td><td style="padding:8px 0;border-bottom:1px solid #eef2f7;color:#0f172a;">${nl2br(value)}</td></tr>`;
  return '<div style="font-family:Arial,Helvetica,sans-serif;background:#f1f5f9;padding:24px 0;margin:0;">'
    + '<table align="center" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">'
    + '<tr><td style="background:#0f172a;padding:22px 28px;">'
    + '<div style="color:#ffffff;font-size:18px;font-weight:bold;">Tertiary Courses Singapore</div>'
    + '<div style="color:#4ade80;font-size:12px;letter-spacing:1px;text-transform:uppercase;margin-top:4px;">PSEA Form Submission</div>'
    + "</td></tr>"
    + '<tr><td style="padding:24px 28px;">'
    + '<p style="margin:0 0 16px;color:#0f172a;font-size:15px;line-height:1.5;">A learner submitted their filled <strong>PSEA Withdrawal Form</strong> (attached).</p>'
    + '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:14px;">'
    + row("Name", data.name)
    + '<tr><td style="padding:8px 0;width:170px;color:#64748b;border-bottom:1px solid #eef2f7;vertical-align:top;">Email</td>'
    + `<td style="padding:8px 0;border-bottom:1px solid #eef2f7;"><a href="mailto:${e(data.email)}" style="color:#0d9488;text-decoration:none;">${e(data.email)}</a></td></tr>`
    + row("Phone", data.telephone) + row("Course Code", data.course_code) + row("Attached File", attachName)
    + "</table>"
    + '<p style="margin:20px 0 6px;color:#64748b;font-size:12px;text-transform:uppercase;letter-spacing:1px;">Message</p>'
    + '<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:14px 16px;color:#334155;font-size:14px;line-height:1.55;">'
    + (data.message.trim() !== "" ? nl2br(data.message) : "-")
    + "</div></td></tr>"
    + '<tr><td style="background:#f8fafc;padding:16px 28px;border-top:1px solid #e2e8f0;color:#94a3b8;font-size:12px;line-height:1.5;">'
    + "Submitted via the PSEA submission form on tertiarycourses.com.sg. Reply to this email to respond directly to the learner."
    + "</td></tr></table></div>";
}

/** MMD_Psea_IndexController::postAction. Returns the page to redirect to. */
export async function submitPsea(form: FormData) {
  const value = (key: string) => { const v = form.get(key); return typeof v === "string" ? v.trim() : ""; };
  const course = value("course_code");
  try {
    if (value("hideit")) throw new PseaError("failed");
    const data = { name: value("name"), email: value("email"), telephone: value("telephone"), course_code: course, message: value("message") };
    if (!data.name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) throw new PseaError("details");
    if (!(await verifyTurnstile(form.getAll("cf-turnstile-response")))) throw new PseaError("spam");

    const file = form.get("psea_form");
    if (!(file instanceof File) || file.size === 0) throw new PseaError("attach");
    if (file.size > MAX_FILE_BYTES) throw new PseaError("size");
    const ext = path.extname(file.name).slice(1).toLowerCase();
    const kind = signatures[ext];
    if (!kind) throw new PseaError("type");
    const bytes = Buffer.from(await file.arrayBuffer());
    if (!kind.test(bytes)) throw new PseaError("mime", ext);
    let name = file.name.replace(/[^A-Za-z0-9._ -]/g, "");
    if (!name.replace(/\./g, "").trim()) name = `psea-withdrawal-form.${ext}`;

    try {
      const general = await identity("general");
      await sendMail({
        id: `psea-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        from: { name: "Tertiary Courses PSEA Submission", address: general.address || CC_EMAIL },
        to: [TO_EMAIL], cc: [CC_EMAIL], replyTo: { name: data.name, address: data.email },
        subject: `PSEA Form Submission — ${data.name}${course ? ` (${course})` : ""}`,
        html: emailHtml(data, name), attachments: [{ filename: name, content: bytes, contentType: kind.mime }],
      });
    } catch (error) {
      console.error("PSEA mail failed:", (error as Error).message);
      throw new PseaError("send");
    }
    return `/psea-submission/?${new URLSearchParams({ msg: "sent", ...(course ? { course } : {}) })}`;
  } catch (error) {
    if (!(error instanceof PseaError)) {
      console.error("PSEA submission failed:", (error as Error).message);
      return "/psea-submission/?msg=failed";
    }
    return `/psea-submission/?${new URLSearchParams({ msg: error.code, ...(error.ext ? { ext: error.ext } : {}) })}`;
  }
}
