import { Spinner } from "./Spinner";
// Configuration → API Summary (read only): the public endpoints, their auth key, and whether each key is set on this
// site. Only "Set" or "Not set" is shown; no part of a key is displayed.
import { useEffect, useState } from "react";
import { apiSummaryApi } from "./api";
import type { ApiSummaryDto } from "./api";

export function ApiSummaryPage() {
  const [data, setData] = useState<ApiSummaryDto | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    apiSummaryApi.get().then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "The API summary could not be loaded."));
  }, []);

  const keyLabel = (id: string | null) => {
    if (!id || !data) return "—";
    const k = data.keys.find((x) => x.id === id);
    return k ? `${k.label}: ${k.set ? "Set" : "Not set"}` : id;
  };

  return (
    <section aria-label="API Summary">
      <h2 className="card-title">API Summary</h2>
      <p className="muted small">
        {data ? `${data.endpointTotal} endpoints across ${data.categories.length} categories.` : <Spinner inline />} Read only; keys are never shown.
      </p>
      {error && <p className="error">{error}</p>}

      {data && (
        <>
          <h3 className="card-title" style={{ marginTop: 14 }}>Auth keys</h3>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Key</th><th>Sent as</th><th>Config path</th><th>Status</th></tr></thead>
              <tbody>
                {data.keys.map((k) => (
                  <tr key={k.id}>
                    <td>{k.label}</td><td>{k.header}</td><td><code>{k.configPath}</code></td>
                    <td>{k.set ? "Set" : "Not set"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.categories.map((cat) => (
            <div key={cat.title} style={{ marginTop: 18 }}>
              <h3 className="card-title">{cat.title}</h3>
              <p className="muted small">{cat.description}</p>
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>Method</th><th>Path</th><th>Endpoint</th><th>Description</th><th>Auth key</th></tr></thead>
                  <tbody>
                    {cat.endpoints.map((e) => (
                      <tr key={`${e.method}-${e.path}-${e.title}`}>
                        <td>{e.method}</td>
                        <td><code>{e.path}</code></td>
                        <td>{e.title}</td>
                        <td className="muted">{e.description}</td>
                        <td>{keyLabel(e.authKey)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
