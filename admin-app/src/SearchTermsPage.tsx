// Marketing → Promotions → Search Terms (read only). Redirects are shown, not edited, from this page.
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { searchTermsApi } from "./api";
import type { SalesPage, SearchTermRowDto } from "./api";
import { Pager } from "./Pager";

export function SearchTermsPage() {
  const [term, setTerm] = useState("");
  const [applied, setApplied] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<SalesPage<SearchTermRowDto> | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setError("");
    searchTermsApi.list(applied, page).then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "The list could not be loaded."));
  }, [applied, page]);

  const search = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    setApplied(term);
  };

  return (
    <section aria-label="Search Terms">
      <div className="row-end" style={{ gap: 8 }}>
        <h2 className="card-title">Search Terms</h2>
        <form className="row-end" style={{ gap: 8 }} onSubmit={search}>
          <input className="input" aria-label="Search search terms" placeholder="Search term"
            value={term} onChange={(e) => setTerm(e.target.value)} />
          <button type="submit" className="btn btn-primary">Search</button>
        </form>
      </div>
      <p className="muted small">Read only. Redirects and synonyms are not changed from this page.</p>
      {error && <p className="error">{error}</p>}

      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>ID</th><th>Search query</th><th>Results</th><th>Uses</th><th>Synonym for</th><th>Redirect</th><th>In suggested terms</th></tr></thead>
          <tbody>
            {data?.rows.map((r) => (
              <tr key={r.id}>
                <td>{r.id}</td><td>{r.term}</td><td>{r.results}</td><td>{r.uses}</td><td>{r.synonymFor || "—"}</td>
                <td>{r.redirect || "—"}</td><td>{r.displayInTerms ? "Yes" : "No"}</td>
              </tr>
            ))}
            {data && data.rows.length === 0 && <tr><td colSpan={7} className="table-empty">No search terms found.</td></tr>}
          </tbody>
        </table>
      </div>
      {data && <Pager page={data.page} pages={data.pages} total={data.total} nouns={["term", "terms"]} onPage={setPage} />}
    </section>
  );
}
