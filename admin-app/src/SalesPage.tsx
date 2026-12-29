// Sales → Invoices and Sales → Transactions (read only). Payments are not taken or refunded from here.
import { useEffect, useState } from "react";
import { salesApi } from "./api";
import type { InvoiceRowDto, SalesPage, TransactionRowDto } from "./api";
import { Pager } from "./Pager";

export function SalesListPage({ mode }: { mode: "invoices" | "transactions" }) {
  const [term, setTerm] = useState("");
  const [applied, setApplied] = useState("");
  const [page, setPage] = useState(1);
  const [invoices, setInvoices] = useState<SalesPage<InvoiceRowDto> | null>(null);
  const [transactions, setTransactions] = useState<SalesPage<TransactionRowDto> | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setError("");
    const load = mode === "invoices"
      ? salesApi.invoices(applied, page).then(setInvoices)
      : salesApi.transactions(applied, page).then(setTransactions);
    load.catch((err) => setError(err instanceof Error ? err.message : "The list could not be loaded."));
  }, [mode, applied, page]);

  const search = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setApplied(term);
  };

  const data = mode === "invoices" ? invoices : transactions;
  const title = mode === "invoices" ? "Invoices" : "Transactions";

  return (
    <section aria-label={title}>
      <div className="row-end" style={{ gap: 8 }}>
        <h2 className="card-title">{title}</h2>
        <form className="row-end" style={{ gap: 8 }} onSubmit={search}>
          <input className="input" aria-label={`Search ${title.toLowerCase()}`}
            placeholder={mode === "invoices" ? "Invoice, order or name" : "Order or transaction ID"}
            value={term} onChange={(e) => setTerm(e.target.value)} />
          <button type="submit" className="btn btn-primary">Search</button>
        </form>
      </div>
      <p className="muted small">Read only. Payments, refunds and invoices are not changed from this page.</p>
      {error && <p className="error">{error}</p>}

      <div className="table-wrap">
        {mode === "invoices" ? (
          <table className="data-table">
            <thead><tr><th>Invoice</th><th>Order</th><th>Billing name</th><th>Total</th><th>State</th><th>Created</th></tr></thead>
            <tbody>
              {invoices?.rows.map((r) => (
                <tr key={r.id}>
                  <td>{r.invoiceNumber}</td><td>{r.orderNumber}</td><td>{r.billingName}</td>
                  <td>{r.currency} {r.grandTotal.toFixed(2)}</td><td>{r.state}</td><td>{r.createdAt}</td>
                </tr>
              ))}
              {invoices && invoices.rows.length === 0 && <tr><td colSpan={6} className="table-empty">No invoices found.</td></tr>}
            </tbody>
          </table>
        ) : (
          <table className="data-table">
            <thead><tr><th>Order</th><th>Transaction ID</th><th>Parent transaction</th><th>Type</th><th>Closed</th><th>Created</th></tr></thead>
            <tbody>
              {transactions?.rows.map((r) => (
                <tr key={r.id}>
                  <td>{r.orderNumber}</td><td>{r.transactionId}</td><td>{r.parentTransactionId || "—"}</td>
                  <td>{r.type}</td><td>{r.isClosed ? "Yes" : "No"}</td><td>{r.createdAt}</td>
                </tr>
              ))}
              {transactions && transactions.rows.length === 0 && <tr><td colSpan={6} className="table-empty">No transactions found.</td></tr>}
            </tbody>
          </table>
        )}
      </div>
      {data && <Pager page={data.page} pages={data.pages} total={data.total} nouns={[mode === "invoices" ? "invoice" : "transaction", mode === "invoices" ? "invoices" : "transactions"]} onPage={setPage} />}
    </section>
  );
}
