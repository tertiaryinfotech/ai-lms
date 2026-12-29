// Parity check: the Trainer Calendar email addresses (src/calendarEmails.ts, MySQL) against src/pg/calendarEmailsPg.ts.
// Fixture: two trainer accounts (880980, 880981), one staff account without the trainer role (880982). The same saves and
// refusals run on each database: a list, a stale original (409), a list with the trainer's own login (dropped), an address
// owned by another trainer as login and as alias (422), a non-trainer (422) and an invalid address (422). Fixture rows are
// removed in a finally block that also runs when seeding fails.
//   node --env-file=.env --import tsx scripts/pg/parity-calendar-emails.mts
import { q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import * as my from "../../src/calendarEmails.js";
import { calendarEmailsOfPg, replaceCalendarEmailsPg } from "../../src/pg/calendarEmailsPg.js";

type Db = { name: string; run: <T = any>(sql: string, params?: unknown[]) => Promise<T[]> };
const mysql: Db = { name: "mysql", run: (sql, params) => q(sql, params) };
const postgres: Db = { name: "postgres", run: (sql, params) => pq(sql, params) };

const IDS = [880980, 880981, 880982];

async function clean(db: Db) {
  await db.run(`DELETE FROM mmd_trainer_calendar_email WHERE user_id IN (${IDS.join(",")}) OR email LIKE 'parity-%' OR email LIKE 'alt%@parity.test' OR email = 'shared@parity.test'`);
  await db.run(`DELETE FROM mmd_user_role_map WHERE user_id IN (${IDS.join(",")})`);
  await db.run(`DELETE FROM admin_user WHERE user_id IN (${IDS.join(",")})`);
}

async function seed(db: Db) {
  await db.run("INSERT INTO admin_user (user_id, firstname, lastname, email, username, password, is_active) VALUES (880980, 'Tia', 'Trainer', 'trainer-a@parity.test', 'trainer-a@parity.test', 'x', 1)");
  await db.run("INSERT INTO admin_user (user_id, firstname, lastname, email, username, password, is_active) VALUES (880981, 'Tib', 'Trainer', 'trainer-b@parity.test', 'trainer-b@parity.test', 'x', 1)");
  await db.run("INSERT INTO admin_user (user_id, firstname, lastname, email, username, password, is_active) VALUES (880982, 'Plain', 'Staff', 'plain@parity.test', 'plain@parity.test', 'x', 1)");
  await db.run("INSERT INTO mmd_user_role_map (user_id, role_code, is_primary, created_at) VALUES (880980, 'trainer', 1, NOW()), (880981, 'trainer', 1, NOW()), (880982, 'admin', 1, NOW())");
  await db.run("INSERT INTO mmd_trainer_calendar_email (email, user_id) VALUES ('shared@parity.test', 880981)");
}

async function attempt(fn: () => Promise<unknown>) {
  try {
    return await fn();
  } catch (err: any) {
    return { error: `${err?.status ?? ""} ${err?.message ?? err}` };
  }
}

async function run(lib: "my" | "pg") {
  const m = lib === "my"
    ? { of: my.calendarEmailsOf, replace: my.replaceCalendarEmails }
    : { of: calendarEmailsOfPg, replace: replaceCalendarEmailsPg };
  const out: Record<string, unknown> = {};
  out["before"] = await m.of(880980);
  out["save a list"] = await attempt(() => m.replace(880980, "Alt2@parity.test, alt1@parity.test\nalt1@parity.test", ""));
  out["after save"] = await m.of(880980);
  out["stale original"] = await attempt(() => m.replace(880980, "alt3@parity.test", ""));
  out["own login is dropped"] = await attempt(() => m.replace(880980, "trainer-a@parity.test, alt1@parity.test", "alt1@parity.test\nalt2@parity.test"));
  out["login of another trainer"] = await attempt(() => m.replace(880980, "trainer-b@parity.test", "alt1@parity.test"));
  out["alias of another trainer"] = await attempt(() => m.replace(880980, "shared@parity.test", "alt1@parity.test"));
  out["non-trainer"] = await attempt(() => m.replace(880982, "alt9@parity.test", ""));
  out["invalid address"] = await attempt(() => m.replace(880980, "not-an-email", "alt1@parity.test"));
  out["after all"] = await m.of(880980);
  return out;
}

function firstDiff(a: any, b: any, path = ""): string | null {
  if (JSON.stringify(a) === JSON.stringify(b)) return null;
  if (a && b && typeof a === "object" && typeof b === "object") {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const d = firstDiff(a[k], b[k], `${path}.${k}`);
      if (d) return d;
    }
  }
  return `${path}: mysql=${JSON.stringify(a)} postgres=${JSON.stringify(b)}`;
}

async function main() {
  let failures = 0;
  let steps = 0;
  try {
    await clean(mysql);
    await clean(postgres);
    await seed(mysql);
    await seed(postgres);
    const mine = await run("my");
    const theirs = await run("pg");
    steps = Object.keys(mine).length;
    for (const key of Object.keys(mine)) {
      const d = firstDiff((mine as any)[key], (theirs as any)[key]);
      if (d) { failures++; console.log(`DIFF ${key}: ${d.slice(0, 400)}`); }
    }
    console.log(`compared ${steps} steps, ${failures} difference(s)`);
    console.log("postgres after all:", JSON.stringify(theirs["after all"]));
  } finally {
    await clean(mysql);
    await clean(postgres);
  }
  process.exit(failures ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(2); });
