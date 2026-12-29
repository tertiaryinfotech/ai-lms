// Marketing → Marketing Dashboard (read only): lead and blog figures from this site's own database. The newsletter
// figures (subscribers, campaigns) need the MailerLite / Reach connection and are shown as not connected.
import { useEffect, useState } from "react";
import { marketingDashboardApi, marketingLatestApi, marketingTopApi } from "./api";
import type { LatestSearchDto, LatestSignupDto, MarketingDashboardDto, TopKeyDto, TopListDto } from "./api";

export function MarketingDashboardPage() {
  const [data, setData] = useState<MarketingDashboardDto | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    marketingDashboardApi.get().then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "The dashboard could not be loaded."));
  }, []);

  return (
    <section aria-label="Marketing Dashboard">
      <h2 className="card-title">Marketing Dashboard</h2>
      <p className="muted small">Last 30 days, from this site's own records.</p>
      {error && <p className="error">{error}</p>}

      <div className="row-end" style={{ gap: 14, flexWrap: "wrap", alignItems: "stretch" }}>
        <Tile label="Total leads (30 days)" value={data ? data.leadsLast30d : null} />
        <Tile label="Blogs published (30 days)" value={data ? data.blogsLast30d : null} />
        <Tile label="Newsletter subscribers" value={null} note="Needs the MailerLite / Reach connection (not built)." />
        <Tile label="Campaigns sent (30 days)" value={null} note="Needs the MailerLite / Reach connection (not built)." />
      </div>

      <h3 className="card-title" style={{ marginTop: 18 }}>Leads by source</h3>
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Source</th><th>Leads</th></tr></thead>
          <tbody>
            {data?.leadsBySource.map((s) => (
              <tr key={s.source}><td>{s.source}</td><td>{s.count}</td></tr>
            ))}
            {data && data.leadsBySource.length === 0 && (
              <tr><td colSpan={2} className="table-empty">No leads in the last 30 days.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="row-end" style={{ gap: 14, flexWrap: "wrap", alignItems: "flex-start", marginTop: 18 }}>
        <TopCard keyName="views" title="Most Popular Courses" valueLabel="Views" />
        <TopCard keyName="signups" title="Top Courses by Sign-Ups" valueLabel="Learners" />
        <TopCard keyName="searches" title="Top Search Terms" valueLabel="Searches" />
      </div>

      <div className="row-end" style={{ gap: 14, flexWrap: "wrap", alignItems: "flex-start", marginTop: 14 }}>
        <LatestSignupsCard />
        <LatestSearchesCard />
      </div>
    </section>
  );
}

const SEARCH_FILTERS: { value: string; label: string }[] = [
  { value: "all", label: "All searches" },
  { value: "hit", label: "With results" },
  { value: "zero", label: "No results" },
];

/** Latest Sign-Ups: the newest registrations, by course type. */
function LatestSignupsCard() {
  const [type, setType] = useState("all");
  const [n, setN] = useState(10);
  const [rows, setRows] = useState<LatestSignupDto[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setError("");
    marketingLatestApi.signups(type, n).then((r) => setRows(r.rows))
      .catch((err) => setError(err instanceof Error ? err.message : "The sign-ups could not be loaded."));
  }, [type, n]);

  return (
    <div style={{ flex: "1 1 420px", minWidth: 340, border: "1px solid var(--b1, #d3dcee)", borderRadius: 8, padding: "12px 14px" }}>
      <div className="row-end" style={{ gap: 8, justifyContent: "space-between", flexWrap: "wrap" }}>
        <strong>Latest Sign-Ups</strong>
        <span className="row-end" style={{ gap: 6 }}>
          <select className="input" aria-label="Latest sign-ups course type" value={type} onChange={(e) => setType(e.target.value)}>
            {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
          <select className="input" aria-label="Latest sign-ups count" value={n} onChange={(e) => setN(Number(e.target.value))}>
            {TOP_N.map((v) => <option key={v} value={v}>Latest {v}</option>)}
          </select>
        </span>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="table-wrap" style={{ marginTop: 8 }}>
        <table className="data-table">
          <thead><tr><th>Learner</th><th>Course</th><th>Date</th><th>Order</th></tr></thead>
          <tbody>
            {rows?.map((r) => (
              <tr key={r.id}>
                <td title={r.email}>{r.learner || "—"}</td>
                <td title={`${r.courseName} (${r.sku})`}>{r.courseName || "—"}</td>
                <td>{r.createdAt}</td>
                <td>#{r.orderNumber}</td>
              </tr>
            ))}
            {rows && rows.length === 0 && (
              <tr><td colSpan={4} className="table-empty">No sign-ups yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Latest Search Terms: the most recently searched terms, with or without results. */
function LatestSearchesCard() {
  const [filter, setFilter] = useState("all");
  const [n, setN] = useState(10);
  const [rows, setRows] = useState<LatestSearchDto[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setError("");
    marketingLatestApi.searches(filter, n).then((r) => setRows(r.rows))
      .catch((err) => setError(err instanceof Error ? err.message : "The search terms could not be loaded."));
  }, [filter, n]);

  return (
    <div style={{ flex: "1 1 360px", minWidth: 320, border: "1px solid var(--b1, #d3dcee)", borderRadius: 8, padding: "12px 14px" }}>
      <div className="row-end" style={{ gap: 8, justifyContent: "space-between", flexWrap: "wrap" }}>
        <strong>Latest Search Terms</strong>
        <span className="row-end" style={{ gap: 6 }}>
          <select className="input" aria-label="Latest search terms results" value={filter} onChange={(e) => setFilter(e.target.value)}>
            {SEARCH_FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select>
          <select className="input" aria-label="Latest search terms count" value={n} onChange={(e) => setN(Number(e.target.value))}>
            {TOP_N.map((v) => <option key={v} value={v}>Latest {v}</option>)}
          </select>
        </span>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="table-wrap" style={{ marginTop: 8 }}>
        <table className="data-table">
          <thead><tr><th>Term</th><th>Results</th><th>Popularity</th><th>Updated</th></tr></thead>
          <tbody>
            {rows?.map((r) => (
              <tr key={r.id}>
                <td>{r.term || "—"}</td><td>{r.results}</td><td>{r.popularity}</td><td>{r.updatedAt}</td>
              </tr>
            ))}
            {rows && rows.length === 0 && (
              <tr><td colSpan={4} className="table-empty">No search activity.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const PERIODS: { value: string; label: string }[] = [
  { value: "1", label: "Last month" },
  { value: "3", label: "Last 3 months" },
  { value: "6", label: "Last 6 months" },
  { value: "12", label: "Last 12 months" },
  { value: "24", label: "Last 24 months" },
  { value: "all", label: "All time" },
];
const TOP_N = [5, 10, 20];
const TYPES: { value: string; label: string }[] = [
  { value: "all", label: "All courses" },
  { value: "funded", label: "WSQ / IBF / CASL" },
  { value: "nonwsq", label: "Non-WSQ" },
];

/** One ranked card: its period and top N are chosen here, and each change asks the API again. */
function TopCard({ keyName, title, valueLabel }: { keyName: TopKeyDto; title: string; valueLabel: string }) {
  const [period, setPeriod] = useState("12");
  const [n, setN] = useState(10);
  const [type, setType] = useState("all");
  const [data, setData] = useState<TopListDto | null>(null);
  const [error, setError] = useState("");
  const isSearch = keyName === "searches";

  useEffect(() => {
    setError("");
    marketingTopApi.list(keyName, period, n, isSearch ? "all" : type).then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "The list could not be loaded."));
  }, [keyName, period, n, type, isSearch]);

  return (
    <div style={{ flex: "1 1 360px", minWidth: 320, border: "1px solid var(--b1, #d3dcee)", borderRadius: 8, padding: "12px 14px" }}>
      <div className="row-end" style={{ gap: 8, justifyContent: "space-between", flexWrap: "wrap" }}>
        <strong>{title}</strong>
        <span className="row-end" style={{ gap: 6 }}>
          {!isSearch && (
            <select className="input" aria-label={`${title} course type`} value={type} onChange={(e) => setType(e.target.value)}>
              {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          )}
          <select className="input" aria-label={`${title} period`} value={period} onChange={(e) => setPeriod(e.target.value)}>
            {PERIODS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
          <select className="input" aria-label={`${title} top N`} value={n} onChange={(e) => setN(Number(e.target.value))}>
            {TOP_N.map((v) => <option key={v} value={v}>Top {v}</option>)}
          </select>
        </span>
      </div>
      {data?.since && <p className="muted small" style={{ margin: "4px 0 0" }}>Since {data.since}</p>}
      {error && <p className="error">{error}</p>}
      <div className="table-wrap" style={{ marginTop: 8 }}>
        <table className="data-table">
          <thead>
            <tr>
              <th>#</th>
              <th>{isSearch ? "Term" : "Course"}</th>
              {isSearch && <th>Results</th>}
              <th>{valueLabel}</th>
            </tr>
          </thead>
          <tbody>
            {data?.rows.map((r, i) => (
              <tr key={r.id}>
                <td>{i + 1}</td>
                <td>{r.name || "—"}{!isSearch && r.sku && <span className="muted small"> ({r.sku})</span>}</td>
                {isSearch && <td>{r.results ?? "—"}</td>}
                <td>{r.value}</td>
              </tr>
            ))}
            {data && data.rows.length === 0 && (
              <tr><td colSpan={isSearch ? 4 : 3} className="table-empty">Nothing in this period.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Tile({ label, value, note }: { label: string; value: number | null; note?: string }) {
  return (
    <div style={{ minWidth: 200, padding: "12px 14px", border: "1px solid var(--b1, #d3dcee)", borderRadius: 8 }}>
      <div className="muted small">{label}</div>
      <div style={{ fontSize: 26, fontWeight: 700, margin: "4px 0" }}>{value ?? "—"}</div>
      {note && <div className="muted small">{note}</div>}
    </div>
  );
}
