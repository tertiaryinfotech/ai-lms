// Marketing → Promotions → URL Rewrite (read only). Rewrites are not created, edited or deleted from this page.
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { urlRewritesApi } from "./api";
import type { SalesPage, UrlRewriteRowDto } from "./api";
import { Pager } from "./Pager";

export function UrlRewritesPage() {
  const [term, setTerm] = useState("");
  const [applied, setApplied] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<SalesPage<UrlRewriteRowDto> | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setError("");
    urlRewritesApi.list(applied, page).then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "The list could not be loaded."));
  }, [applied, page]);

  const search = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    setApplied(term);
  };

  return (
    <section aria-label="URL Rewrite">
      <div className="row-end" style={{ gap: 8 }}>
        <h2 className="card-title">URL Rewrite</h2>
        <form className="row-end" style={{ gap: 8 }} onSubmit={search}>
          <input className="input" aria-label="Search URL rewrites" placeholder="Request or target path"
            value={term} onChange={(e) => setTerm(e.target.value)} />
          <button type="submit" className="btn btn-primary">Search</button>
        </form>
      </div>
      <p className="muted small">Read only. Rewrites are not created or changed from this page.</p>
      {error && <p className="error">{error}</p>}

      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>ID</th><th>Type</th><th>ID path</th><th>Request path</th><th>Target path</th><th>Options</th></tr></thead>
          <tbody>
            {data?.rows.map((r) => (
              <tr key={r.id}>
                <td>{r.id}</td><td>{r.type}</td><td>{r.idPath || "—"}</td><td>{r.requestPath}</td><td>{r.targetPath}</td><td>{r.options || "—"}</td>
              </tr>
            ))}
            {data && data.rows.length === 0 && <tr><td colSpan={6} className="table-empty">No URL rewrites found.</td></tr>}
          </tbody>
        </table>
      </div>
      {data && <Pager page={data.page} pages={data.pages} total={data.total} nouns={["rewrite", "rewrites"]} onPage={setPage} />}
    </section>
  );
}
