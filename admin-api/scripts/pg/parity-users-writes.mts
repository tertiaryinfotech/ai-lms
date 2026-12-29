// Parity check for the Users writes. The same sequence of create / update / toggle / delete calls runs against the
// MySQL module (src/users.ts) and the PostgreSQL module (src/pg/usersWritesPg.ts), and the transcript of results and
// the resulting rows (roles, Magento ACL row) must match. Users are named parity-w*@parity.test and are removed
// from both databases before and after the run.
//   node --env-file=.env --import tsx scripts/pg/parity-users-writes.mts
import { q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import * as my from "../../src/users.js";
import * as pgm from "../../src/pg/usersWritesPg.js";
import * as pgRead from "../../src/pg/usersPg.js";

type Db = { name: string; run: (sql: string, params?: unknown[]) => Promise<unknown>; rows: <T = any>(sql: string, params?: unknown[]) => Promise<T[]> };
const mysql: Db = { name: "mysql", run: (s, p) => q(s, p), rows: (s, p) => q(s, p) };
const postgres: Db = { name: "postgres", run: (s, p) => pq(s, p), rows: (s, p) => pq(s, p) };

const LIKE = "parity-w%@parity.test";

async function clean(db: Db) {
  const ids = await db.rows<{ user_id: number }>(`SELECT user_id FROM admin_user WHERE email LIKE ?`, [LIKE]);
  for (const { user_id: id } of ids) {
    await db.run(`DELETE FROM mmd_user_role_map WHERE user_id = ?`, [id]);
    await db.run(`DELETE FROM admin_role WHERE user_id = ? AND role_type = 'U'`, [id]);
    await db.run(`DELETE FROM admin_user WHERE user_id = ?`, [id]);
  }
}

// The Magento ACL groups the role mapping points at. Added when missing (the dev copy has none) and removed after.
const GROUPS = ["Learner", "Trainer", "Developer", "Marketing", "Admin", "Super Admin", "Administrators"];

async function ensureGroups(db: Db): Promise<number[]> {
  const added: number[] = [];
  for (const name of GROUPS) {
    const have = await db.rows<{ role_id: number }>(`SELECT role_id FROM admin_role WHERE role_name = ? AND role_type = 'G' LIMIT 1`, [name]);
    if (have[0]) continue;
    await db.run(`INSERT INTO admin_role (parent_id, tree_level, sort_order, role_type, user_id, role_name) VALUES (0, 1, 0, 'G', 0, ?)`, [name]);
    const [row] = await db.rows<{ role_id: number }>(`SELECT role_id FROM admin_role WHERE role_name = ? AND role_type = 'G' ORDER BY role_id DESC LIMIT 1`, [name]);
    added.push(Number(row.role_id));
  }
  return added;
}

/** The observable state of a user: detail fields, roles, and the ACL row's group name (or none). */
async function observe(db: Db, id: number | null) {
  if (id === null) return null;
  const detail = await (db.name === "mysql" ? my.staffDetail(id) : pgRead.staffDetail(id));
  const acl = await db.rows<{ group_name: string | null }>(
    `SELECT g.role_name AS group_name FROM admin_role u LEFT JOIN admin_role g ON g.role_id = u.parent_id
      WHERE u.user_id = ? AND u.role_type = 'U'`,
    [id],
  );
  return { ...detail, id: "ID", acl: acl.map((r) => r.group_name) };
}

type Step = { label: string; run: (lib: "mysql" | "pg") => Promise<{ id?: number; result?: unknown }> };

const ACTOR = 999998;
const failure = (err: unknown) => {
  const e = err as { status?: number; message?: string };
  return { error: e.status ?? "crash", message: e.message ?? String(err) };
};

const steps: Step[] = [
  {
    label: "create with two roles",
    run: async (lib) => {
      const input = { firstname: "Nia", lastname: "New", email: "parity-w1@parity.test", password: "longpass1", roles: ["trainer", "marketing"] };
      const id = lib === "mysql" ? await my.createStaff("admin", input) : await pgm.createStaff("admin", input);
      return { id, result: "created" };
    },
  },
  {
    label: "create duplicate email (409)",
    run: async (lib) => {
      const input = { firstname: "Dup", lastname: "Two", email: "PARITY-W1@parity.test", password: "longpass1", roles: ["trainer"] };
      try { return { result: lib === "mysql" ? await my.createStaff("admin", input) : await pgm.createStaff("admin", input) }; }
      catch (err) { return { result: failure(err) }; }
    },
  },
  {
    label: "create a training provider as admin (403)",
    run: async (lib) => {
      const input = { firstname: "Tp", lastname: "Try", email: "parity-w2@parity.test", password: "longpass1", roles: ["training_provider"] };
      try { return { result: lib === "mysql" ? await my.createStaff("admin", input) : await pgm.createStaff("admin", input) }; }
      catch (err) { return { result: failure(err) }; }
    },
  },
  {
    label: "create with a short password (400)",
    run: async (lib) => {
      const input = { firstname: "Sh", lastname: "Ort", email: "parity-w3@parity.test", password: "abc", roles: ["trainer"] };
      try { return { result: lib === "mysql" ? await my.createStaff("admin", input) : await pgm.createStaff("admin", input) }; }
      catch (err) { return { result: failure(err) }; }
    },
  },
  {
    label: "create a second user for the email clash",
    run: async (lib) => {
      const input = { firstname: "Ola", lastname: "Other", email: "parity-w9@parity.test", password: "longpass1", roles: ["developer"] };
      const id = lib === "mysql" ? await my.createStaff("admin", input) : await pgm.createStaff("admin", input);
      return { id, result: "created" };
    },
  },
  {
    label: "update: rename, change roles to admin only",
    run: async (lib) => {
      const id = await findId(lib, "parity-w1@parity.test");
      const input = { firstname: "Nia", lastname: "Renamed", roles: ["admin"] };
      if (lib === "mysql") await my.updateStaff("admin", ACTOR, id, input); else await pgm.updateStaff("admin", ACTOR, id, input);
      return { result: "updated" };
    },
  },
  {
    label: "update: unknown role (400)",
    run: async (lib) => {
      const id = await findId(lib, "parity-w1@parity.test");
      try {
        if (lib === "mysql") await my.updateStaff("admin", ACTOR, id, { roles: ["nope"] }); else await pgm.updateStaff("admin", ACTOR, id, { roles: ["nope"] });
        return { result: "updated" };
      } catch (err) { return { result: failure(err) }; }
    },
  },
  {
    label: "update: change email to one in use (409)",
    run: async (lib) => {
      const id = await findId(lib, "parity-w1@parity.test");
      try {
        if (lib === "mysql") await my.updateStaff("admin", ACTOR, id, { email: "PARITY-W9@parity.test" });
        else await pgm.updateStaff("admin", ACTOR, id, { email: "PARITY-W9@parity.test" });
        return { result: "updated" };
      } catch (err) { return { result: failure(err) }; }
    },
  },
  {
    label: "update: password only, unchanged roles",
    run: async (lib) => {
      const id = await findId(lib, "parity-w1@parity.test");
      if (lib === "mysql") await my.updateStaff("admin", ACTOR, id, { password: "newpass123" });
      else await pgm.updateStaff("admin", ACTOR, id, { password: "newpass123" });
      return { result: "updated" };
    },
  },
  {
    label: "toggle off, then on",
    run: async (lib) => {
      const id = await findId(lib, "parity-w1@parity.test");
      const off = lib === "mysql" ? await my.toggleStaff("admin", ACTOR, id) : await pgm.toggleStaff("admin", ACTOR, id);
      const on = lib === "mysql" ? await my.toggleStaff("admin", ACTOR, id) : await pgm.toggleStaff("admin", ACTOR, id);
      return { result: { off, on } };
    },
  },
  {
    label: "toggle a user that does not exist (404)",
    run: async (lib) => {
      try { return { result: lib === "mysql" ? await my.toggleStaff("admin", ACTOR, 999999) : await pgm.toggleStaff("admin", ACTOR, 999999) }; }
      catch (err) { return { result: failure(err) }; }
    },
  },
  {
    label: "delete",
    run: async (lib) => {
      const id = await findId(lib, "parity-w1@parity.test");
      if (lib === "mysql") await my.deleteStaff("admin", ACTOR, id); else await pgm.deleteStaff("admin", ACTOR, id);
      return { result: "deleted" };
    },
  },
];

async function findId(lib: "mysql" | "pg", email: string): Promise<number> {
  const db = lib === "mysql" ? mysql : postgres;
  const [row] = await db.rows<{ user_id: number }>(`SELECT user_id FROM admin_user WHERE email = ?`, [email]);
  return Number(row.user_id);
}

async function transcript(lib: "mysql" | "pg") {
  const db = lib === "mysql" ? mysql : postgres;
  const out: unknown[] = [];
  for (const step of steps) {
    let r;
    r = await step.run(lib);
    const after = r.id !== undefined ? await observe(db, r.id) : await observe(db, await findIdMaybe(db, "parity-w1@parity.test"));
    const other = await observe(db, await findIdMaybe(db, "parity-w9@parity.test"));
    out.push({ step: step.label, result: r.result ?? (r.id !== undefined ? "id-returned" : null), state: after, other });
  }
  return out;
}

async function findIdMaybe(db: Db, emailLike: string): Promise<number | null> {
  const [row] = await db.rows<{ user_id: number }>(`SELECT user_id FROM admin_user WHERE email = ?`, [emailLike]);
  return row ? Number(row.user_id) : null;
}

async function main() {
  await clean(mysql);
  await clean(postgres);
  const groupsMy = await ensureGroups(mysql);
  const groupsPg = await ensureGroups(postgres);
  let failures = 0;
  try {
    const a = await transcript("mysql");
    await clean(mysql);
    const b = await transcript("pg");
    for (let i = 0; i < steps.length; i++) {
      const x = JSON.stringify(a[i]);
      const y = JSON.stringify(b[i]);
      if (x !== y) {
        failures++;
        console.log(`DIFF ${steps[i].label}\n  mysql:    ${x.slice(0, 400)}\n  postgres: ${y.slice(0, 400)}`);
      } else {
        console.log(`same ${steps[i].label}: acl=${JSON.stringify((a[i] as any).state?.acl)} roles=${JSON.stringify((a[i] as any).state?.roles)}`);
      }
    }
  } finally {
    await clean(mysql);
    await clean(postgres);
    for (const id of groupsMy) await mysql.run(`DELETE FROM admin_role WHERE role_id = ?`, [id]);
    for (const id of groupsPg) await postgres.run(`DELETE FROM admin_role WHERE role_id = ?`, [id]);
  }
  console.log(failures ? `${failures} difference(s)` : "parity OK");
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
