// Parse the "Course Date" option text an order carries, e.g. "20 May 2026", "18/19/25/26 Jul 2026", "28 Dec 2026 - 1 Jan 2027".
// Port of CourseRunEnrolmentService::_parseDate (MMD_RoleManager), the same normalisation and the same parsers in the
// same order. Returns [start, end] as 'YYYY-MM-DD', or null when the text is not a date the PHP parser understands.

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function monthNumber(abbr: string): number {
  return MONTHS[abbr.slice(0, 3).toLowerCase()] ?? 0;
}

/** Calendar-checked date; null when the day does not exist in that month. */
function makeDate(month: number, day: number, year: number): string | null {
  if (!Number.isInteger(month) || !Number.isInteger(day) || !Number.isInteger(year)) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Strip the annotations and noise the PHP parser removes before matching. */
export function normaliseCourseDate(raw: string): string {
  let s = raw.trim();
  s = s.replace(/\s*\[[^\]]*\]/g, "");                                        // [Zoom only]
  s = s.replace(/\s*\([^)]*\)?/g, "");                                        // (Thurs, (Wed(
  s = s.replace(/\s+(Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*(?:[-/][A-Za-z]+)*\s*$/i, ""); // trailing weekday suffixes
  s = s.replace(/(\d{4})\s+(?![-/]\s*\d)\S.*$/, "$1");                         // anything after a year, keeping cross-year ranges
  s = s.trim().replace(/\s+(evening|morning|afternoon|night)\s*$/i, "").trim();
  s = s.replace(/\/+/g, "/");
  s = s.replace(/-\s*-+/g, "-");
  s = s.replace(/(\d)([A-Za-z])/g, "$1 $2");                                  // "3/4Dec 2016" -> "3/4 Dec 2016"
  return s.replace(/\s+/g, " ").trim();
}

export function parseCourseDate(raw: string): [string, string] | null {
  const s = normaliseCourseDate(raw);
  let m: RegExpExecArray | null;

  if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s))) {
    const d = makeDate(+m[2], +m[3], +m[1]);
    return d ? [d, d] : null;
  }
  if ((m = /^(\d{1,2})\/(\d{2})\/(\d{4})$/.exec(s))) {
    const d = makeDate(+m[2], +m[1], +m[3]);
    return d ? [d, d] : null;
  }
  // DD Mon YYYY / DD Mon YYYY (year on both sides)
  if ((m = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})\s*\/\s*(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(s))) {
    return pair(monthNumber(m[2]), +m[1], +m[3], monthNumber(m[5]), +m[4], +m[6]);
  }
  // DD Mon / DD Mon YYYY (cross-month; a later start month is the year before)
  if ((m = /^(\d{1,2})\s+([A-Za-z]+)\s*\/\s*(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(s))) {
    const ms = monthNumber(m[2]), me = monthNumber(m[4]), year = +m[5];
    return pair(ms, +m[1], me < ms ? year - 1 : year, me, +m[3], year);
  }
  // DD/DD Mon/Mon YYYY
  if ((m = /^(\d{1,2})\/(\d{1,2})\s+([A-Za-z]+)\/([A-Za-z]+)\s+(\d{4})$/.exec(s))) {
    const ms = monthNumber(m[3]), me = monthNumber(m[4]), year = +m[5];
    return pair(ms, +m[1], me < ms ? year - 1 : year, me, +m[2], year);
  }
  // DD Mon YYYY - DD Mon YYYY
  if ((m = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})\s*-\s*(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(s))) {
    return pair(monthNumber(m[2]), +m[1], +m[3], monthNumber(m[5]), +m[4], +m[6]);
  }
  // DD-DD Mon YYYY
  if ((m = /^(\d{1,2})\s*-\s*(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(s))) {
    const mo = monthNumber(m[3]);
    return mo ? pair(mo, +m[1], +m[4], mo, +m[2], +m[4]) : null;
  }
  // DD[/DD...] Mon YYYY
  if ((m = /^(\d{1,2}(?:\/\d{1,2})*)\s+([A-Za-z]+)\s+(\d{4})$/.exec(s))) {
    const days = m[1].split("/").map(Number);
    const mo = monthNumber(m[2]);
    return mo ? pair(mo, days[0], +m[3], mo, days[days.length - 1], +m[3]) : null;
  }
  // DD.DD Mon YYYY
  if ((m = /^(\d{1,2})\.(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(s))) {
    const mo = monthNumber(m[3]);
    return mo ? pair(mo, +m[1], +m[4], mo, +m[2], +m[4]) : null;
  }
  // DD & DD Mon YYYY
  if ((m = /^(\d{1,2})\s*&\s*(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(s))) {
    const mo = monthNumber(m[3]);
    return mo ? pair(mo, +m[1], +m[4], mo, +m[2], +m[4]) : null;
  }
  return null;
}

function pair(ms: number, sd: number, sy: number, me: number, ed: number, ey: number): [string, string] | null {
  if (!ms || !me) return null;
  const start = makeDate(ms, sd, sy);
  const end = makeDate(me, ed, ey);
  return start && end ? [start, end] : null;
}

/**
 * The explicit same-month day list of a Course Date ("18/19/25/26 Jul 2026", "4 & 11 July 2015"): the class days, when
 * the first one is the class start. Ranges and cross-month labels give no list (the caller falls back to the span).
 * Port of MMD_Attendance_Helper_Data::classDaysForRun, which matches on the raw text, not the normalised one.
 */
export function courseDayList(raw: string, startYmd: string): string[] | null {
  const m = /^(\d{1,2}(?:\s*[/&.,]\s*\d{1,2})+)\s*([A-Za-z]{3,9})\s+(\d{4})/.exec(raw.trim());
  if (!m) return null;
  const month = monthNumber(m[2]);
  if (!month) return null;
  const year = +m[3];
  const days: string[] = [];
  for (const tok of m[1].split(/[/&.,]/)) {
    const day = Number(tok.trim());
    if (day < 1 || day > 31) return null;
    // mktime rolls an impossible day (31 Feb) into the next month, as PHP does.
    const d = new Date(Date.UTC(year, month - 1, day));
    days.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`);
  }
  const unique = new Set(days).size === days.length;
  return days.length >= 2 && days.length <= 14 && unique && days[0] === startYmd ? days : null;
}
