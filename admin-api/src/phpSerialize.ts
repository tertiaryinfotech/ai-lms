// Read PHP serialize() output (the format Magento stores in custom_options_group.hash_options). Read-only: the
// report never writes this column. Strings are counted in bytes, as PHP counts them. Returns null for anything it
// cannot read, the same as PHP's unserialize() failing (the report then treats the template as having no runs).

type Parsed = { value: unknown; next: number } | null;

export function phpUnserialize(text: string): unknown {
  const buf = Buffer.from(text, "utf8");
  const r = readValue(buf, 0);
  return r ? r.value : null;
}

function readValue(buf: Buffer, pos: number): Parsed {
  const tag = String.fromCharCode(buf[pos] ?? 0);
  if (tag === "N") return buf[pos + 1] === 0x3b ? { value: null, next: pos + 2 } : null;
  if (buf[pos + 1] !== 0x3a) return null; // every other type is "X:"
  if (tag === "b" || tag === "i" || tag === "d") {
    const end = buf.indexOf(0x3b, pos + 2);
    if (end < 0) return null;
    const raw = buf.subarray(pos + 2, end).toString("utf8");
    if (tag === "b") return { value: raw === "1", next: end + 1 };
    if (tag === "i") return /^-?\d+$/.test(raw) ? { value: Number(raw), next: end + 1 } : null;
    return /^-?[\d.]+(e[-+]?\d+)?$|^(INF|-INF|NAN)$/i.test(raw) ? { value: Number(raw), next: end + 1 } : null;
  }
  if (tag === "s") {
    const colon = buf.indexOf(0x3a, pos + 2);
    if (colon < 0) return null;
    const len = Number(buf.subarray(pos + 2, colon).toString("utf8"));
    const start = colon + 2; // skip ':' and the opening quote
    const end = start + len;
    if (!Number.isInteger(len) || buf[colon + 1] !== 0x22 || buf[end] !== 0x22 || buf[end + 1] !== 0x3b) return null;
    return { value: buf.subarray(start, end).toString("utf8"), next: end + 2 };
  }
  if (tag === "a") {
    const colon = buf.indexOf(0x3a, pos + 2);
    if (colon < 0) return null;
    const count = Number(buf.subarray(pos + 2, colon).toString("utf8"));
    if (!Number.isInteger(count) || count < 0 || buf[colon + 1] !== 0x7b) return null;
    let p = colon + 2;
    const out: Record<string, unknown> = {};
    for (let n = 0; n < count; n++) {
      const key = readValue(buf, p);
      if (!key || (typeof key.value !== "string" && typeof key.value !== "number")) return null;
      const val = readValue(buf, key.next);
      if (!val) return null;
      out[String(key.value)] = val.value;
      p = val.next;
    }
    if (buf[p] !== 0x7d) return null;
    return { value: out, next: p + 1 };
  }
  return null;
}
