// Display currency (Magento currency switcher): the visitor's choice comes in per request (x-currency header
// or ?cur=), prices are converted with directory_currency_rate and formatted like the live store
// ("$750.00", "MYR2,550.00", "₵9,000.00").

import { AsyncLocalStorage } from "node:async_hooks";
import { q } from "./db.js";

const store = new AsyncLocalStorage<{ code: string; rate: number }>();
const SYMBOL: Record<string, string> = { SGD: "$", MYR: "MYR", GHS: "₵", USD: "US$", NGN: "₦" };
let allowed: { list: string[]; base: string; rates: Map<string, number>; at: number } | null = null;

async function config() {
  if (allowed && Date.now() - allowed.at < 60_000) return allowed;
  const rows = await q<any>("SELECT path, value FROM core_config_data WHERE path IN ('currency/options/allow', 'currency/options/base') AND scope_id = 0");
  const base = rows.find((r) => r.path === "currency/options/base")?.value ?? "SGD";
  const list = String(rows.find((r) => r.path === "currency/options/allow")?.value ?? base).split(",").filter(Boolean);
  const rates = new Map<string, number>();
  for (const r of await q<any>("SELECT currency_to, rate FROM directory_currency_rate WHERE currency_from = ?", [base])) rates.set(r.currency_to, Number(r.rate));
  allowed = { list, base, rates, at: Date.now() };
  return allowed;
}

/** Express middleware: run the request with the visitor's currency. */
export async function currencyMiddleware(req: { headers: Record<string, unknown>; query: Record<string, unknown> }, _res: unknown, next: () => void) {
  const c = await config();
  const wanted = String(req.headers["x-currency"] ?? req.query.cur ?? "").toUpperCase();
  const code = c.list.includes(wanted) && c.rates.has(wanted) ? wanted : c.base;
  store.run({ code, rate: code === c.base ? 1 : c.rates.get(code)! }, next);
}

export const currentCurrency = () => store.getStore()?.code ?? "SGD";
const rate = () => store.getStore()?.rate ?? 1;
const symbol = () => SYMBOL[currentCurrency()] ?? currentCurrency();
export const currencySymbol = symbol;

/** Format an amount that is already in the display currency (Mage_Directory_Model_Currency::format). */
export const formatRaw = (n: number) => symbol() + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Format an amount in a given currency, e.g. an order's own currency ("-$70.00", "MYR1,190.00"). */
export const formatCurrency = (code: string, n: number) =>
  (n < 0 ? "-" : "") + (SYMBOL[code] ?? code) + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Convert a base-currency amount and format it (store formatPrice(convertPrice(x))). */
export const formatPrice = (base: number) => formatRaw(base * rate());
/** Convert a base-currency amount (no formatting). */
export const convert = (base: number) => base * rate();
