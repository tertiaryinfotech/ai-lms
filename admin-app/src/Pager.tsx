// Flat text pager (backend-design: "Minimalist pagination"). Shared by the Users and Classes lists.
export function Pager({ page, pages, total, nouns, onPage }: {
  page: number; pages: number; total: number; nouns: [one: string, many: string]; onPage: (n: number) => void;
}) {
  const [one, many] = nouns;
  const numbers: (number | "…")[] = [];
  for (let n = 1; n <= pages; n++) {
    if (n === 1 || n === pages || Math.abs(n - page) <= 1) numbers.push(n);
    else if (numbers[numbers.length - 1] !== "…") numbers.push("…");
  }
  return (
    <div className="pager">
      <span className="muted small">{total === 0 ? `No ${many}` : `${total.toLocaleString("en-US")} ${total === 1 ? one : many} · page ${page} of ${pages}`}</span>
      <div className="pager-ctrls">
        <button className="pg-btn" disabled={page <= 1} onClick={() => onPage(page - 1)}>← Prev</button>
        {numbers.map((n, i) => n === "…"
          ? <span key={`e${i}`} className="pg-ellipsis">…</span>
          : <button key={n} className={"pg-btn" + (n === page ? " active" : "")} onClick={() => onPage(n)}>{n}</button>)}
        <button className="pg-btn" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next →</button>
      </div>
    </div>
  );
}
