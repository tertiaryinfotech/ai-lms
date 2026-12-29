// Pro Forma Invoice PDF. Port of MMD_Proforma_Model_Proforma::getOrderPdf (Zend_Pdf, A4, absolute coordinates) to pdf-lib
// with the same geometry, funding split and wording. Self-sponsored registrations only (the PHP helper's rule): any other
// order gets no PDF. The store logo is drawn where core draws it (sales/identity/logo in media/sales/store/logo), when the
// store has one. The store address comes from sales/identity/address config.

import { readFileSync, existsSync } from "node:fs";
import { basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage } from "pdf-lib";
import { q } from "./db.js";
import { phpUnserialize } from "./phpSerialize.js";
import { selfSponsored, sponsorshipOf, storeDate } from "./proforma.js";

/** Magento's media folder (media/sales/store/logo holds the logo). MAGENTO_MEDIA_DIR overrides it. */
const MEDIA_DIR = process.env.MAGENTO_MEDIA_DIR || resolve(fileURLToPath(new URL("../../media", import.meta.url)));

export type ProformaResult =
  | { status: "ok"; filename: string; bytes: Uint8Array }
  | { status: "missing" }
  | { status: "not-self-sponsored" };

const GST_RATE = 0.09;
const DUE_DAYS = 30;
const COMPANY_LEGAL_NAME = "Tertiary Infotech Academy Pte. Ltd.";
const DEFAULT_SALES_EMAIL = "sales@tertiarycourses.com.sg";
const BLUE = rgb(0.13, 0.3, 0.8);
const COL = { desc: 30, qtyCenter: 412, rateCenter: 487, amtCenter: 543, qtyRight: 432, rateRight: 512, amtRight: 567 };

type Obj = Record<string, unknown>;
const values = (v: unknown): unknown[] => (Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v as Obj) : []);

/** The standard PDF fonts only draw WinAnsi characters; anything else is shown as "?". */
export function winAnsi(text: string): string {
  return text.replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");
}

/** Word-preserving split into lines of at most n characters (Magento's str_split with preserveWords). */
export function wrap(text: string, n: number): string[] {
  const lines: string[] = [];
  let rest = text;
  while (rest.length > n) {
    let cut = rest.lastIndexOf(" ", n);
    if (cut <= 0) cut = n;
    lines.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest !== "") lines.push(rest);
  return lines;
}

const num = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qtyStr = (n: number) => String(Number(n.toFixed(2)));
const round2 = (n: number) => Math.round(n * 100) / 100;

/** WSQ funding split for one item, from the stored GST (the list price is GST ÷ 9%). */
export function itemFunding(row: { rowTotal: number; discount: number; tax: number; sku: string }) {
  const net = round2(row.rowTotal - row.discount);
  const tax = round2(row.tax);
  const original = tax > 0.001 ? round2(tax / GST_RATE) : net;
  const totalFunding = round2(original - net);
  const isWsq = row.sku.slice(0, 4).toUpperCase() === "TGS-";
  const hasFunding = isWsq && totalFunding > 0.005;
  let baseline = hasFunding ? round2(original * 0.5) : 0;
  let mces = hasFunding ? round2(totalFunding - baseline) : 0;
  if (mces < 0) {
    baseline = totalFunding;
    mces = 0;
  }
  return { original, net, baseline, mces, hasFunding };
}

export type OrderData = {
  increment: string; createdUtc: string; currency: string; grand: number; tax: number; customerName: string;
  billingName: string; items: { sku: string; name: string; qty: number; rowTotal: number; discount: number; tax: number; courseDate: string; sponsorship: string }[];
};

/** One order row and its top-level items, as read from either database (the same column names in both). */
export type OrderRecord = {
  increment_id: string; created_at: string; order_currency_code: string | null; grand_total: string; tax_amount: string;
  customer_firstname: string | null; customer_lastname: string | null; billing_name: string | null;
};
export type ItemRecord = {
  sku: string | null; name: string | null; qty_ordered: string; row_total: string; discount_amount: string;
  tax_amount: string; product_options: string | null;
};

/** The PDF's view of an order, built from the rows (shared by the MySQL and PostgreSQL sources). */
export function buildOrder(o: OrderRecord, items: ItemRecord[]): OrderData {
  return {
    increment: o.increment_id, createdUtc: o.created_at, currency: o.order_currency_code ?? "",
    grand: Number(o.grand_total), tax: Number(o.tax_amount),
    customerName: `${o.customer_firstname ?? ""} ${o.customer_lastname ?? ""}`.trim(),
    billingName: o.billing_name ?? "",
    items: items.map((i) => {
      const opts = i.product_options ? phpUnserialize(i.product_options) as Obj | null : null;
      let courseDate = "";
      for (const opt of values(opts?.options) as Obj[]) {
        if (opt && typeof opt.label === "string" && opt.label.trim().toLowerCase() === "course date") {
          courseDate = opt.value === undefined || opt.value === null ? "" : String(opt.value).trim();
          break;
        }
      }
      return { sku: (i.sku ?? "").trim(), name: (i.name ?? "").trim(), qty: Number(i.qty_ordered), rowTotal: Number(i.row_total),
        discount: Number(i.discount_amount), tax: Number(i.tax_amount), courseDate, sponsorship: sponsorshipOf(opts) };
    }),
  };
}

/** Where the PDF reads its data from: MySQL (mysqlSource) or PostgreSQL (src/pg/proformaPdfPg.ts). */
export type ProformaSource = {
  storeConfig(path: string): Promise<string>;
  loadOrder(orderId: number): Promise<OrderData | null>;
};

export const mysqlSource: ProformaSource = {
  async storeConfig(path: string): Promise<string> {
    const [row] = await q<{ value: string | null }>(
      "SELECT value FROM core_config_data WHERE path = ? ORDER BY (scope = 'default') DESC, scope_id LIMIT 1", [path]);
    return row?.value ?? "";
  },
  async loadOrder(orderId: number): Promise<OrderData | null> {
    const [o] = await q<OrderRecord>(
      `SELECT o.increment_id, DATE_FORMAT(o.created_at, '%Y-%m-%d %H:%i:%s') AS created_at, o.order_currency_code, o.grand_total, o.tax_amount,
              o.customer_firstname, o.customer_lastname,
              TRIM(CONCAT(COALESCE(a.firstname, ''), ' ', COALESCE(a.lastname, ''))) AS billing_name
         FROM sales_flat_order o LEFT JOIN sales_flat_order_address a ON a.entity_id = o.billing_address_id
        WHERE o.entity_id = ?`, [orderId]);
    if (!o) return null;
    const items = await q<ItemRecord>(
      `SELECT sku, name, qty_ordered, row_total, discount_amount, tax_amount, product_options
         FROM sales_flat_order_item WHERE order_id = ? AND parent_item_id IS NULL ORDER BY item_id`, [orderId]);
    return buildOrder(o, items);
  },
};

/** The learner's name on the document: the account name, or the billing name for a guest. */
function participantName(o: OrderData): string {
  const name = o.customerName;
  return name === "" || name.toLowerCase() === "guest" ? o.billingName : name;
}

/**
 * The store logo, sized as core's insertLogo: top-left at x 25, y 830, at most 270 points each way, aspect kept.
 * Returns null when the store has no logo or the file is not on this server.
 */
async function logoImage(doc: PDFDocument, source: ProformaSource): Promise<{ image: PDFImage; width: number; height: number } | null> {
  const name = (await source.storeConfig("sales/identity/logo")).trim();
  if (name === "") return null;
  const file = resolve(MEDIA_DIR, "sales/store/logo", basename(name));
  if (!existsSync(file)) return null;
  const bytes = readFileSync(file);
  const image = /\.png$/i.test(file) ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
  const ratio = image.width / image.height;
  let width = image.width;
  let height = image.height;
  if (ratio > 1 && width > 270) { width = 270; height = width / ratio; }
  else if (ratio < 1 && height > 270) { height = 270; width = height * ratio; }
  else if (ratio === 1 && height > 270) { height = 270; width = 270; }
  return { image, width, height };
}

export async function proformaPdf(orderId: number, source: ProformaSource = mysqlSource): Promise<ProformaResult> {
  const order = await source.loadOrder(orderId);
  if (!order) return { status: "missing" };
  // Only self-sponsored registrations get a pro forma; company-sponsored ones are billed by company invoice.
  if (!selfSponsored(order.items.map((i) => i.sponsorship))) return { status: "not-self-sponsored" };

  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const italic = await doc.embedFont(StandardFonts.HelveticaOblique);

  let page = doc.addPage([595, 842]);
  // A logo that cannot be read must not stop the pro forma: it is left off and the document still prints.
  let logo: Awaited<ReturnType<typeof logoImage>> = null;
  try { logo = await logoImage(doc, source); } catch { logo = null; }
  if (logo) page.drawImage(logo.image, { x: 25, y: 830 - logo.height, width: logo.width, height: logo.height });
  let y = 0;
  const text = (t: string, x: number, yy: number, size: number, f: PDFFont = font, color = rgb(0, 0, 0)) =>
    page.drawText(winAnsi(t), { x, y: yy, size, font: f, color });
  const right = (t: string, rightX: number, yy: number, size: number, f: PDFFont = font) =>
    text(t, rightX - f.widthOfTextAtSize(winAnsi(t), size), yy, size, f);
  const center = (t: string, cx: number, yy: number, size: number, f: PDFFont = font, color = rgb(0, 0, 0)) =>
    text(t, cx - f.widthOfTextAtSize(winAnsi(t), size) / 2, yy, size, f, color);
  const newPage = () => { page = doc.addPage([595, 842]); };

  // Header: company legal name, then the store address (right-aligned, 130..440).
  y = 815;
  right(COMPANY_LEGAL_NAME, 440, y, 10, bold);
  y -= 12;
  const address = (await source.storeConfig("sales/identity/address")).replace(/<br[^>]*>/gi, "\n");
  for (const raw of address.split("\n")) {
    if (raw.trim() === "") continue;
    for (const line of wrap(raw.replace(/<[^>]*>/g, ""), 45)) {
      right(line.trim(), 440, y, 10);
      y -= 10;
    }
  }

  // Bill to (left) and the invoice meta (right).
  y = 700;
  text("BILL TO", COL.desc, y, 11, bold);
  text(participantName(order) || "-", COL.desc, y - 18, 11);
  const created = storeDate(order.createdUtc);
  const [cd, cm, cy] = created.split(" ");
  const monthNo = (["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].indexOf(cm) + 1);
  const createdTime = Date.UTC(Number(cy), monthNo - 1, Number(cd));
  const dd = (ms: number) => { const d = new Date(ms); return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`; };
  const meta: [string, string][] = [["INVOICE", `PF-${order.increment}`], ["DATE", dd(createdTime)], ["DUE DATE", dd(createdTime + DUE_DAYS * 86400000)]];
  let my = y;
  for (const [label, value] of meta) {
    right(label, 478, my, 10, bold);
    text(value, 486, my, 10);
    my -= 16;
  }

  // Items table.
  y = 648;
  const tableHeader = () => {
    page.drawRectangle({ x: 25, y: y - 22, width: 545, height: 22, color: BLUE });
    text("DESCRIPTION", COL.desc, y - 15, 9, bold, rgb(1, 1, 1));
    center("QTY", COL.qtyCenter, y - 15, 9, bold, rgb(1, 1, 1));
    center("RATE", COL.rateCenter, y - 15, 9, bold, rgb(1, 1, 1));
    center("AMOUNT", COL.amtCenter, y - 15, 9, bold, rgb(1, 1, 1));
    y -= 34;
  };
  tableHeader();

  for (const item of order.items) {
    if (y < 170) {
      newPage();
      y = 790;
      tableHeader();
    }
    const qty = item.qty > 0 ? item.qty : 1;
    const f = itemFunding({ rowTotal: item.rowTotal, discount: item.discount, tax: item.tax, sku: item.sku });
    const rowTop = y;
    let title = item.name;
    if (item.sku !== "" && !title.toLowerCase().includes(item.sku.toLowerCase())) title += ` - ${item.sku}`;
    let ly = rowTop;
    for (const line of wrap(title, 62)) {
      text(line, COL.desc, ly, 9);
      ly -= 11;
    }
    const participant = participantName(order);
    if (participant !== "") {
      text(`Participant Name: ${participant}`, COL.desc, ly, 9);
      ly -= 11;
    }
    if (item.courseDate !== "") {
      text(`Course Date: ${item.courseDate}`, COL.desc, ly, 9);
      ly -= 11;
    }
    const rowAmount = f.hasFunding ? f.original : f.net;
    right(qtyStr(qty), COL.qtyRight, rowTop, 9);
    right(num(rowAmount / qty), COL.rateRight, rowTop, 9);
    right(num(rowAmount), COL.amtRight, rowTop, 9);
    y = ly - 6;

    if (f.hasFunding) {
      const fundingRow = (label: string, amount: number) => {
        text(label, COL.desc, y, 9);
        right(qtyStr(qty), COL.qtyRight, y, 9);
        right(num(amount / qty), COL.rateRight, y, 9);
        right(num(amount), COL.amtRight, y, 9);
        y -= 16;
      };
      fundingRow("Less: WSQ funding (Baseline)", -f.baseline);
      if (f.mces > 0.005) fundingRow("Less: WSQ funding (Mid-Career Enhanced Subsidy)", -f.mces);
    }
  }

  // SkillsFuture Credit line, then the totals and the balance due.
  if (y < 150) { newPage(); y = 790; }
  text(`To Less SkillsFuture Credit: SGD${num(order.grand)}`, COL.desc, y, 9);
  y -= 8;
  page.drawLine({ start: { x: 25, y }, end: { x: 570, y }, thickness: 0.6, color: rgb(0.6, 0.6, 0.6) });
  y -= 16;
  if (y < 150) { newPage(); y = 790; }
  const labelX = 400;
  const netTotal = order.grand - order.tax;
  for (const [label, value] of [["SUBTOTAL", num(netTotal)], ["GST TOTAL", num(order.tax)], ["TOTAL", num(order.grand)]] as const) {
    text(label, labelX, y, 10);
    right(value, COL.amtRight, y, 10);
    y -= 18;
  }
  y -= 2;
  page.drawLine({ start: { x: labelX, y: y + 14 }, end: { x: 570, y: y + 14 }, thickness: 0.8, color: rgb(0.4, 0.4, 0.4) });
  text("BALANCE DUE", labelX, y, 11, bold);
  right(`${order.currency} ${num(order.grand)}`, COL.amtRight, y, 11, bold);
  y -= 22;

  // Notes.
  y -= 12;
  if (y < 90) { newPage(); y = 790; }
  text("Notes", 25, y, 9, bold);
  y -= 14;
  const notes = [
    "This is a pro forma invoice issued for course registration and funding-claim purposes (e.g. SkillsFuture Credit). It is not a receipt of payment.",
    "For SkillsFuture Credit (SFC) claims, submit this pro forma invoice via the MySkillsFuture portal before the class start date.",
    `For an official tax invoice for payment processing, reply to your registration email or contact ${(await source.storeConfig("trans_email/ident_sales/email")) || DEFAULT_SALES_EMAIL}.`,
  ];
  for (const note of notes) {
    for (const line of wrap(note, 110)) {
      text(line, 25, y, 9);
      y -= 12;
    }
    y -= 3;
  }
  y -= 6;
  text("Computer-generated pro forma invoice - no signature required.", 25, y, 8, italic, rgb(0.5, 0.5, 0.5));

  return { status: "ok", filename: `ProForma-Invoice-${order.increment}.pdf`, bytes: await doc.save() };
}
