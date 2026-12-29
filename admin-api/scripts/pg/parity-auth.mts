// Parity check: staff sign-in (src/auth.ts) through the MySQL store and the PostgreSQL store (src/authData.ts).
// The same sign-in logic runs twice, once per store, against the same fixture accounts (IDs 880995-880999) in the
// MySQL dev database and the local PostgreSQL database. Emails differ per database (-my / -pg) so the in-memory
// lockout does not carry over. Fixture rows are removed before and after the run.
//   node --env-file=.env --import tsx scripts/pg/parity-auth.mts
import { q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import { hashPassword } from "../../src/passwords.js";
import { signInWithPassword, describeSession, useAuthStore } from "../../src/auth.js";
import { mysqlAuthStore } from "../../src/authData.js";
import { pgAuthStore } from "../../src/authData.js";

type Db = { name: "my" | "pg"; run: <T = any>(sql: string, params?: unknown[]) => Promise<T[]> };
const mysql: Db = { name: "my", run: (sql, params) => q(sql, params) };
const postgres: Db = { name: "pg", run: (sql, params) => pq(sql, params) };

const PASSWORD = "Parity-Pass-2026!";
const IDS = [880995, 880996, 880997, 880998, 880999];
const accounts = [
  { id: 880995, base: "one", roles: ["admin"], active: 1, force: 0 },
  { id: 880996, base: "two", roles: ["admin", "marketing"], active: 1, force: 0 },
  { id: 880997, base: "off", roles: ["admin"], active: 0, force: 0 },
  { id: 880998, base: "norole", roles: [], active: 1, force: 0 },
  { id: 880999, base: "force", roles: ["admin"], active: 1, force: 1 },
];
const emailOf = (base: string, db: Db) => `parity-auth-${base}-${db.name}@parity.test`;

async function clean(db: Db) {
  await db.run(`DELETE FROM mmd_user_role_map WHERE user_id IN (${IDS.map(() => "?").join(",")})`, IDS);
  await db.run(`DELETE FROM admin_user WHERE user_id IN (${IDS.map(() => "?").join(",")})`, IDS);
}

async function seed(db: Db) {
  await clean(db);
  const hash = await hashPassword(PASSWORD);
  for (const a of accounts) {
    await db.run(
      "INSERT INTO admin_user (user_id, firstname, lastname, email, username, password, is_active, mmd_force_password_change) VALUES (?, 'Parity', ?, ?, ?, ?, ?, ?)",
      [a.id, a.base, emailOf(a.base, db), emailOf(a.base, db), hash, a.active, a.force]);
    for (const [i, role] of a.roles.entries()) {
      await db.run("INSERT INTO mmd_user_role_map (user_id, role_code, is_primary, created_at) VALUES (?, ?, ?, NOW())", [a.id, role, i === 0 ? 1 : 0]);
    }
  }
}

function strip(outcome: any) {
  return outcome.ok ? { ok: true } : outcome;
}

async function run(db: Db) {
  useAuthStore(db.name === "my" ? mysqlAuthStore : pgAuthStore);
  const out: Record<string, unknown> = {};
  out["one role, right password"] = strip(await signInWithPassword(emailOf("one", db), PASSWORD));
  out["two roles, right password"] = strip(await signInWithPassword(emailOf("two", db), PASSWORD.toUpperCase().replace(PASSWORD.toUpperCase(), PASSWORD)));
  out["inactive account"] = strip(await signInWithPassword(emailOf("off", db), PASSWORD));
  out["no role"] = strip(await signInWithPassword(emailOf("norole", db), PASSWORD));
  out["forced change"] = strip(await signInWithPassword(emailOf("force", db), PASSWORD));
  out["wrong password"] = strip(await signInWithPassword(emailOf("one", db), "nope"));
  out["unknown email"] = strip(await signInWithPassword(`ghost-${db.name}@parity.test`, PASSWORD));
  out["email case"] = strip(await signInWithPassword(emailOf("one", db).toUpperCase(), PASSWORD));
  for (let i = 0; i < 10; i++) await signInWithPassword(emailOf("two", db), "wrong");
  out["locked after ten misses"] = strip(await signInWithPassword(emailOf("two", db), PASSWORD));
  const session = (userId: number, forced = false) => ({ userId, activeRole: null, forcePasswordChange: forced, expires: 0 }) as any;
  const noEmail = (d: any) => ({ ...d, user: d.user ? { ...d.user, email: "EMAIL" } : null });
  out["describe two roles"] = noEmail(await describeSession(session(880996)));
  out["describe forced"] = noEmail(await describeSession(session(880999, true)));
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
  await clean(mysql);
  await clean(postgres);
  await seed(mysql);
  await seed(postgres);
  let failures = 0;
  try {
    const mine = await run(mysql);
    const theirs = await run(postgres);
    for (const key of Object.keys(mine)) {
      const d = firstDiff(mine[key], theirs[key]);
      if (d) { failures++; console.log(`DIFF ${key}: ${d.slice(0, 400)}`); }
    }
    console.log(`compared ${Object.keys(mine).length} steps, ${failures} difference(s)`);
    console.log("postgres results:", JSON.stringify(theirs));
  } finally {
    useAuthStore(mysqlAuthStore);
    await clean(mysql);
    await clean(postgres);
  }
  process.exit(failures ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(2); });
