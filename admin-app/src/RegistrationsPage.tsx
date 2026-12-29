// Registrations (orders): the list, one registration, and its Pending / Processing status. Rules in admin-api src/registrations.ts.
import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { ApiError, registrationsApi } from "./api";
import type { RegistrationDetailDto, RegistrationListDto } from "./api";
import { Pager } from "./Pager";

const money = (n: number) => n.toLocaleString("en-SG", { style: "currency", currency: "SGD" });

function statusClass(code: string): string {
  if (code === "pending") return "status status-pending";
  if (code === "processing") return "status status-on";
  return "status";
}

export function RegistrationsPage() {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<RegistrationListDto | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [detail, setDetail] = useState<RegistrationDetailDto | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      setData(await registrationsApi.list(query, status, page));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load registrations.");
    }
  }, [query, status, page]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [query, status]);

  useEffect(() => {
    if (selected === null) { setDetail(null); return; }
    let live = true;
    registrationsApi.detail(selected)
      .then((d) => { if (live) setDetail(d); })
      .catch((err) => { if (live) setError(err instanceof Error ? err.message : "Could not load this registration."); });
    return () => { live = false; };
  }, [selected]);

  async function changeStatus(code: string, label: string) {
    if (!detail) return;
    if (!window.confirm(`Set registration ${detail.regNo} to ${label}?`)) return;
    setError("");
    setNotice("");
    try {
      await registrationsApi.setStatus(detail.id, code);
      setNotice(`Registration ${detail.regNo} is now ${label}.`);
      setDetail(await registrationsApi.detail(detail.id));
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The status could not be changed.");
    }
  }

  return (
    <section>
      <div className="page-head">
        <h1 className="page-title">
          <RegIcon />
          Registrations
        </h1>
      </div>

      <div className="toolbar">
        <input
          className="input search"
          type="search"
          placeholder="Search by Reg #, learner name or email"
          aria-label="Search registrations"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select className="input select-sm" aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All status</option>
          {(data?.statuses ?? []).map((s) => <option key={s.code} value={s.code}>{s.label}</option>)}
        </select>
      </div>

      {notice && <p className="msg-note" role="status">{notice}</p>}
      {error && <p className="msg-error" role="alert">{error}</p>}

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Reg #</th><th>Reg date</th><th>Learner</th><th>Email</th><th>Course</th>
              <th>Course date</th><th>Branch</th><th>Total</th><th>Payment</th><th>Status</th>
            </tr>
          </thead>
          <tbody>
            {data?.rows.map((r) => (
              <tr key={r.id} className={selected === r.id ? "is-selected" : undefined} onClick={() => setSelected(r.id)} style={{ cursor: "pointer" }}>
                <td className="strong">{r.regNo}</td>
                <td className="muted">{r.regDate}</td>
                <td>{r.learner}</td>
                <td className="muted">{r.email}</td>
                <td>{r.course}</td>
                <td>{r.courseDate}{r.courseTime ? ` · ${r.courseTime}` : ""}</td>
                <td>{r.store}</td>
                <td className="num">{money(r.total)}</td>
                <td className="muted">{r.paymentMethod}</td>
                <td><span className={statusClass(r.status)}>{r.statusLabel}</span></td>
              </tr>
            ))}
            {data && data.rows.length === 0 && (
              <tr><td colSpan={10} className="table-empty">No registrations match these filters.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {data && <Pager page={data.page} pages={data.pages} total={data.total} nouns={["registration", "registrations"]} onPage={setPage} />}

      {detail && (
        <div className="card reg-detail" style={{ marginTop: 16 }}>
          <div className="page-actions" style={{ justifyContent: "space-between" }}>
            <h2 className="card-title">Registration {detail.regNo} <span className={statusClass(detail.status)}>{detail.statusLabel}</span></h2>
            <div className="row-end">
              {detail.changeable.filter((s) => s.code !== detail.status).map((s) => (
                <button key={s.code} className="btn" onClick={() => changeStatus(s.code, s.label)}>Set to {s.label}</button>
              ))}
              <button className="btn btn-link" onClick={() => setSelected(null)} aria-label="Close registration">Close</button>
            </div>
          </div>

          <div className="grid-2">
            <Info label="Learner">{detail.billing.name || "—"}</Info>
            <Info label="Email">{detail.email || "—"}</Info>
            <Info label="Phone">{detail.billing.telephone || "—"}</Info>
            <Info label="Company">{detail.billing.company || "—"}</Info>
            <Info label="Course">{detail.course || "—"}</Info>
            <Info label="Course date">{detail.courseDate ? `${detail.courseDate}${detail.courseTime ? ` · ${detail.courseTime}` : ""}` : "—"}</Info>
            <Info label="Branch">{detail.store || "—"}</Info>
            <Info label="Payment">{detail.paymentMethod || "—"}</Info>
          </div>

          <h3 className="section-title">Items</h3>
          <table className="data-table">
            <thead><tr><th>Item</th><th>Code</th><th>Qty</th><th>Price</th><th>Total</th><th>Options</th></tr></thead>
            <tbody>
              {detail.items.map((i) => (
                <tr key={i.id}>
                  <td className="strong">{i.name}</td>
                  <td className="muted">{i.sku}</td>
                  <td className="num">{i.qty}</td>
                  <td className="num">{money(i.price)}</td>
                  <td className="num">{money(i.rowTotal)}</td>
                  <td className="muted">
                    {i.options.map((o) => `${o.label}: ${o.value}`).join(" · ")}
                    {i.learners.length > 0 && <div>Learners: {i.learners.map((l) => `${l.name || l.email} <${l.email}>`).join("; ")}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <h3 className="section-title">History</h3>
          {detail.history.length === 0 ? <p className="muted small">No history yet.</p> : (
            <ul className="plain-list">
              {detail.history.map((h, i) => (
                <li key={i} className="muted small">{h.at} · {h.comment || h.status}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="field-row">
      <span className="field-label">{label}</span>
      <span className="field-value">{children}</span>
    </div>
  );
}

const RegIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M6 3h9l3 3v15H6z" /><path d="M9 9h6M9 13h6M9 17h4" />
  </svg>
);
