// One read-only list screen for the admin lists (reschedule and refund requests, CMS pages, all
// reviews). Each page passes its title, its loader and its columns. Nothing here changes a row.
import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import type { SalesPage } from "./api";
import { Pager } from "./Pager";

export type Column<T> = { header: string; cell: (row: T) => ReactNode };

export type ListFilter = { label: string; options: { value: string; label: string }[] };

export function AdminListPage<T extends { id: number }>({
  title, note, load, columns, searchPlaceholder, nouns, filter,
}: {
  title: string;
  note: string;
  load: (q: string, page: number, filterValue: string) => Promise<SalesPage<T>>;
  columns: Column<T>[];
  searchPlaceholder?: string;
  nouns: [one: string, many: string];
  filter?: ListFilter;
}) {
  const [term, setTerm] = useState("");
  const [applied, setApplied] = useState("");
  const [filterValue, setFilterValue] = useState(filter?.options[0]?.value ?? "");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<SalesPage<T> | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setError("");
    load(applied, page, filterValue).then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "The list could not be loaded."));
  }, [applied, page, filterValue]); // `load` is a module-level function per page, so the query, filter and page are what change.

  const search = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    setApplied(term);
  };

  const changeFilter = (value: string) => {
    setPage(1);
    setFilterValue(value);
  };

  return (
    <section aria-label={title}>
      <div className="row-end" style={{ gap: 8 }}>
        <h2 className="card-title">{title}</h2>
        {filter && (
          <label className="row-end muted small" style={{ gap: 6 }}>
            {filter.label}
            <select className="input" value={filterValue} onChange={(e) => changeFilter(e.target.value)}>
              {filter.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
        )}
        {searchPlaceholder && (
          <form className="row-end" style={{ gap: 8 }} onSubmit={search}>
            <input className="input" aria-label={`Search ${title.toLowerCase()}`} placeholder={searchPlaceholder}
              value={term} onChange={(e) => setTerm(e.target.value)} />
            <button type="submit" className="btn btn-primary">Search</button>
          </form>
        )}
      </div>
      <p className="muted small">{note}</p>
      {error && <p className="error">{error}</p>}

      <div className="table-wrap">
        <table className="data-table">
          <thead><tr>{columns.map((c) => <th key={c.header}>{c.header}</th>)}</tr></thead>
          <tbody>
            {data?.rows.map((r) => (
              <tr key={r.id}>{columns.map((c) => <td key={c.header}>{c.cell(r)}</td>)}</tr>
            ))}
            {data && data.rows.length === 0 && (
              <tr><td colSpan={columns.length} className="table-empty">No {nouns[1]} found.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {data && <Pager page={data.page} pages={data.pages} total={data.total} nouns={nouns} onPage={setPage} />}
    </section>
  );
}
