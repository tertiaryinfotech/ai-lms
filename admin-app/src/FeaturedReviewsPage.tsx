// Marketing → Course Reviews → Featured Reviews (read only): the testimonials the storefront shows. Removing a review from
// featured is not available from this page yet.
import { useEffect, useState } from "react";
import { reviewsApi } from "./api";
import type { FeaturedReviewListDto } from "./api";
import { Pager } from "./Pager";

export function FeaturedReviewsPage() {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<FeaturedReviewListDto | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setError("");
    reviewsApi.featured(page).then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "The list could not be loaded."));
  }, [page]);

  return (
    <section aria-label="Featured Reviews">
      <h2 className="card-title">Featured Reviews</h2>
      {data && (
        <p className="muted small">
          {data.total} featured · {data.live} live on the storefront · {data.hidden} featured but not approved (not shown)
        </p>
      )}
      <p className="muted small">Read only. Reviews are featured from All Reviews.</p>
      {error && <p className="error">{error}</p>}

      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Date</th><th>Reviewer</th><th>Course</th><th>Code</th><th>Quote</th><th>Score</th><th>Approved</th></tr></thead>
          <tbody>
            {data?.rows.map((r) => (
              <tr key={r.id}>
                <td>{r.createdAt}</td><td>{r.nickname}</td><td>{r.course}</td><td>{r.sku || "—"}</td>
                <td>{r.quote}</td><td>{r.score.toFixed(1)}</td><td>{r.approved ? "Yes" : "No"}</td>
              </tr>
            ))}
            {data && data.rows.length === 0 && <tr><td colSpan={7} className="table-empty">No featured reviews.</td></tr>}
          </tbody>
        </table>
      </div>
      {data && <Pager page={data.page} pages={data.pages} total={data.total} nouns={["review", "reviews"]} onPage={setPage} />}
    </section>
  );
}
