// Learner → Browse Courses: every enabled course, with keyword search. Read only (the PHP page's favourites and
// upcoming-date extras are not built yet). Data: admin-api /api/browse-courses (enabled courses from listCourses).
import { useEffect, useState } from "react";
import { ApiError, browseApi } from "./api";
import type { CourseListDto } from "./api";
import { Pager } from "./Pager";
import { Spinner } from "./Spinner";

export function BrowseCoursesPage() {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<CourseListDto | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    setError("");
    browseApi.list(query, page)
      .then((res) => { if (live) setData(res); })
      .catch((err) => { if (live) setError(err instanceof ApiError ? err.message : "Could not load courses."); });
    return () => { live = false; };
  }, [query, page]);

  return (
    <section>
      <div className="page-head">
        <h1 className="page-title">Browse Courses</h1>
      </div>

      <div className="toolbar">
        <input
          className="input search"
          type="search"
          placeholder="Search by course code or title"
          aria-label="Search courses"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setPage(1); }}
        />
      </div>

      {error && <p className="msg-error" role="alert">{error}</p>}
      {!data && !error && <Spinner />}

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Course</th>
              <th>Duration</th>
              <th>Level</th>
            </tr>
          </thead>
          <tbody>
            {data && data.rows.length === 0 && (
              <tr><td colSpan={4} className="table-empty">No courses found.</td></tr>
            )}
            {data?.rows.map((r) => (
              <tr key={r.id}>
                <td className="muted">{r.sku}</td>
                <td>{r.name}</td>
                <td className="tabular">{r.duration ? `${r.duration} Hours` : <span className="muted">—</span>}</td>
                <td>{r.level || <span className="muted">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {data && <Pager page={data.page} pages={data.pages} total={data.total} nouns={["course", "courses"]} onPage={setPage} />}
    </section>
  );
}
