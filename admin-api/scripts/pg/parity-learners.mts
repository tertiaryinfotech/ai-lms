// Parity check: learner accounts. The staff-created learner (src/learners.ts, MySQL) and its PostgreSQL port
// (src/pg/learnersPg.ts) run against the same fixture in the MySQL dev database and the local PostgreSQL database;
// the learner group list (src/learnerGroups.ts / src/pg/learnerGroupsPg.ts) runs on two fixture groups PARG Alpha and PARG Beta.
// The customer EAV type and its three attributes are added when missing (as learners.test.ts does) and removed after.
// Customer, admin and role IDs are assigned by each database, so they are not compared. Mail goes to the local catcher.
//   node --env-file=.env --import tsx scripts/pg/parity-learners.mts
import { pool, q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import * as my from "../../src/learners.js";
import * as myGroups from "../../src/learnerGroups.js";
import * as pgm from "../../src/pg/learnersPg.js";
import * as pgGroups from "../../src/pg/learnerGroupsPg.js";

type Db = { name: string; run: <T = any>(sql: string, params?: unknown[]) => Promise<T[]> };
const mysql: Db = { name: "mysql", run: (sql, params) => q(sql, params) };
const postgres: Db = { name: "postgres", run: (sql, params) => pq(sql, params) };

const EMAILS = ["parity-ann@parity.test", "parity-ann-2@parity.test"];
const GROUPS = [9990, 9991];
const added = new Map<string, { typeId: number | null; attrIds: number[] }>();

async function clean(db: Db) {
  const emails = EMAILS;
  const marks = emails.map(() => "?").join(",");
  const ids = (await db.run<{ entity_id: number }>(`SELECT entity_id FROM customer_entity WHERE email IN (${marks})`, emails)).map((r) => r.entity_id);
  const users = (await db.run<{ user_id: number }>(`SELECT user_id FROM admin_user WHERE email IN (${marks})`, emails)).map((r) => r.user_id);
  if (ids.length) {
    await db.run(`DELETE FROM customer_entity_varchar WHERE entity_id IN (${ids.map(() => "?").join(",")})`, ids);
    await db.run(`DELETE FROM customer_entity WHERE entity_id IN (${ids.map(() => "?").join(",")})`, ids);
  }
  if (users.length) {
    await db.run(`DELETE FROM mmd_user_role_map WHERE user_id IN (${users.map(() => "?").join(",")})`, users);
    await db.run(`DELETE FROM admin_user WHERE user_id IN (${users.map(() => "?").join(",")})`, users);
  }
  await db.run("DELETE FROM customer_group WHERE customer_group_code LIKE 'PARG%'");
}

/** Inserts one row and returns its new ID (RETURNING on PostgreSQL, insertId on MySQL). */
async function insertId(db: Db, sql: string, params: unknown[], idCol: string): Promise<number> {
  if (db.name === "postgres") return Number((await pq<{ id: number }>(`${sql} RETURNING ${idCol} AS id`, params))[0].id);
  const [res] = await pool.query<any>(sql, params);
  return Number(res.insertId);
}

/** Adds the customer EAV type and attributes when this database lacks them; remembers what it added. */
async function ensureCustomerEav(db: Db) {
  const types = await db.run<{ entity_type_id: number }>("SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'customer'");
  const note = { typeId: null as number | null, attrIds: [] as number[] };
  let typeId = types[0] ? Number(types[0].entity_type_id) : null;
  if (!typeId) {
    typeId = await insertId(db,
      "INSERT INTO eav_entity_type (entity_type_code, entity_model, attribute_model, entity_table, increment_model, entity_attribute_collection) VALUES ('customer', 'customer/customer', 'customer/attribute', 'customer/entity', 'eav/entity_increment_numeric', 'customer/attribute_collection')",
      [], "entity_type_id");
    note.typeId = typeId;
  }
  for (const code of ["firstname", "lastname", "password_hash"]) {
    const have = await db.run("SELECT attribute_id FROM eav_attribute WHERE entity_type_id = ? AND attribute_code = ?", [typeId, code]);
    if (!have.length) {
      note.attrIds.push(await insertId(db,
        "INSERT INTO eav_attribute (entity_type_id, attribute_code, backend_type, frontend_input) VALUES (?, ?, 'varchar', 'text')",
        [typeId, code], "attribute_id"));
    }
  }
  added.set(db.name, note);
}

async function cleanEav(db: Db) {
  const note = added.get(db.name);
  if (!note) return;
  for (const id of note.attrIds) await db.run("DELETE FROM eav_attribute WHERE attribute_id = ?", [id]);
  if (note.typeId) await db.run("DELETE FROM eav_entity_type WHERE entity_type_id = ?", [note.typeId]);
}

async function seedGroups(db: Db) {
  await db.run("INSERT INTO customer_group (customer_group_id, customer_group_code, tax_class_id) VALUES (?, 'PARG Alpha', 3)", [GROUPS[0]]);
  await db.run("INSERT INTO customer_group (customer_group_id, customer_group_code, tax_class_id) VALUES (?, 'PARG Beta', 3)", [GROUPS[1]]);
}

/** Customer, names, password form and shadow account of the fixture emails, without the DB-assigned IDs. */
async function snapshotRows(db: Db) {
  const marks = EMAILS.map(() => "?").join(",");
  const customers = await db.run(
    `SELECT email, website_id, group_id, store_id, is_active FROM customer_entity WHERE email IN (${marks}) ORDER BY email`, EMAILS);
  const names = await db.run(
    `SELECT c.email, a.attribute_code, v.value FROM customer_entity_varchar v
       JOIN customer_entity c ON c.entity_id = v.entity_id
       JOIN eav_attribute a ON a.attribute_id = v.attribute_id
      WHERE c.email IN (${marks}) ORDER BY c.email, a.attribute_code`, EMAILS);
  const hashOk = names.filter((n: any) => n.attribute_code === "password_hash").map((n: any) => ({ email: n.email, bcrypt: String(n.value).startsWith("$2") }));
  const plain = names.filter((n: any) => n.attribute_code !== "password_hash").map((n: any) => ({ email: n.email, attribute: n.attribute_code, value: n.value }));
  const admins = await db.run(
    `SELECT user_id, email, username, firstname, lastname, is_active, lognum FROM admin_user WHERE email IN (${marks}) ORDER BY email`, EMAILS);
  const roles = await db.run(
    `SELECT u.email, r.role_code, r.is_primary FROM mmd_user_role_map r JOIN admin_user u ON u.user_id = r.user_id
      WHERE u.email IN (${marks}) ORDER BY u.email`, EMAILS);
  const acl = await db.run(
    `SELECT COUNT(*) AS n FROM admin_role r JOIN admin_user u ON u.user_id = r.user_id WHERE r.role_type = 'U' AND u.email IN (${marks})`, EMAILS);
  return {
    customers: customers.map((c: any) => ({ ...c, is_active: Number(c.is_active) })),
    names: plain,
    passwordIsBcrypt: hashOk,
    admins: admins.map((a: any) => ({ ...a, user_id: "ID", is_active: Number(a.is_active), lognum: Number(a.lognum) })),
    roles: roles.map((r: any) => ({ ...r, is_primary: Number(r.is_primary) })),
    aclRows: Number(acl[0]?.n ?? 0),
  };
}

const scrubId = (s: string) => s.replace(/\b\d{6}\b/g, "N");

async function attempt<T>(fn: () => Promise<T>): Promise<unknown> {
  try {
    return await fn();
  } catch (err: any) {
    return { error: `${err?.status ?? ""} ${scrubId(String(err?.message ?? err))}` };
  }
}

async function runAll(lib: "my" | "pg", db: Db) {
  const listGroups = lib === "my" ? myGroups.listLearnerGroups : pgGroups.listLearnerGroupsPg;
  const create = lib === "my" ? my.createLearner : pgm.createLearnerPg;
  const out: Record<string, unknown> = {};
  out["groups filtered"] = await listGroups({ q: "PARG" });
  out["create a learner"] = await attempt(() => create({ firstname: " Ann ", lastname: "Tan  Mei", email: "Parity-Ann@Parity.test" }).then(() => "created"));
  out["refuse the same email"] = await attempt(() => create({ firstname: "Ann", lastname: "Tan", email: EMAILS[0].toUpperCase() }));
  out["refuse a bad email"] = await attempt(() => create({ firstname: "Ann", lastname: "Tan", email: "nope" }));
  out["refuse a long name"] = await attempt(() => create({ firstname: "x".repeat(33), lastname: "Tan", email: EMAILS[1] }));
  out["rows after"] = await snapshotRows(db);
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
  for (const db of [mysql, postgres]) {
    await clean(db);
    await clean(db);
    await cleanEav(db);
    await ensureCustomerEav(db);
    await seedGroups(db);
  }
  try {
    const mine = await runAll("my", mysql);
    const theirs = await runAll("pg", postgres);
    for (const key of Object.keys(mine)) {
      const d = firstDiff(mine[key], theirs[key]);
      if (d) {
        failures++;
        console.log(`DIFF ${key}: ${d.slice(0, 400)}`);
      }
    }
    console.log(`compared ${Object.keys(mine).length} steps, ${failures} difference(s)`);
    console.log("postgres rows:", JSON.stringify(theirs["rows after"]));
  } finally {
    for (const db of [mysql, postgres]) {
      await clean(db);
      await cleanEav(db);
    }
  }
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
