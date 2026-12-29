// Parity check: the URL Rewrite list (src/urlRewrites.ts, MySQL) against src/pg/urlRewritesPg.ts (PostgreSQL).
// Fixture: four custom rewrites with a "parity-ur" request path (one with a % in the path, one mixed case, one with
// options), removed in a finally block. Each filter runs on both databases and the rows are compared with the fixture
// ids replaced by their request paths. A guard checks the fixture filter finds all four rewrites on both sides.
//   node --env-file=.env --import tsx scripts/pg/parity-url-rewrites.mts
import { pool, q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import * as my from "../../src/urlRewrites.js";
import { listUrlRewritesPg } from "../../src/pg/urlRewritesPg.js";

type Db = "mysql" | "pg";
const PATHS = ["parity-ur/alpha.html", "parity-ur/100%-off.html", "parity-ur/Beta.html", "parity-ur/gamma/"];

async function run(db: Db, sql: string, params: unknown[] = []) {
  return db === "mysql" ? q<any>(sql, params) : pq<any>(sql, params);
}

async function clean(db: Db) {
  await run(db, "DELETE FROM core_url_rewrite WHERE request_path LIKE 'parity-ur/%'");
}

async function seed(db: Db) {
  const rows: [string, string, string | null][] = [
    [PATHS[0], "catalog/product/view/id/1", null],
    [PATHS[1], "catalog/category/view/id/2", null],
    [PATHS[2], "catalog/product/view/id/3", "RP"],
    [PATHS[3], "cms/page/view/page_id/4", null],
  ];
  for (const [path, target, options] of rows) {
    await run(db, "INSERT INTO core_url_rewrite (store_id, id_path, request_path, target_path, is_system, options) VALUES (1, ?, ?, ?, ?, ?)",
      [`parity/${path}`, path, target, path === PATHS[0] ? 1 : 0, options]);
  }
}

async function names(db: Db): Promise<Map<number, string>> {
  const rows = await run(db, "SELECT url_rewrite_id, request_path FROM core_url_rewrite WHERE request_path LIKE 'parity-ur/%'");
  return new Map(rows.map((r) => [Number(r.url_rewrite_id), r.request_path]));
}

function mapIds<T extends { id: number }>(list: { rows: T[] }, labels: Map<number, string>) {
  return { ...list, rows: list.rows.map((r) => ({ ...r, id: labels.get(r.id) ?? `#${r.id}` })) };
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
    const lm = await names("mysql");
    const lp = await names("pg");
    const cases: { q?: string; page?: number }[] = [
      { q: "parity-ur/" }, { q: "100%" }, { q: "parity-ur/beta" }, { q: "catalog/product/view/id/3" }, { q: "no-such-path-xyz" }, { q: "parity-ur/", page: 2 },
    ];
    for (const c of cases) {
      check(`url rewrites ${JSON.stringify(c)}`, mapIds(await my.listUrlRewrites(c), lm), mapIds(await listUrlRewritesPg(c), lp));
    }
    const guard = await listUrlRewritesPg({ q: "parity-ur/" });
    if (guard.total !== PATHS.length) { failures++; console.log(`DIFF fixture total ${guard.total}, expected ${PATHS.length}`); }
  } finally {
    await clean("mysql");
    await clean("pg");
  }
  await pool.end();
  console.log(failures ? `${failures} difference(s)` : "parity OK");
  process.exitCode = failures ? 1 : 0;
}

main().catch(async (e) => { console.error(e); process.exitCode = 1; await pool.end(); });
