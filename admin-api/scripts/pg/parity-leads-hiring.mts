// Parity check: the Lead Generation lists (general, corporate, customised) and the Hiring lists (hiring, associate,
// interns) in MySQL (src/leads.ts, src/hiring.ts) against src/pg/leadsPg.ts (PostgreSQL).
// Fixture: rows whose name or email starts with "Parity" / "parity-" in each table, with statuses, topics and roles that
// exercise every filter (including a lower-case role for the case-insensitive match and a blank role). Only the fixture
// rows are compared: each list is searched with the "parity" term, so real rows never affect the result. Lists are
// compared with the fixture ids replaced by their names. A guard checks each fixture count on both sides.
// Every fixture row is removed in a finally block.
//   node --env-file=.env --import tsx scripts/pg/parity-leads-hiring.mts
import { pool, q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import * as leads from "../../src/leads.js";
import * as hiring from "../../src/hiring.js";
import { listLeadsPg, listHiringPg } from "../../src/pg/leadsPg.js";

type Db = { name: string; run: (sql: string, params?: unknown[]) => Promise<any[]> };
const mysql: Db = { name: "mysql", run: (sql, params) => q(sql, params) };
const postgres: Db = { name: "postgres", run: (sql, params) => pq(sql, params) };

const CLEAN = ["mmd_lead", "mmd_corporate_lead", "mmd_customised_lead", "mmd_hiring_lead"];

async function clean(db: Db) {
  for (const t of CLEAN) await db.run(`DELETE FROM ${t} WHERE email LIKE 'parity-%'`);
}

async function seedBoth(db: Db) {
  // mmd_lead has no message or source column: the general topic is courses_interested.
  const base = "(created_at, updated_at, store_id, store_code, name, email, telephone, company, courses_interested, comment, status)";
  await db.run(`INSERT INTO mmd_lead ${base} VALUES ('2026-12-20 10:00:00', '2026-12-20 10:00:00', 1, 'SG', 'Parity Lead One', 'parity-lead-1@parity.test', '', 'Parity Co', 'Python', 'Python course please', 'new')`);
  await db.run(`INSERT INTO mmd_lead ${base} VALUES ('2026-12-21 10:00:00', '2026-12-21 10:00:00', 1, '', 'parity Lead Two', 'parity-lead-2@parity.test', '', 'Parity Ltd', 'Excel', 'Excel', 'replied')`);
  const cust = "(created_at, updated_at, store_id, store_code, name, email, telephone, company, num_pax, training_topic, preferred_dates, message, status, source)";
  for (const t of ["mmd_corporate_lead", "mmd_customised_lead"]) {
    await db.run(`INSERT INTO ${t} ${cust} VALUES ('2026-12-19 09:00:00', '2026-12-19 09:00:00', 1, 'SG', 'Parity Corp Contact', 'parity-corp-1@parity.test', '', 'Parity Corporate', '12', 'Data analytics', 'Jan 2027', 'Team of twelve', 'closed', 'form')`);
  }
  const hire = "(created_at, updated_at, store_id, store_code, name, email, telephone, roles, nationality, status, source)";
  const roles: [string, string][] = [
    ["Parity Hire Full", "Full Time Trainer"],
    ["Parity Hire Blank", ""],
    ["Parity Hire Assoc", "associate trainer"],
    ["Parity Hire Intern", "Intern (Trainee)"],
  ];
  for (let i = 0; i < roles.length; i++) {
    const [name, role] = roles[i];
    await db.run(`INSERT INTO mmd_hiring_lead ${hire} VALUES ('2026-12-1${i + 1} 08:00:00', '2026-12-1${i + 1} 08:00:00', 1, 'SG', ?, 'parity-hire-${i + 1}@parity.test', '', ?, 'Singaporean', 'new', 'form')`, [name, role]);
  }
}

let failures = 0;
function check(label: string, a: unknown, b: unknown) {
  const same = JSON.stringify(a) === JSON.stringify(b);
  if (!same) failures++;
  console.log(`${same ? "OK  " : "DIFF"} ${label}`);
  if (!same) { console.log("  mysql:    " + JSON.stringify(a).slice(0, 500)); console.log("  postgres: " + JSON.stringify(b).slice(0, 500)); }
}

/** Drops the database-assigned id so only the fixture content is compared. */
const noId = <T extends { id: number }>(list: { rows: T[] } & Record<string, unknown>) => ({ ...list, rows: list.rows.map(({ id, ...r }) => r) });

async function main() {
  await clean(mysql);
  await clean(postgres);
  try {
    await seedBoth(mysql);
    await seedBoth(postgres);
    for (const kind of leads.LEAD_KINDS) {
      const m = noId(await leads.listLeads(kind, { q: "parity" }));
      const p = noId(await listLeadsPg(kind, { q: "parity" }));
      check(`lead list ${kind}, term "parity"`, m, p);
      if (m.total !== (kind === "general" ? 2 : 1)) { failures++; console.log(`DIFF ${kind} fixture total ${m.total}`); }
    }
    check("lead list general, term PYTHON (case-insensitive, comment not searched)", noId(await leads.listLeads("general", { q: "PYTHON" })), noId(await listLeadsPg("general", { q: "PYTHON" })));
    check("lead list general, page 9 (clamped)", noId(await leads.listLeads("general", { q: "parity", page: 9 })), noId(await listLeadsPg("general", { q: "parity", page: 9 })));
    for (const type of hiring.HIRING_TYPES) {
      const m = noId(await hiring.listHiring(type, { q: "parity" }));
      const p = noId(await listHiringPg(type, { q: "parity" }));
      check(`hiring list ${type}, term "parity"`, m, p);
      const want = { hiring: 2, associate: 1, interns: 1 }[type];
      if (m.total !== want || p.total !== want) { failures++; console.log(`DIFF hiring ${type} fixture total ${m.total}/${p.total}, expected ${want}`); }
    }
    check("hiring list associate, term ASSOC", noId(await hiring.listHiring("associate", { q: "ASSOC" })), noId(await listHiringPg("associate", { q: "ASSOC" })));
  } finally {
    await clean(mysql);
    await clean(postgres);
  }
  await pool.end();
  console.log(failures ? `${failures} difference(s)` : "parity OK");
  process.exitCode = failures ? 1 : 0;
}

main().catch(async (e) => { console.error(e); process.exitCode = 1; await pool.end(); });
