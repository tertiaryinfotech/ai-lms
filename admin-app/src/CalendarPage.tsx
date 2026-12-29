// Calendars (admin, trainer, learner): a month of class days. Read-only. The server picks the view by role; rules in admin-api src/calendar.ts.
import { useEffect, useMemo, useState } from "react";
import { ApiError, calendarApi } from "./api";
import type { CalendarClassDto, CalendarDayDto, ClassState } from "./api";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const chipClass = (s: ClassState) => (s === "Confirmed" ? "cal-chip is-confirmed" : s === "Pending" ? "cal-chip is-pending" : "cal-chip is-cancelled");

/** Six weeks starting on the Sunday before the 1st of the month: always 42 days (within the API's 62-day limit). */
function gridFor(month: Date): { start: string; end: string; cells: Date[] } {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const from = new Date(first);
  from.setDate(first.getDate() - first.getDay());
  const cells = Array.from({ length: 42 }, (_, i) => new Date(from.getFullYear(), from.getMonth(), from.getDate() + i));
  return { start: iso(cells[0]), end: iso(cells[41]), cells };
}

export function CalendarPage({ title = "Admin Calendar" }: { title?: string }) {
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const grid = useMemo(() => gridFor(month), [month]);
  const [classes, setClasses] = useState<CalendarClassDto[]>([]);
  const [days, setDays] = useState<CalendarDayDto[]>([]);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const [holidays, setHolidays] = useState<{ date: string; name: string }[]>([]);

  useEffect(() => {
    let live = true;
    setError("");
    calendarApi.range(grid.start, grid.end)
      .then((res) => { if (live) { setClasses(res.classes); setDays(res.days); setHolidays(res.holidays); } })
      .catch((err) => { if (live) setError(err instanceof ApiError ? err.message : "Could not load the calendar."); });
    return () => { live = false; };
  }, [grid.start, grid.end]);

  const byId = useMemo(() => new Map(classes.map((c) => [c.runId, c])), [classes]);
  const byDate = useMemo(() => {
    const map = new Map<string, CalendarDayDto[]>();
    for (const d of days) map.set(d.date, [...(map.get(d.date) ?? []), d]);
    return map;
  }, [days]);
  const current = selected !== null ? byId.get(selected) ?? null : null;
  const monthName = month.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const todayIso = iso(new Date());

  const shift = (n: number) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + n, 1));

  const [feedUrl, setFeedUrl] = useState<string | null>(null);
  const [feedError, setFeedError] = useState("");
  async function showFeed() {
    setFeedError("");
    try {
      setFeedUrl((await calendarApi.feedLink()).url);
    } catch (err) {
      setFeedError(err instanceof ApiError ? err.message : "The calendar feed link could not be made.");
    }
  }

  return (
    <section>
      <div className="page-head">
        <h1 className="page-title">
          <CalendarIcon />
          {title}
        </h1>
        <div className="page-actions">
          <button className="btn" onClick={() => shift(-1)} aria-label="Previous month">← Prev</button>
          <button className="btn" onClick={() => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>Today</button>
          <button className="btn" onClick={() => shift(1)} aria-label="Next month">Next →</button>
          <button className="btn" onClick={showFeed}>Calendar feed link</button>
        </div>
      </div>
      {feedUrl && (
        <div className="field">
          <span className="field-label">Subscribe in your calendar app (keep this link private)</span>
          <input className="input" readOnly aria-label="Calendar feed link" value={feedUrl} onFocus={(e) => e.target.select()} />
        </div>
      )}
      {feedError && <p className="msg-error" role="alert">{feedError}</p>}
      <h2 className="section-title">{monthName}</h2>

      {error && <p className="msg-error" role="alert">{error}</p>}

      <div className="cal-grid" role="grid" aria-label={monthName}>
        {WEEKDAYS.map((w) => <div key={w} className="cal-head" role="columnheader">{w}</div>)}
        {grid.cells.map((cell) => {
          const key = iso(cell);
          const chips = byDate.get(key) ?? [];
          const holiday = holidays.find((h) => h.date === key);
          return (
            <div key={key} role="gridcell" className={"cal-cell" + (cell.getMonth() !== month.getMonth() ? " is-outside" : "") + (key === todayIso ? " is-today" : "")}>
              <span className="cal-date">{cell.getDate()}</span>
              {holiday && <span className="cal-holiday" title={holiday.name}>{holiday.name}</span>}
              {chips.map((chip) => {
                const cls = byId.get(chip.runId);
                if (!cls) return null;
                return (
                  <button key={`${chip.runId}-${key}`} className={chipClass(cls.status)} onClick={() => setSelected(chip.runId)}
                    title={`${cls.classId} · ${cls.title}`}>
                    {chip.start ? `${chip.start} ` : ""}{cls.classId}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>

      {current && (
        <div className="card cal-detail">
          <div className="modal-head">
            <h3 className="card-title">{current.classId} · {current.title}</h3>
            <button className="btn-link btn" onClick={() => setSelected(null)} aria-label="Close">Close</button>
          </div>
          <div className="grid-2">
            <div className="field-row"><span className="field-label">Status</span><span className="field-value">{current.status}</span></div>
            <div className="field-row"><span className="field-label">Course code</span><span className="field-value">{current.sku}</span></div>
            <div className="field-row"><span className="field-label">Dates</span><span className="field-value">{current.dates}</span></div>
            <div className="field-row"><span className="field-label">Time</span><span className="field-value">{current.startTime ?? "—"}{current.endTime ? ` – ${current.endTime}` : ""}</span></div>
            <div className="field-row"><span className="field-label">Type</span><span className="field-value">{current.mode}</span></div>
            <div className="field-row"><span className="field-label">Venue</span><span className="field-value">{current.venue || "—"}</span></div>
            <div className="field-row"><span className="field-label">Trainer</span><span className="field-value">{current.trainer ?? "—"}</span></div>
            <div className="field-row"><span className="field-label">Learners</span><span className="field-value">{current.enrolled}</span></div>
            <div className="field-row"><span className="field-label">Meet link</span><span className="field-value break">{current.meet ? <a href={current.meet} target="_blank" rel="noreferrer">{current.meet}</a> : "—"}</span></div>
          </div>
        </div>
      )}
    </section>
  );
}

const CalendarIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" />
  </svg>
);
