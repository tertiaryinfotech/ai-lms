// Marketing → Course Reviews → Form Builder (read only). Templates are not created, edited or activated from this page yet.
import { useEffect, useState } from "react";
import { formTemplatesApi } from "./api";
import type { FormTemplateRowDto } from "./api";

export function FormTemplatesPage() {
  const [rows, setRows] = useState<FormTemplateRowDto[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    formTemplatesApi.list().then((r) => setRows(r.rows))
      .catch((err) => setError(err instanceof Error ? err.message : "The list could not be loaded."));
  }, []);

  return (
    <section aria-label="Form Builder">
      <h2 className="card-title">Form Builder</h2>
      <p className="muted small">Read only. Templates are not created or changed from this page yet.</p>
      {error && <p className="error">{error}</p>}

      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>ID</th><th>Title</th><th>Status</th><th>Sections</th><th>Questions</th><th>Last updated</th></tr></thead>
          <tbody>
            {rows?.map((r) => (
              <tr key={r.id}>
                <td>{r.id}</td><td>{r.title}</td><td>{r.active ? "Active" : "Inactive"}</td>
                <td>{r.sections}</td><td>{r.questions}</td><td>{r.updatedAt || "—"}</td>
              </tr>
            ))}
            {rows && rows.length === 0 && <tr><td colSpan={6} className="table-empty">No form templates yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
