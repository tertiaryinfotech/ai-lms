// Trainer → Ed Tools … Virtual Tools (read only). Each group is one sidebar item; each link opens an outside site in a
// new tab. The admin reads no data from these sites.
import { useEffect, useState } from "react";
import { toolsApi } from "./api";
import type { ToolGroupDto } from "./api";

export function ToolsPage({ groupId }: { groupId: string }) {
  const [group, setGroup] = useState<ToolGroupDto | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setGroup(null);
    setError("");
    toolsApi.group(groupId).then(setGroup)
      .catch((err) => setError(err instanceof Error ? err.message : "The tools could not be loaded."));
  }, [groupId]);

  return (
    <section aria-label={group?.label ?? "Tools"}>
      <h2 className="card-title">{group?.label ?? "Tools"}</h2>
      <p className="muted small">Each link opens an outside site in a new tab.</p>
      {error && <p className="error">{error}</p>}
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Tool</th><th>Site</th></tr></thead>
          <tbody>
            {group?.tools.map((t) => (
              <tr key={t.url}>
                <td>{t.label}</td>
                <td><a href={t.url} target="_blank" rel="noopener noreferrer">{new URL(t.url).host}</a></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
