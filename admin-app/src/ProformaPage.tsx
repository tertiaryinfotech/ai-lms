// Sales → Pro Forma Invoice: look up an order by its number, see its summary and download the PDF.
import { useState } from "react";
import type { FormEvent } from "react";
import { proformaApi } from "./api";
import type { ProformaOrderDto } from "./api";

export function ProformaPage() {
  const [orderNo, setOrderNo] = useState("");
  const [searched, setSearched] = useState("");
  const [orders, setOrders] = useState<ProformaOrderDto[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState<number | null>(null);

  async function downloadPdf(o: ProformaOrderDto) {
    setPdfBusy(o.orderId);
    setError("");
    try {
      const res = await fetch(`/api/proforma/${o.orderId}/pdf`, { credentials: "same-origin" });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(json.error ?? "The PDF could not be made.");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ProForma-Invoice-${o.increment}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The PDF could not be made.");
    } finally {
      setPdfBusy(null);
    }
  }

  async function lookup(e: FormEvent) {
    e.preventDefault();
    if (!orderNo.trim()) {
      setError("Enter an order number.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const r = await proformaApi.lookup(orderNo);
      setOrders(r.orders);
      setSearched(orderNo.trim());
    } catch (err) {
      setOrders(null);
      setError(err instanceof Error ? err.message : "The lookup failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Pro forma invoice">
      <h2 className="card-title">Pro forma invoice</h2>
      <form className="row-end" style={{ gap: 8 }} onSubmit={lookup}>
        <input className="input" aria-label="Order number" placeholder="Order number"
          value={orderNo} onChange={(e) => setOrderNo(e.target.value)} />
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Searching…" : "Search"}</button>
      </form>
      {error && <p className="error">{error}</p>}

      {orders && orders.length === 0 && <p className="muted small">No order with the number {searched}.</p>}
      {orders && orders.map((o) => (
        <div key={o.orderId} className="card" style={{ padding: 12, marginTop: 12 }}>
          <div className="row-end" style={{ gap: 8, justifyContent: "space-between" }}>
            <div>
              <div className="strong">Order {o.increment}</div>
              <div className="muted small">{o.customer} · {o.created} · {o.grand}</div>
            </div>
            {o.selfSponsored ? (
              <button type="button" className="btn btn-primary" disabled={pdfBusy === o.orderId}
                onClick={() => downloadPdf(o)}>
                {pdfBusy === o.orderId ? "Making PDF…" : "Download PDF"}
              </button>
            ) : (
              <span className="muted small">No pro forma: not self-sponsored.</span>
            )}
          </div>
          <ul>
            {o.courses.map((c, i) => <li key={i}>{c}</li>)}
          </ul>
        </div>
      ))}
    </section>
  );
}
