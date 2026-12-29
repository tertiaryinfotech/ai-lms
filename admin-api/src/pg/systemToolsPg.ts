// PostgreSQL port of the read-only System pages (src/systemTools.ts): Manage Stores, Order Statuses, Email Templates,
// Currency Rates and Symbols, Index Management. The row shapes and the paging are the MySQL module's; only the SQL
// differs (DATE_FORMAT -> to_char, LIKE -> ILIKE, NULLs sort last on DESC as in MySQL). Nothing here changes a store,
// a status, a template, a rate or an index.

import { pq } from "../pgdb.js";
import { phpUnserialize } from "../phpSerialize.js";
import {
  EMAIL_PAGE_SIZE, type CurrencyRates, type CurrencySymbolRow, type EmailTemplateList, type IndexerRow, type OrderStatusRow, type StoreRow,
} from "../systemTools.js";

const INDEX_MODES: Record<string, string> = { real_time: "Update on Save", manual: "Manual Update", schedule: "Update by Schedule" };
const INDEX_STATUSES: Record<string, string> = { pending: "Ready", working: "Processing", require_reindex: "Reindex Required" };

export async function listStoresPg(): Promise<StoreRow[]> {
  const rows = await pq<{ store_id: number; website: string; grp: string; store: string; code: string; is_active: number }>(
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

export async function listOrderStatusesPg(): Promise<OrderStatusRow[]> {
  const rows = await pq<{ status: string; label: string; state: string | null; is_default: number | null }>(
    `SELECT s.status, s.label, st.state, st.is_default
       FROM sales_order_status s
       LEFT JOIN sales_order_status_state st ON st.status = s.status
      ORDER BY st.state DESC NULLS LAST, s.status`);
  return rows.map((r) => ({
    status: r.status, label: r.label, state: r.state ?? "", isDefault: Number(r.is_default ?? 0) === 1,
  }));
}

export async function listEmailTemplatesPg(opts: { q?: string; page?: number }): Promise<EmailTemplateList> {
  const term = (opts.q ?? "").trim();
  const where = term ? "WHERE (template_code ILIKE ? OR template_subject ILIKE ?)" : "";
  const like = `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const params: string[] = term ? [like, like] : [];
  const [count] = await pq<{ n: number }>(`SELECT COUNT(*) AS n FROM core_email_template ${where}`, params);
  const total = Number(count?.n ?? 0);
  const pages = total > 0 ? Math.ceil(total / EMAIL_PAGE_SIZE) : 1;
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1) || 1), pages);
  const rows = await pq<{ template_id: number; template_code: string; template_subject: string | null; template_type: number;
    added_at: string; modified_at: string }>(
    `SELECT template_id, template_code, template_subject, template_type,
            to_char(added_at, 'YYYY-MM-DD HH24:MI') AS added_at, to_char(modified_at, 'YYYY-MM-DD HH24:MI') AS modified_at
       FROM core_email_template ${where}
      ORDER BY template_id DESC LIMIT ? OFFSET ?`, [...params, EMAIL_PAGE_SIZE, (page - 1) * EMAIL_PAGE_SIZE]);
  return {
    page, pages, total,
    rows: rows.map((r) => ({
      id: Number(r.template_id), name: r.template_code, subject: r.template_subject ?? "",
      type: Number(r.template_type) === 2 ? "HTML" : "Text", addedAt: r.added_at ?? "", updatedAt: r.modified_at ?? "",
    })),
  };
}

export async function currencyRatesPg(): Promise<CurrencyRates> {
  const cfg = await pq<{ path: string; value: string | null }>(
    "SELECT path, value FROM core_config_data WHERE scope = 'default' AND scope_id = 0 AND path IN ('currency/options/base', 'currency/options/allow')");
  const get = (p: string) => cfg.find((c) => c.path === p)?.value ?? "";
  const allowed = get("currency/options/allow").split(",").map((s) => s.trim()).filter(Boolean);
  const rates = await pq<{ currency_from: string; currency_to: string; rate: string }>(
    "SELECT currency_from, currency_to, rate FROM directory_currency_rate ORDER BY currency_from, currency_to");
  return {
    base: get("currency/options/base"),
    allowed,
    rates: rates.map((r) => ({ from: r.currency_from, to: r.currency_to, rate: Number(r.rate) })),
  };
}

export async function listIndexersPg(): Promise<IndexerRow[]> {
  const rows = await pq<{ process_id: number; indexer_code: string; mode: string; status: string; ended_at: string | null }>(
    `SELECT process_id, indexer_code, mode, status, to_char(ended_at, 'YYYY-MM-DD HH24:MI') AS ended_at
       FROM index_process ORDER BY process_id`);
  return rows.map((r) => ({
    id: Number(r.process_id), code: r.indexer_code, mode: INDEX_MODES[r.mode] ?? r.mode,
    status: INDEX_STATUSES[r.status] ?? r.status, updateRequired: r.status === "require_reindex", endedAt: r.ended_at ?? "",
  }));
}

export async function currencySymbolsPg(): Promise<CurrencySymbolRow[]> {
  const [row] = await pq<{ value: string | null }>(
    "SELECT value FROM core_config_data WHERE scope = 'default' AND scope_id = 0 AND path = 'currency/options/customsymbol'");
  const parsed = row?.value ? phpUnserialize(row.value) : null;
  if (!parsed || typeof parsed !== "object") return [];
  const entries = Array.isArray(parsed) ? parsed.map((v, i) => [String(i), v] as const) : Object.entries(parsed as Record<string, unknown>);
  return entries.map(([code, symbol]) => ({ code, symbol: String(symbol) })).sort((a, b) => a.code.localeCompare(b.code));
}
