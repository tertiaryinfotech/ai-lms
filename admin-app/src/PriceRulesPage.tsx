// Marketing → Promotions → Catalog and Shopping Cart Price Rules (read only). Rules are not created, switched off or applied
// from this page.
import { useEffect, useState } from "react";
import { promotionsApi } from "./api";
import type { CartRuleRowDto, CatalogRuleRowDto } from "./api";

export function PriceRulesPage({ kind }: { kind: "catalog" | "cart" }) {
  const [catalog, setCatalog] = useState<CatalogRuleRowDto[] | null>(null);
  const [cart, setCart] = useState<CartRuleRowDto[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setError("");
    const load = kind === "catalog"
      ? promotionsApi.catalog().then((r) => setCatalog(r.rows))
      : promotionsApi.cart().then((r) => setCart(r.rows));
    load.catch((err) => setError(err instanceof Error ? err.message : "The list could not be loaded."));
  }, [kind]);

  const title = kind === "catalog" ? "Catalog Price Rules" : "Shopping Cart Price Rules";

  return (
    <section aria-label={title}>
      <h2 className="card-title">{title}</h2>
      <p className="muted small">Read only. Rules are not created, switched off or applied from this page.</p>
      {error && <p className="error">{error}</p>}

      <div className="table-wrap">
        {kind === "catalog" ? (
          <table className="data-table">
            <thead><tr><th>ID</th><th>Rule name</th><th>Date start</th><th>Date expire</th><th>Status</th><th>Priority</th><th>Action</th><th>Discount</th></tr></thead>
            <tbody>
              {catalog?.map((r) => (
                <tr key={r.id}>
                  <td>{r.id}</td><td>{r.name}</td><td>{r.from || "—"}</td><td>{r.to || "—"}</td>
                  <td>{r.active ? "Active" : "Inactive"}</td><td>{r.priority}</td><td>{r.action}</td><td>{r.discount}</td>
                </tr>
              ))}
              {catalog && catalog.length === 0 && <tr><td colSpan={8} className="table-empty">No catalogue price rules.</td></tr>}
            </tbody>
          </table>
        ) : (
          <table className="data-table">
            <thead><tr><th>ID</th><th>Rule name</th><th>Date start</th><th>Date expire</th><th>Status</th><th>Priority</th><th>Times used</th></tr></thead>
            <tbody>
              {cart?.map((r) => (
                <tr key={r.id}>
                  <td>{r.id}</td><td>{r.name}</td><td>{r.from || "—"}</td><td>{r.to || "—"}</td>
                  <td>{r.active ? "Active" : "Inactive"}</td><td>{r.priority}</td><td>{r.timesUsed}</td>
                </tr>
              ))}
              {cart && cart.length === 0 && <tr><td colSpan={7} className="table-empty">No shopping cart price rules.</td></tr>}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
