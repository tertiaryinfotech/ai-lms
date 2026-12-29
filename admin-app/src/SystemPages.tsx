// System → Manage Stores, Order Statuses, Currency Rates and Email Templates (read only). Nothing here creates, edits or
// deletes a store, status, rate or template.
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { systemApi } from "./api";
import type { CurrencyRatesDto, CurrencySymbolRowDto, EmailTemplateRowDto, IndexerRowDto, OrderStatusRowDto, SalesPage, StoreRowDto } from "./api";
import { Pager } from "./Pager";

export type SystemMode = "stores" | "order-statuses" | "currency-rates" | "email-templates" | "index" | "currency-symbols";

const TITLES: Record<SystemMode, string> = {
  stores: "Manage Stores",
  "order-statuses": "Order Statuses",
  "currency-rates": "Currency Rates",
  "email-templates": "Email Templates",
  index: "Index Management",
  "currency-symbols": "Currency Symbols",
};

export function SystemListPage({ mode }: { mode: SystemMode }) {
  const [stores, setStores] = useState<StoreRowDto[] | null>(null);
  const [statuses, setStatuses] = useState<OrderStatusRowDto[] | null>(null);
  const [rates, setRates] = useState<CurrencyRatesDto | null>(null);
  const [templates, setTemplates] = useState<SalesPage<EmailTemplateRowDto> | null>(null);
  const [term, setTerm] = useState("");
  const [applied, setApplied] = useState("");
  const [page, setPage] = useState(1);
  const [indexers, setIndexers] = useState<IndexerRowDto[] | null>(null);
  const [symbols, setSymbols] = useState<CurrencySymbolRowDto[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setError("");
    let load: Promise<unknown>;
    if (mode === "stores") load = systemApi.stores().then((r) => setStores(r.rows));
    else if (mode === "order-statuses") load = systemApi.orderStatuses().then((r) => setStatuses(r.rows));
    else if (mode === "currency-rates") load = systemApi.currencyRates().then(setRates);
    else if (mode === "index") load = systemApi.indexers().then((r) => setIndexers(r.rows));
    else if (mode === "currency-symbols") load = systemApi.currencySymbols().then((r) => setSymbols(r.rows));
    else if (mode === "email-templates") load = systemApi.emailTemplates(applied, page).then(setTemplates);
    else load = Promise.resolve();
    load.catch((err) => setError(err instanceof Error ? err.message : "The list could not be loaded."));
  }, [mode, applied, page]);

  const search = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    setApplied(term);
  };

  const title = TITLES[mode];

  return (
    <section aria-label={title}>
      <div className="row-end" style={{ gap: 8 }}>
        <h2 className="card-title">{title}</h2>
        {mode === "email-templates" && (
          <form className="row-end" style={{ gap: 8 }} onSubmit={search}>
            <input className="input" aria-label="Search email templates" placeholder="Template name or subject"
              value={term} onChange={(e) => setTerm(e.target.value)} />
            <button type="submit" className="btn btn-primary">Search</button>
          </form>
        )}
      </div>
      <p className="muted small">Read only. Nothing is changed from this page.</p>
      {error && <p className="error">{error}</p>}

      <div className="table-wrap">
        {mode === "stores" && (
          <table className="data-table">
            <thead><tr><th>Website</th><th>Store</th><th>Store view</th><th>Code</th><th>Status</th></tr></thead>
            <tbody>
              {stores?.map((r) => (
                <tr key={r.storeId}>
                  <td>{r.website}</td><td>{r.group}</td><td>{r.store}</td><td>{r.code}</td>
                  <td>{r.active ? "Enabled" : "Disabled"}</td>
                </tr>
              ))}
              {stores && stores.length === 0 && <tr><td colSpan={5} className="table-empty">No stores found.</td></tr>}
            </tbody>
          </table>
        )}

        {mode === "order-statuses" && (
          <table className="data-table">
            <thead><tr><th>Status</th><th>Status code</th><th>State</th><th>Default</th></tr></thead>
            <tbody>
              {statuses?.map((r, i) => (
                <tr key={`${r.status}-${r.state}-${i}`}>
                  <td>{r.label}</td><td>{r.status}</td><td>{r.state || "—"}</td><td>{r.isDefault ? "Yes" : "No"}</td>
                </tr>
              ))}
              {statuses && statuses.length === 0 && <tr><td colSpan={4} className="table-empty">No order statuses found.</td></tr>}
            </tbody>
          </table>
        )}

        {mode === "currency-rates" && rates && (
          <>
            <p className="small">Base currency: <strong>{rates.base || "not set"}</strong> · Allowed: {rates.allowed.join(", ") || "none"}</p>
            <table className="data-table">
              <thead><tr><th>From</th><th>To</th><th>Rate</th></tr></thead>
              <tbody>
                {rates.rates.map((r) => (
                  <tr key={`${r.from}-${r.to}`}><td>{r.from}</td><td>{r.to}</td><td>{r.rate}</td></tr>
                ))}
                {rates.rates.length === 0 && <tr><td colSpan={3} className="table-empty">No rates stored.</td></tr>}
              </tbody>
            </table>
          </>
        )}

        {mode === "currency-symbols" && (
          <table className="data-table">
            <thead><tr><th>Currency code</th><th>Custom symbol</th></tr></thead>
            <tbody>
              {symbols?.map((r) => (
                <tr key={r.code}><td>{r.code}</td><td>{r.symbol}</td></tr>
              ))}
              {symbols && symbols.length === 0 && <tr><td colSpan={2} className="table-empty">No custom symbols set.</td></tr>}
            </tbody>
          </table>
        )}

        {mode === "index" && (
          <table className="data-table">
            <thead><tr><th>Index</th><th>Mode</th><th>Status</th><th>Update required</th><th>Updated at</th></tr></thead>
            <tbody>
              {indexers?.map((r) => (
                <tr key={r.id}>
                  <td>{r.code}</td><td>{r.mode}</td><td>{r.status}</td><td>{r.updateRequired ? "Yes" : "No"}</td><td>{r.endedAt || "—"}</td>
                </tr>
              ))}
              {indexers && indexers.length === 0 && <tr><td colSpan={5} className="table-empty">No indexers found.</td></tr>}
            </tbody>
          </table>
        )}

        {mode === "email-templates" && (
          <table className="data-table">
            <thead><tr><th>Template name</th><th>Subject</th><th>Type</th><th>Added</th><th>Updated</th></tr></thead>
            <tbody>
              {templates?.rows.map((r) => (
                <tr key={r.id}>
                  <td>{r.name}</td><td>{r.subject}</td><td>{r.type}</td><td>{r.addedAt}</td><td>{r.updatedAt}</td>
                </tr>
              ))}
              {templates && templates.rows.length === 0 && <tr><td colSpan={5} className="table-empty">No templates found.</td></tr>}
            </tbody>
          </table>
        )}
      </div>
      {mode === "email-templates" && templates && (
        <Pager page={templates.page} pages={templates.pages} total={templates.total} nouns={["template", "templates"]} onPage={setPage} />
      )}
    </section>
  );
}
