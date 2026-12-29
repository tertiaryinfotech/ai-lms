// Training Provider → Credentials: whether each key this site needs is set. Values are never shown or sent.
// Data: admin-api /api/credentials.
import { useEffect, useState } from "react";
import { ApiError, credentialsApi } from "./api";
import type { CredentialItemDto } from "./api";
import { Spinner } from "./Spinner";

export function CredentialsPage() {
  const [items, setItems] = useState<CredentialItemDto[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    credentialsApi.list()
      .then((res) => { if (live) setItems(res.items); })
      .catch((err) => { if (live) setError(err instanceof ApiError ? err.message : "Could not load credentials."); });
    return () => { live = false; };
  }, []);

  return (
    <section>
      <div className="page-head">
        <h1 className="page-title">Credentials</h1>
      </div>
      <p className="muted small">Shows only whether each key is set. Keys are changed on the server, never here.</p>

      {error && <p className="msg-error" role="alert">{error}</p>}
      {!items && !error && <Spinner />}

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr><th>Service</th><th>Status</th></tr>
          </thead>
          <tbody>
            {items?.map((r) => (
              <tr key={r.label}>
                <td>{r.label}</td>
                <td><span className={r.configured ? "status status-on" : "status status-off"}>{r.configured ? "Set" : "Not set"}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
