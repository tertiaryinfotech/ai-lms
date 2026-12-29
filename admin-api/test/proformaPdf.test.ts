// Pro forma PDF: the pure helpers (no database) and generated documents against the local dev database. Only
// self-sponsored orders get a pro forma; company-sponsored and option-less orders are refused.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { itemFunding, winAnsi, wrap } from "../src/proformaPdf.js";
import { proformaPdf } from "../src/routeDb.js";
import { selfSponsored } from "../src/proforma.js";
import { closeDb, query, runQuery } from "./support/dialect.js";

const ORDER_ID = 990992;
const NO = "TSTPDF-990992";
const COMPANY_ID = 990993;
const COMPANY_NO = "TSTPDF-990993";
const NONE_ID = 990994;
const NONE_NO = "TSTPDF-990994";

const optionsFor = (sponsorship: string | null) => {
  const entries: string[] = [
    'a:2:{s:5:"label";s:11:"Course Date";s:5:"value";s:14:"18/19 Aug 2026";}',
  ];
  if (sponsorship !== null) {
    entries.push(`a:2:{s:5:"label";s:11:"Sponsorship";s:5:"value";s:${Buffer.byteLength(sponsorship)}:"${sponsorship}";}`);
  }
  return `a:1:{s:7:"options";a:${entries.length}:{${entries.map((e, i) => `i:${i};${e}`).join("")}}}`;
};

async function seedOrder(id: number, no: string, sponsorship: string | null, items = 1) {
  await runQuery(
    "INSERT INTO sales_flat_order (entity_id, state, status, increment_id, created_at, customer_email, customer_firstname, customer_lastname, order_currency_code, grand_total, tax_amount) VALUES (?, 'new', 'pending', ?, '2026-12-27 20:00:00', 'pdf@example.test', 'Pro', 'Pdf', 'SGD', 2140.00, 180.00)",
    [id, no]);
  for (let i = 0; i < items; i++) {
    await runQuery(
      "INSERT INTO sales_flat_order_item (order_id, product_id, parent_item_id, sku, name, qty_ordered, row_total, discount_amount, tax_amount, product_options, created_at, updated_at) VALUES (?, 0, NULL, ?, ?, 1, 107, 0, 9, ?, NOW(), NOW())",
      [id, `C9909${String(i).padStart(2, "0")}`, `Long course ${i}`, optionsFor(sponsorship)]);
  }
}

before(async () => {
  await query("DELETE FROM sales_flat_order_item WHERE order_id IN (?, ?, ?)", [ORDER_ID, COMPANY_ID, NONE_ID]);
  await query("DELETE FROM sales_flat_order WHERE entity_id IN (?, ?, ?)", [ORDER_ID, COMPANY_ID, NONE_ID]);
});

after(async () => {
  await query("DELETE FROM sales_flat_order_item WHERE order_id IN (?, ?, ?)", [ORDER_ID, COMPANY_ID, NONE_ID]);
  await query("DELETE FROM sales_flat_order WHERE entity_id IN (?, ?, ?)", [ORDER_ID, COMPANY_ID, NONE_ID]);
  await closeDb();
});

test("the WSQ funding split: baseline is half the list price, the rest is MCES", () => {
  const plain = itemFunding({ rowTotal: 100, discount: 0, tax: 9, sku: "C990" });
  assert.equal(plain.hasFunding, false, "a non-WSQ course has no funding rows");
  assert.equal(plain.original, 100);
  const wsq = itemFunding({ rowTotal: 150, discount: 0, tax: 27, sku: "TGS-2026000001" });
  assert.equal(wsq.original, 300, "list price is GST ÷ 9%");
  assert.equal(wsq.hasFunding, true);
  assert.equal(wsq.baseline, 150);
  assert.equal(wsq.mces, 0);
  const mces = itemFunding({ rowTotal: 100, discount: 0, tax: 27, sku: "tgs-2026000002" });
  assert.equal(mces.baseline, 150);
  assert.equal(mces.mces, 50, "the rest of the subsidy above the baseline is MCES");
});

test("wrapping keeps words whole where it can and text is made WinAnsi-safe", () => {
  assert.deepEqual(wrap("one two three", 7), ["one two", "three"]);
  assert.deepEqual(wrap("abcdefghij", 4), ["abcd", "efgh", "ij"], "a word longer than the line is cut");
  assert.equal(winAnsi("A–B ✓"), "A?B ?", "characters outside WinAnsi become ?");
});

test("self-sponsorship: an employer or company item refuses it, and it needs at least one self-sponsored item", () => {
  assert.equal(selfSponsored(["Self-Sponsored"]), true);
  assert.equal(selfSponsored(["Self-Sponsored", "Employer-Sponsored"]), false, "any employer item refuses it");
  assert.equal(selfSponsored(["Company"]), false);
  assert.equal(selfSponsored([""]), false, "no sponsorship option is not self-sponsored");
  assert.equal(selfSponsored([]), false);
});

test("a self-sponsored order gets a PDF with the file name, and a long order spills onto more pages", async () => {
  await seedOrder(ORDER_ID, NO, "Self-Sponsored", 20);
  const pdf = await proformaPdf(ORDER_ID);
  assert.equal(pdf.status, "ok");
  if (pdf.status !== "ok") return;
  assert.equal(pdf.filename, `ProForma-Invoice-${NO}.pdf`);
  assert.equal(Buffer.from(pdf.bytes.slice(0, 5)).toString("latin1"), "%PDF-");
  const doc = await PDFDocument.load(pdf.bytes);
  assert.ok(doc.getPageCount() >= 2, "twenty items do not fit on one page");
});

test("a company-sponsored order gets no PDF", async () => {
  await seedOrder(COMPANY_ID, COMPANY_NO, "Employer-Sponsored");
  assert.deepEqual(await proformaPdf(COMPANY_ID), { status: "not-self-sponsored" });
});

test("an order with no sponsorship option gets no PDF", async () => {
  await seedOrder(NONE_ID, NONE_NO, null);
  assert.deepEqual(await proformaPdf(NONE_ID), { status: "not-self-sponsored" });
});

test("an order that does not exist is reported as missing", async () => {
  assert.deepEqual(await proformaPdf(999999999), { status: "missing" });
});
