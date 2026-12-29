const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const month = (name: string) => months.indexOf(name.slice(0, 3).toLowerCase()) + 1;

function iso(year: number, monthNumber: number, day: number) {
  const text = `${year}-${String(monthNumber).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const date = new Date(text + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === text ? text : "";
}

export function courseDate(raw: string) {
  const text = raw.replace(/\([^)]*\)|\[[^\]]*\]/g, " ").replace(/[–—]/g, "-")
    .replace(/\b(morning|afternoon|evening|weekend|online|classroom)\b/gi, " ").replace(/(\d)([a-z])/gi, "$1 $2").trim();
  const full = text.match(/^(\d{1,2})\s+([a-z]+)(?:\s+(\d{4}))?\s*[-/]\s*(\d{1,2})\s+([a-z]+)\s+(\d{4})/i);
  const splitMonth = text.match(/^(\d{1,2})\/(\d{1,2})\s+([a-z]+)\/([a-z]+)\s+(\d{4})/i);
  const days = text.match(/^(\d{1,2}(?:\s*[/.&-]\s*\d{1,2})*)\s+([a-z]+)\s+(\d{4})/i);
  if (full || splitMonth) {
    const [first, last, a, b, year, startYear] = full
      ? [full[1], full[4], full[2], full[5], full[6], full[3]]
      : [splitMonth![1], splitMonth![2], splitMonth![3], splitMonth![4], splitMonth![5], undefined];
    const start = iso(startYear ? Number(startYear) : Number(year) - Number(month(b) < month(a)), month(a), Number(first));
    const end = iso(Number(year), month(b), Number(last));
    if (start && end && start <= end) return { start, end };
  } else if (days) {
    const dates = days[1].split(/\s*[/.&-]\s*/).map((day) => iso(Number(days[3]), month(days[2]), Number(day)));
    if (dates.every(Boolean) && dates[0] <= dates.at(-1)!) return { start: dates[0], end: dates.at(-1)!, dates };
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const [year, m, day] = text.split("-").map(Number);
    const date = iso(year, m, day);
    if (date) return { start: date, end: date };
  } else if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(text)) {
    const [day, m, year] = text.split("/").map(Number);
    const date = iso(year, m, day);
    if (date) return { start: date, end: date };
  }
  return null;
}

// Read only the scalar and array types Magento uses in order-item options.
// PHP string lengths are byte counts. Reject objects and references.
function readOptions(raw: string): unknown {
  if (raw.trimStart().startsWith("{")) return JSON.parse(raw);
  const bytes = Buffer.from(raw);
  let offset = 0;
  function take(marker: string) {
    const end = bytes.indexOf(marker, offset);
    if (end < 0) throw new Error("Invalid order options");
    const value = bytes.toString("utf8", offset, end);
    offset = end + marker.length;
    return value;
  }
  function parse(depth: number): unknown {
    if (depth > 20 || offset >= bytes.length) throw new Error("Invalid order options");
    if (bytes.toString("ascii", offset, offset + 2) === "N;") {
      offset += 2;
      return null;
    }
    const type = take(":");
    if (["i", "d", "b"].includes(type)) return Number(take(";"));
    if (type === "s") {
      const length = Number(take(':"'));
      if (!Number.isInteger(length) || length < 0 || bytes.toString("ascii", offset + length, offset + length + 2) !== '";') {
        throw new Error("Invalid order options");
      }
      const value = bytes.toString("utf8", offset, offset + length);
      offset += length + 2;
      return value;
    }
    if (type !== "a") throw new Error("Unsupported order options");
    const length = Number(take(":{"));
    if (!Number.isInteger(length) || length < 0 || length > 1000) throw new Error("Invalid order options");
    const result: Record<string, unknown> = Object.create(null);
    for (let i = 0; i < length; i++) {
      const key = parse(depth + 1);
      if (typeof key !== "string" && typeof key !== "number") throw new Error("Invalid order options");
      result[String(key)] = parse(depth + 1);
    }
    if (bytes[offset++] !== 125) throw new Error("Invalid order options");
    return result;
  }
  return parse(0);
}

export function selectedCourseDate(raw: string | null) {
  if (!raw || raw.length > 128000) return null;
  try {
    const saved = readOptions(raw) as { options?: Record<string, { label?: string; value?: unknown; print_value?: unknown }> } | null;
    const options = saved?.options && typeof saved.options === "object" ? Object.values(saved.options) : [];
    const date = options.find((option) => option?.label?.trim().toLowerCase() === "course date");
    const value = date?.print_value || date?.value;
    return typeof value === "string" ? courseDate(value) : null;
  } catch {
    return null;
  }
}
