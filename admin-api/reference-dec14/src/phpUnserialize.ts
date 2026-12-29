// Reads PHP serialize() output (Magento stores order-item options and some config this way).
// Supports the scalar, array and null types that Magento writes; string lengths are UTF-8 byte counts.

export type PhpData = string | number | boolean | null | PhpData[] | { [key: string]: PhpData };

export function phpUnserialize(input: string): PhpData {
  const bytes = Buffer.from(input, "utf8");
  let at = 0;
  const until = (char: string) => {
    const end = bytes.indexOf(char, at);
    if (end < 0) throw new Error("Invalid serialized data.");
    const value = bytes.toString("utf8", at, end);
    at = end + 1;
    return value;
  };
  const read = (): PhpData => {
    const type = String.fromCharCode(bytes[at]);
    at += 2;
    if (type === "N") return null;
    if (type === "b") return until(";") === "1";
    if (type === "i" || type === "d") return Number(until(";"));
    if (type === "s") {
      const length = Number(until(":"));
      const value = bytes.toString("utf8", at + 1, at + 1 + length);
      at += length + 3;
      return value;
    }
    if (type === "a") {
      const count = Number(until(":"));
      at += 1;
      const entries: [string, PhpData][] = [];
      for (let i = 0; i < count; i++) {
        const key = read();
        entries.push([String(key), read()]);
      }
      at += 1;
      return entries.every(([key], i) => key === String(i)) ? entries.map(([, value]) => value) : Object.fromEntries(entries);
    }
    throw new Error(`Unsupported serialized type ${type}.`);
  };
  return read();
}
