// Parity check: the Search Terms list (src/searchTerms.ts, MySQL) against src/pg/searchTermsPg.ts (PostgreSQL).
// Fixture: five terms prefixed "parity-st-" (one with a redirect, one with a synonym, one with a % in the text to check
// escaping, one upper case to check the case-insensitive match). The same filters and pages run on each database and the
// rows are compared with the fixture ids mapped to their terms. Fixture rows are removed in a finally block.
//   node --env-file=.env --import tsx scripts/pg/parity-search-terms.mts
import { pool, q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import * as my from "../../src/searchTerms.js";
import { listSearchTermsPg } from "../../src/pg/searchTermsPg.js";

const TERMS = ["parity-st-python", "parity-st-100%-off", "parity-st-Excel", "parity-st-course-redirect", "parity-st-synonym"];

async function clean(db: "mysql" | "pg") {
  const sql = "DELETE FROM catalogsearch_query WHERE query_text LIKE 'parity-st-%'";
  if (db === "mysql") await q(sql); else await pq(sql);
}

async function seed(db: "mysql" | "pg") {
  const values: [string, number, number, string | null, string | null, number][] = [
    [TERMS[0], 4, 12, null, null, 1],
    [TERMS[1], 0, 3, null, null, 1],
    [TERMS[2], 7, 40, null, null, 0],
    [TERMS[3], 2, 9, "https://example.test/course-page", null, 1],
    [TERMS[4], 5, 1, null, "parity-st-python", 1],
  ];
  for (const [text, results, popularity, redirect, synonym, display] of values) {
    const cols = "(query_text, store_id, num_results, popularity, redirect, synonym_for, display_in_terms, updated_at)";
    const params = [text, 1, results, popularity, redirect, synonym, display, "2026-12-01 09:30:00"];
    if (db === "mysql") await pool.query(`INSERT INTO catalogsearch_query ${cols} VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, params);
    else await pq(`INSERT INTO catalogsearch_query ${cols} VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, params);
  }
}

async function ids(db: "mysql" | "pg"): Promise<Map<number, string>> {
  const rows = db === "mysql"
    ? await q<{ query_id: number; query_text: string }>("SELECT query_id, query_text FROM catalogsearch_query WHERE query_text LIKE 'parity-st-%'")
    : await pq<{ query_id: number; query_text: string }>("SELECT query_id, query_text FROM catalogsearch_query WHERE query_text LIKE 'parity-st-%'");
  return new Map(rows.map((r) => [Number(r.query_id), r.query_text]));
}

/** Replaces each fixture id with its term (the ids are DB-assigned and differ between the two databases). */
function mapIds<T extends { id: number }>(list: { rows: T[] }, names: Map<number, string>) {
  return { ...list, rows: list.rows.map((r) => ({ ...r, id: names.get(r.id) ?? `#${r.id}` })) };
}

let failures = 0;
function check(label: string, a: unknown, b: unknown) {
  const same = JSON.stringify(a) === JSON.stringify(b);
  if (!same) failures++;
  console.log(`${same ? "OK  " : "DIFF"} ${label}`);
  if (!same) { console.log("  mysql:    " + JSON.stringify(a).slice(0, 500)); console.log("  postgres: " + JSON.stringify(b).slice(0, 500)); }
}

async function main() {
  await clean("mysql");
  await clean("pg");
  try {
    await seed("mysql");
    await seed("pg");
    const nm = await ids("mysql");
    const np = await ids("pg");
    const cases: { q?: string; page?: number }[] = [
      { q: "parity-st-" }, { q: "parity-st-python" }, { q: "100%" }, { q: "parity-st-excel" }, { q: "parity-st-", page: 2 }, { q: "no-such-term-xyz" }, {},
    ];
    for (const c of cases) {
      const m = mapIds(await my.listSearchTerms(c), nm);
      const p = mapIds(await listSearchTermsPg(c), np);
      check(`terms ${JSON.stringify(c)}`, m, p);
      if (c.q === "parity-st-" && c.page === undefined) {
        if (m.total !== TERMS.length) { failures++; console.log(`DIFF fixture total ${m.total}, expected ${TERMS.length}`); }
      }
    }
  } finally {
    await clean("mysql");
    await clean("pg");
  }
  await pool.end();
  console.log(failures ? `${failures} difference(s)` : "parity OK");
  process.exitCode = failures ? 1 : 0;
}

main().catch(async (e) => { console.error(e); process.exitCode = 1; await pool.end(); });
