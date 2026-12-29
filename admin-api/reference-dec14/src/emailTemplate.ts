// Port of the parts of Varien_Filter_Template / Mage_Core_Model_Email_Template_Filter that the
// storefront's transactional emails use: {{depend}}, {{if}}{{else}}, {{var}}, {{htmlescape var=}},
// {{store url=""}} and {{layout}}. Templates come from core_email_template, as on the PHP site.

import { q } from "./db.js";
import { storefrontUrl } from "./mail.js";

/**
 * Values the template can print. A key is either a plain path ("order.increment_id") or the exact
 * expression written in the template ("order.getCreatedAtFormated('long')"), so method calls used by
 * the templates are supplied precomputed.
 */
export type TemplateVars = Record<string, unknown>;

export const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[char]!));

function lookup(vars: TemplateVars, expression: string): unknown {
  const expr = expression.trim().replace(/^\$/, "");
  if (expr in vars) return vars[expr];
  let value: unknown = vars;
  for (const part of expr.split(".")) {
    if (value == null || typeof value !== "object") return "";
    value = (value as Record<string, unknown>)[part];
  }
  return value ?? "";
}

const text = (value: unknown) => (value == null || value === false ? "" : String(value));
const param = (params: string, name: string) => params.match(new RegExp(`${name}=(?:"([^"]*)"|'([^']*)'|(\\S+))`))?.slice(1).find((v) => v !== undefined);

export function filterTemplate(template: string, vars: TemplateVars, layout: (params: string) => string = () => "") {
  let out = template.replace(/{{depend\s*(.*?)}}([\s\S]*?){{\/depend}}/g, (_m, expr: string, body: string) =>
    text(lookup(vars, expr)) === "" ? "" : body);
  out = out.replace(/{{if\s*(.*?)}}([\s\S]*?)(?:{{else}}([\s\S]*?))?{{\/if}}/g, (_m, expr: string, yes: string, no = "") =>
    text(lookup(vars, expr)) === "" ? no : yes);
  return out.replace(/{{(\w+)(.*?)}}/g, (whole, directive: string, params: string) => {
    if (directive === "var") return text(lookup(vars, params));
    if (directive === "htmlescape") return escapeHtml(text(lookup(vars, param(params, "var") ?? "")));
    if (directive === "store") return storefrontUrl + (param(params, "url") ?? "").replace(/^\//, "");
    if (directive === "layout") return layout(params);
    return whole;
  });
}

export async function emailTemplate(id: number | string) {
  const [row] = await q<{ template_text: string; template_subject: string; template_type: number }>(
    "SELECT template_text, template_subject, template_type FROM core_email_template WHERE template_id = ?", [id],
  );
  if (!row) throw new Error(`Email template ${id} is missing.`);
  return { text: row.template_text, subject: row.template_subject, html: Number(row.template_type) === 2 };
}
