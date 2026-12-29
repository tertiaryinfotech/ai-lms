// Marketing → Hiring (read only): Full Time Trainers, Associate Trainers and Interns. Applicants are not replied to or
// changed from this page.
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { hiringApi } from "./api";
import type { HiringRowDto, HiringTypeDto, SalesPage } from "./api";
import { Pager } from "./Pager";

const TITLES: Record<HiringTypeDto, string> = {
  hiring: "Full Time Trainers",
  associate: "Associate Trainers",
  interns: "Interns",
};

export function HiringPage({ type }: { type: HiringTypeDto }) {
  const [term, setTerm] = useState("");
  const [applied, setApplied] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<SalesPage<HiringRowDto> | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setError("");
    hiringApi.list(type, applied, page).then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "The list could not be loaded."));
  }, [type, applied, page]);

  const search = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    setApplied(term);
  };

  const title = TITLES[type];

  return (
    <section aria-label={title}>
      <div className="row-end" style={{ gap: 8 }}>
        <h2 className="card-title">{title}</h2>
        <form className="row-end" style={{ gap: 8 }} onSubmit={search}>
          <input className="input" aria-label={`Search ${title.toLowerCase()}`} placeholder="Name or email"
            value={term} onChange={(e) => setTerm(e.target.value)} />
          <button type="submit" className="btn btn-primary">Search</button>
        </form>
      </div>
      <p className="muted small">Read only. Applicants are not replied to or changed from this page.</p>
      {error && <p className="error">{error}</p>}

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Date</th><th>Name</th><th>Email</th><th>Phone</th><th>Role</th><th>Nationality</th><th>Institution</th>
              <th>Race</th><th>Gender</th><th>Qualification</th><th>Marital</th><th>Age</th><th>Years exp.</th>
              <th>Expertise</th><th>LinkedIn / resume</th><th>Cover note</th><th>Status</th>
            </tr>
          </thead>
          <tbody>
            {data?.rows.map((r) => (
              <tr key={r.id}>
                <td>{r.createdAt}</td><td>{r.name}</td><td>{r.email}</td><td>{r.telephone}</td><td>{r.roles}</td>
                <td>{r.nationality}</td><td>{r.institution}</td><td>{r.race}</td><td>{r.gender}</td><td>{r.qualification}</td>
                <td>{r.maritalStatus}</td><td>{r.ageRange}</td><td>{r.yearsExperience}</td><td>{r.expertise}</td>
                <td>{r.linkedin}</td><td>{r.message}</td><td>{r.status}</td>
              </tr>
            ))}
            {data && data.rows.length === 0 && <tr><td colSpan={17} className="table-empty">No applicants found.</td></tr>}
          </tbody>
        </table>
      </div>
      {data && <Pager page={data.page} pages={data.pages} total={data.total} nouns={["applicant", "applicants"]} onPage={setPage} />}
    </section>
  );
}
