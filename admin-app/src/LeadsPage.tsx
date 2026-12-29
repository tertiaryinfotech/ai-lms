// Marketing → Lead Generation (read only): General Enquiry, Corporate Training and Customized Training. Nothing is
// replied to or changed from this page.
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { leadsApi } from "./api";
import type { LeadKindDto, LeadRowDto, SalesPage } from "./api";
import { Pager } from "./Pager";

const TITLES: Record<LeadKindDto, string> = {
  general: "General Enquiry",
  corporate: "Corporate Training",
  customised: "Customized Training",
};

export function LeadsPage({ kind }: { kind: LeadKindDto }) {
  const [term, setTerm] = useState("");
  const [applied, setApplied] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<SalesPage<LeadRowDto> | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setError("");
    leadsApi.list(kind, applied, page).then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "The list could not be loaded."));
  }, [kind, applied, page]);

  const search = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    setApplied(term);
  };

  const title = TITLES[kind];
  const isGeneral = kind === "general";

  return (
    <section aria-label={title}>
      <div className="row-end" style={{ gap: 8 }}>
        <h2 className="card-title">{title}</h2>
        <form className="row-end" style={{ gap: 8 }} onSubmit={search}>
          <input className="input" aria-label={`Search ${title.toLowerCase()}`} placeholder="Name, email or company"
            value={term} onChange={(e) => setTerm(e.target.value)} />
          <button type="submit" className="btn btn-primary">Search</button>
        </form>
      </div>
      <p className="muted small">Read only. Replies and status changes are not made from this page.</p>
      {error && <p className="error">{error}</p>}

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Date</th><th>Name</th><th>Email</th><th>Phone</th><th>Company</th>
              <th>{isGeneral ? "Course interested" : "Topic"}</th>
              {!isGeneral && <th>Pax</th>}
              {!isGeneral && <th>Preferred dates</th>}
              <th>Message</th><th>Status</th>
            </tr>
          </thead>
          <tbody>
            {data?.rows.map((r) => (
              <tr key={r.id}>
                <td>{r.createdAt}</td><td>{r.name}</td><td>{r.email}</td><td>{r.telephone}</td><td>{r.company}</td>
                <td>{r.topic}</td>
                {!isGeneral && <td>{r.pax}</td>}
                {!isGeneral && <td>{r.dates}</td>}
                <td>{r.message}</td><td>{r.status}</td>
              </tr>
            ))}
            {data && data.rows.length === 0 && (
              <tr><td colSpan={isGeneral ? 8 : 10} className="table-empty">No leads found.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {data && <Pager page={data.page} pages={data.pages} total={data.total} nouns={["lead", "leads"]} onPage={setPage} />}
    </section>
  );
}
