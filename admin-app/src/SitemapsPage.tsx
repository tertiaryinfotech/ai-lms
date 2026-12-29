// Marketing → Promotions → Google Sitemap (read only). Sitemap files are not generated from this page.
import { useEffect, useState } from "react";
import { sitemapsApi } from "./api";
import type { SitemapRowDto } from "./api";

export function SitemapsPage() {
  const [rows, setRows] = useState<SitemapRowDto[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    sitemapsApi.list().then((r) => setRows(r.rows))
      .catch((err) => setError(err instanceof Error ? err.message : "The list could not be loaded."));
  }, []);

  return (
    <section aria-label="Google Sitemap">
      <h2 className="card-title">Google Sitemap</h2>
      <p className="muted small">Read only. Sitemap files are not generated from this page.</p>
      {error && <p className="error">{error}</p>}

      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>ID</th><th>Filename</th><th>Path</th><th>Link for Google</th><th>Last generated</th></tr></thead>
          <tbody>
            {rows?.map((r) => (
              <tr key={r.id}>
                <td>{r.id}</td><td>{r.filename}</td><td>{r.path}</td><td>{r.link}</td><td>{r.generatedAt || "—"}</td>
              </tr>
            ))}
            {rows && rows.length === 0 && <tr><td colSpan={5} className="table-empty">No sitemap files yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
