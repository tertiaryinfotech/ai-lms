// System → Manage Stores and System → Order Statuses (read only). Reads Magento's own core_store / core_store_group /
// core_website and sales_order_status / sales_order_status_state tables, the same joins the PHP grids use. Nothing here
// creates, edits or deletes a store or status. The admin store (store_id 0) is left out, as the PHP grid leaves it out.

import { q } from "./db.js";
import { phpUnserialize } from "./phpSerialize.js";

export type StoreRow = {
  storeId: number; website: string; group: string; store: string; code: string; active: boolean;
};
export type OrderStatusRow = {
  status: string; label: string; state: string; isDefault: boolean;
};

export async function listStores(): Promise<StoreRow[]> {
  const rows = await q<{ store_id: number; website: string; grp: string; store: string; code: string; is_active: number }>(
    `SELECT s.store_id, w.name AS website, g.name AS grp, s.name AS store, s.code, s.is_active
       FROM core_store s
       JOIN core_store_group g ON g.group_id = s.group_id
       JOIN core_website w ON w.website_id = s.website_id
      WHERE s.store_id <> 0
      ORDER BY w.sort_order, w.name, g.name, s.sort_order, s.name`);
  return rows.map((r) => ({
    storeId: Number(r.store_id), website: r.website, group: r.grp, store: r.store, code: r.code, active: Number(r.is_active) === 1,
  }));
}

// Same as the PHP grid: every status, with each state it is assigned to (a status can sit in more than one state).
export async function listOrderStatuses(): Promise<OrderStatusRow[]> {
  const rows = await q<{ status: string; label: string; state: string | null; is_default: number | null }>(
    `SELECT s.status, s.label, st.state, st.is_default
       FROM sales_order_status s
       LEFT JOIN sales_order_status_state st ON st.status = s.status
      ORDER BY st.state DESC, s.status`);
  return rows.map((r) => ({
    status: r.status, label: r.label, state: r.state ?? "", isDefault: Number(r.is_default ?? 0) === 1,
  }));
}

// System → Email Templates (read only). Magento's template_type: 1 = plain text, 2 = HTML (migration 166 uses 2 for HTML).
export const EMAIL_PAGE_SIZE = 50;
export type EmailTemplateRow = {
  id: number; name: string; subject: string; type: string; addedAt: string; updatedAt: string;
};
export type EmailTemplateList = { page: number; pages: number; total: number; rows: EmailTemplateRow[] };

export async function listEmailTemplates(opts: { q?: string; page?: number }): Promise<EmailTemplateList> {
  const term = (opts.q ?? "").trim();
  const where = term ? "WHERE (template_code LIKE ? OR template_subject LIKE ?)" : "";
  const like = `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const params: string[] = term ? [like, like] : [];
  const [count] = await q<{ n: number }>(`SELECT COUNT(*) AS n FROM core_email_template ${where}`, params);
  const total = Number(count?.n ?? 0);
  const pages = total > 0 ? Math.ceil(total / EMAIL_PAGE_SIZE) : 1;
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1) || 1), pages);
  const rows = await q<{ template_id: number; template_code: string; template_subject: string | null; template_type: number;
    added_at: string; modified_at: string }>(
    `SELECT template_id, template_code, template_subject, template_type,
            DATE_FORMAT(added_at, '%Y-%m-%d %H:%i') AS added_at, DATE_FORMAT(modified_at, '%Y-%m-%d %H:%i') AS modified_at
       FROM core_email_template ${where}
      ORDER BY template_id DESC LIMIT ? OFFSET ?`, [...params, EMAIL_PAGE_SIZE, (page - 1) * EMAIL_PAGE_SIZE]);
  return {
    page, pages, total,
    rows: rows.map((r) => ({
      id: Number(r.template_id), name: r.template_code, subject: r.template_subject ?? "",
      type: Number(r.template_type) === 2 ? "HTML" : "Text", addedAt: r.added_at, updatedAt: r.modified_at,
    })),
  };
}

// System → Manage Currency → Rates (read only): the base currency, the allowed currencies and the stored rate matrix.
export type CurrencyRates = {
  base: string; allowed: string[]; rates: { from: string; to: string; rate: number }[];
};

export async function currencyRates(): Promise<CurrencyRates> {
  const cfg = await q<{ path: string; value: string | null }>(
    "SELECT path, value FROM core_config_data WHERE scope = 'default' AND scope_id = 0 AND path IN ('currency/options/base', 'currency/options/allow')");
  const get = (p: string) => cfg.find((c) => c.path === p)?.value ?? "";
  const allowed = get("currency/options/allow").split(",").map((s) => s.trim()).filter(Boolean);
  const rates = await q<{ currency_from: string; currency_to: string; rate: string }>(
    "SELECT currency_from, currency_to, rate FROM directory_currency_rate ORDER BY currency_from, currency_to");
  return {
    base: get("currency/options/base"),
    allowed,
    rates: rates.map((r) => ({ from: r.currency_from, to: r.currency_to, rate: Number(r.rate) })),
  };
}

// System → Index Management (read only): the state of each indexer, as the PHP grid shows it. Nothing here starts,
// resets or changes a reindex.
export type IndexerRow = { id: number; code: string; mode: string; status: string; updateRequired: boolean; endedAt: string };

const INDEX_MODES: Record<string, string> = { real_time: "Update on Save", manual: "Manual Update", schedule: "Update by Schedule" };
const INDEX_STATUSES: Record<string, string> = { pending: "Ready", working: "Processing", require_reindex: "Reindex Required" };

export async function listIndexers(): Promise<IndexerRow[]> {
  const rows = await q<{ process_id: number; indexer_code: string; mode: string; status: string; ended_at: string | null }>(
    `SELECT process_id, indexer_code, mode, status, DATE_FORMAT(ended_at, '%Y-%m-%d %H:%i') AS ended_at
       FROM index_process ORDER BY process_id`);
  return rows.map((r) => ({
    id: Number(r.process_id), code: r.indexer_code, mode: INDEX_MODES[r.mode] ?? r.mode,
    status: INDEX_STATUSES[r.status] ?? r.status, updateRequired: r.status === "require_reindex", endedAt: r.ended_at ?? "",
  }));
}

// System → Manage Currency → Symbols (read only): the custom symbols per currency code, stored as a PHP-serialized array
// at currency/options/customsymbol (default scope, as CurrencySymbol reads it for a single store).
export type CurrencySymbolRow = { code: string; symbol: string };

export async function currencySymbols(): Promise<CurrencySymbolRow[]> {
  const [row] = await q<{ value: string | null }>(
    "SELECT value FROM core_config_data WHERE scope = 'default' AND scope_id = 0 AND path = 'currency/options/customsymbol'");
  const parsed = row?.value ? phpUnserialize(row.value) : null;
  if (!parsed || typeof parsed !== "object") return [];
  const entries = Array.isArray(parsed) ? parsed.map((v, i) => [String(i), v] as const) : Object.entries(parsed as Record<string, unknown>);
  return entries.map(([code, symbol]) => ({ code, symbol: String(symbol) })).sort((a, b) => a.code.localeCompare(b.code));
}
