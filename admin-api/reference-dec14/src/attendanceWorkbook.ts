import { crc32 } from "node:zlib";

type Sheet = { name: string; rows: (string | number)[][] };
const xml = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
  .replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[character]!);
const decl = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const sheetNs = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const relNs = "http://schemas.openxmlformats.org/package/2006/relationships";
const officeRel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

function zip(files: Record<string, string>) {
  const local: Buffer[] = [], directory: Buffer[] = [];
  let offset = 0;
  for (const [path, value] of Object.entries(files)) {
    const name = Buffer.from(path), data = Buffer.from(decl + value), crc = crc32(data);
    const header = Buffer.alloc(30), entry = Buffer.alloc(46);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(name.length, 26);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    local.push(header, name, data);
    directory.push(entry, name);
    offset += header.length + name.length + data.length;
  }
  const centralDirectory = Buffer.concat(directory), footer = Buffer.alloc(22), count = local.length / 3;
  footer.writeUInt32LE(0x06054b50, 0);
  footer.writeUInt16LE(count, 8);
  footer.writeUInt16LE(count, 10);
  footer.writeUInt32LE(centralDirectory.length, 12);
  footer.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, centralDirectory, footer]);
}

/** Store-only ZIP with the minimal Open XML parts. Learner values are inline strings, including values that start with "=". */
export function attendanceWorkbook(sheets: Sheet[]) {
  const name = (i: number) => `worksheets/sheet${i + 1}.xml`;
  const files: Record<string, string> = {
    "[Content_Types].xml": `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
      ${sheets.map((_, i) => `<Override PartName="/xl/${name(i)}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
    "_rels/.rels": `<Relationships xmlns="${relNs}"><Relationship Id="rId1" Type="${officeRel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<workbook xmlns="${sheetNs}" xmlns:r="${officeRel}"><sheets>
      ${sheets.map((sheet, i) => `<sheet name="${xml(sheet.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${relNs}">${sheets.map((_, i) =>
      `<Relationship Id="rId${i + 1}" Type="${officeRel}/worksheet" Target="${name(i)}"/>`).join("")}</Relationships>`,
  };
  for (const [index, sheet] of sheets.entries()) {
    files["xl/" + name(index)] = `<worksheet xmlns="${sheetNs}"><sheetData>${sheet.rows.map((row) => "<row>" + row.map((value) =>
      typeof value === "number" ? `<c><v>${value}</v></c>` : `<c t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`,
    ).join("") + "</row>").join("")}</sheetData></worksheet>`;
  }
  return zip(files);
}
