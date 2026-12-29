import { readFileSync } from "node:fs";
import { escapeHtml as esc } from "./emailTemplate.js";
import { fill, positiveId } from "./adminClassData.js";
import { q, STORE_ID } from "./db.js";

const gridHtml = readFileSync(new URL("./snippets/admin/workspace-grid.html", import.meta.url), "utf8");
export type Query = Record<string, string>;
export type SettingsField = { name: string; label: string; value: string; kind?: "textarea" | "number" | "date" | "url" | "email"; choices?: [string,string][]; readOnly?: boolean };
export const url = (path: string, params: Record<string, string | number> = {}) => {
  const search = new URLSearchParams(Object.fromEntries(Object.entries(params).map(([k,v]) => [k, String(v)]))).toString();
  return path + (search ? "?" + search : "");
};
export const actionPath = (action: string) => `/adminlogin/workspace-action/${action}/`;
export const hidden = (name: string, value: string | number) => `<input type="hidden" name="${esc(name)}" value="${esc(String(value))}">`;
export const actionLink = (label: string, href: string) => `<a class="mm-btn mm-btn-sm" href="${esc(href)}">${esc(label)}</a>`;
export const title = (name: string, content: string, msg = "") => `<div class="rm-wrap"><h1 class="rm-title">${esc(name)}</h1>
  ${msg ? `<p role="status">${esc(msg)}</p>` : ""}${content}</div>`;
export const searchLike = (query = "") => "%" + query.trim().slice(0, 100).replace(/[%_\\]/g, "\\$&") + "%";
export const decimal = (value: string | number, currency = "SGD") => {
  const amount = Number(value);
  return /^[A-Z]{3}$/.test(currency) && Number.isFinite(amount)
    ? new Intl.NumberFormat("en-SG", { style: "currency", currency, currencyDisplay: "code" }).format(amount) : "—";
};

export function pageWindow(query: Query, total: number, limit = 50) {
  const pages = Math.max(Math.ceil(total / limit), 1), page = Math.min(positiveId(query.page) || 1, pages);
  return { page, pages, offset: (page - 1) * limit, limit, total };
}

export function paging(path: string, params: Query, page: ReturnType<typeof pageWindow>) {
  const { total, page: current, pages, offset, limit } = page;
  const at = (next: number) => esc(url(path, { ...params, page: next }));
  return `<div class="rm-pagination"><span class="rm-pagination-summary">${total ? `Showing ${offset + 1}–${Math.min(offset + limit, total)} of ${total.toLocaleString("en-SG")}` : "No records"}</span>
    <div class="rm-pagination-buttons">${current > 1 ? `<a class="rm-pagination-btn" href="${at(current - 1)}">← Prev</a>` : ""}
    ${current < pages ? `<a class="rm-pagination-btn" href="${at(current + 1)}">Next →</a>` : ""}</div></div>`;
}

export function filterForm(path: string, params: Query, placeholder: string, extra = "") {
  return `<form class="rm-filters" action="${esc(path)}" method="get">
    ${params.store !== undefined ? hidden("store", params.store) : ""}
    <div class="rm-search"><input type="search" name="q" aria-label="Search" value="${esc(params.q ?? "")}" placeholder="${esc(placeholder)}"></div>
    ${extra}<button class="mm-btn mm-btn-sm" type="submit">Search</button></form>`;
}

export function grid(id: string, name: string, head: string[], rows: string[][], extras: { actions?: string; filters?: string; pager?: string } = {}) {
  return fill(gridHtml, {
    GRID_ID: id, TITLE: esc(name), ACTIONS: extras.actions ?? "", FILTERS: extras.filters ?? "",
    HEAD: head.map((h) => `<th scope="col">${esc(h)}</th>`).join(""),
    BODY: rows.length ? rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join("")}</tr>`).join("")
      : `<tr><td colspan="${head.length}" class="a-center">No records found.</td></tr>`,
    PAGER: extras.pager ?? "",
  });
}

export function fieldInput(f: SettingsField) {
  const id = esc(f.name), value = esc(f.value);
  const control = f.choices ? `<select name="${id}" id="${id}">${f.choices.map(([key, name]) =>
    `<option value="${esc(key)}"${key === f.value ? " selected" : ""}>${esc(name)}</option>`).join("")}</select>`
    : f.kind === "textarea" ? `<textarea rows="6" class="textarea" name="${id}" id="${id}">${value}</textarea>`
      : `<input class="input-text" name="${id}" id="${id}" type="${f.kind ?? "text"}" value="${value}"${f.kind === "number" ? ' step="any"' : ""}${f.readOnly ? " readonly" : ""}>`;
  return `<tr><td class="label"><label for="${id}">${esc(f.label)}</label></td><td class="value">${control}</td></tr>`;
}

export function fieldsCard(name: string, fields: SettingsField[]) {
  return `<div class="entry-edit"><div class="entry-edit-head"><h4 class="icon-head">${esc(name)}</h4></div>
    <fieldset><table class="form-list"><tbody>${fields.map(fieldInput).join("")}</tbody></table></fieldset></div>`;
}

const storeNames: Record<string,string> = {
  default: "SG", singapore: "SG", sg: "SG", malaysia: "MY", my: "MY", ghana: "GH", gh: "GH",
  nigeria: "NG", ng: "NG", bhutan: "BT", bt: "BT", india: "IN", in: "IN",
};
export async function scopeFor(params: Query) {
  const stores = (await q<{ id: number; website: number; code: string; label: string }>(`SELECT store_id id, website_id website, code, name label
      FROM core_store WHERE store_id>0 AND is_active=1 ORDER BY store_id`)).map((s) => ({ ...s, country: storeNames[s.code.toLowerCase()] ?? "" }));
  const countryStores = stores.filter((s) => s.country);
  const id = params.store === "0" ? 0 : positiveId(params.store) || STORE_ID;
  const selected = countryStores.find((s) => s.id === id) ?? (id ? countryStores.find((s) => s.id === STORE_ID) : undefined);
  return { selected, id: selected?.id ?? 0, stores: countryStores };
}
export function storeBar(path: string, params: Query, scope: Awaited<ReturnType<typeof scopeFor>>, all = true) {
  const stores = all ? [{ id: 0, country: "All", label: "All Stores" }, ...scope.stores] : scope.stores;
  return `<div class="dcf-store-switcher" aria-label="Store View"><span>Store View</span>${stores.map((s) =>
    `<a class="dcf-store-tab${s.id === scope.id ? " active" : ""}" href="${esc(url(path, { ...params, store: s.id, page: 1 }))}"${s.id === scope.id ? ' aria-current="page"' : ""}>
      <span class="dcf-store-tab-flag">${esc(s.country)}</span> ${esc(s.label.replace(/ Store View$/, ""))}</a>`).join("")}</div>`;
}

