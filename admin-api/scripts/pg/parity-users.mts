// Parity check for the Users read paths. Fixture staff, role rows, storefront learners and one order are written to
// the MySQL dev database and to the local PostgreSQL database; src/users.ts and src/pg/usersPg.ts are run on each
// and compared. Fixture IDs: admin_user 880101-880104, customers 880201-880202, order 880301. The customer EAV
// entity type (id 1) and its firstname / lastname attributes are added when missing and removed again.
//   node --env-file=.env --import tsx scripts/pg/parity-users.mts
import { q } from "../../src/db.js";
import { pq } from "../../src/pgdb.js";
import * as my from "../../src/users.js";
import * as pgm from "../../src/pg/usersPg.js";

type Db = { run: (sql: string, params?: unknown[]) => Promise<unknown>; rows: <T = any>(sql: string, params?: unknown[]) => Promise<T[]> };
const mysql: Db = { run: (s, p) => q(s, p), rows: (s, p) => q(s, p) };
const postgres: Db = { run: (s, p) => pq(s, p), rows: (s, p) => pq(s, p) };

const STAFF = [880101, 880102, 880103, 880104];
const CUSTOMERS = [880201, 880202];

async function clean(db: Db, addedAttrs: number[]) {
  await db.run(`DELETE FROM mmd_user_role_map WHERE user_id IN (${STAFF.join(",")})`);
  await db.run(`DELETE FROM admin_user WHERE user_id IN (${STAFF.join(",")})`);
  await db.run(`DELETE FROM sales_flat_order WHERE entity_id = 880301`);
  await db.run(`DELETE FROM customer_entity_varchar WHERE entity_id IN (${CUSTOMERS.join(",")})`);
  await db.run(`DELETE FROM customer_entity WHERE entity_id IN (${CUSTOMERS.join(",")})`);
  for (const id of addedAttrs) await db.run(`DELETE FROM eav_attribute WHERE attribute_id = ?`, [id]);
}

/** Customer EAV: the entity type and its firstname / lastname attributes, added only when missing. */
async function ensureCustomerEav(db: Db): Promise<number[]> {
  const added: number[] = [];
  const have = await db.rows<{ attribute_code: string }>(`SELECT attribute_code FROM eav_attribute WHERE entity_type_id = 1`);
  const codes = new Set(have.map((r) => r.attribute_code));
  for (const code of ["firstname", "lastname"]) {
    if (codes.has(code)) continue;
    await db.run(`INSERT INTO eav_attribute (entity_type_id, attribute_code, backend_type, frontend_input) VALUES (1, ?, 'varchar', 'text')`, [code]);
    const [row] = await db.rows<{ attribute_id: number }>(`SELECT attribute_id FROM eav_attribute WHERE entity_type_id = 1 AND attribute_code = ?`, [code]);
    added.push(Number(row.attribute_id));
  }
  return added;
}

async function seed(db: Db): Promise<number[]> {
  await clean(db, []);
  const attrs = await ensureCustomerEav(db);
  const attrId = async (code: string) =>
    Number((await db.rows<{ attribute_id: number }>(`SELECT attribute_id FROM eav_attribute WHERE entity_type_id = 1 AND attribute_code = ?`, [code]))[0].attribute_id);

  const staff: [number, string, string, string, number, string[]][] = [
    [880101, "Ada", "Admin", "ada@parity.test", 1, ["admin", "marketing"]],
    [880102, "tim", "Trainer", "tim@parity.test", 1, ["trainer"]],
    [880103, "Lee", "Learner", "lee@parity.test", 1, ["learner"]],
    [880104, "Zed", "Trainer", "zed@parity.test", 0, ["trainer"]],
  ];
  for (const [id, first, last, email, active, roles] of staff) {
    await db.run(
      `INSERT INTO admin_user (user_id, firstname, lastname, email, username, password, is_active, created)
       VALUES (?, ?, ?, ?, ?, 'x', ?, '2026-12-01 09:00:00')`,
      [id, first, last, email, email, active],
    );
    for (const role of roles) {
      await db.run(
        `INSERT INTO mmd_user_role_map (user_id, role_code, is_primary, created_at) VALUES (?, ?, 0, '2026-12-01 09:00:00')`,
        [id, role],
      );
    }
  }
  const customers: [number, string, string, string, number][] = [
    [880201, "Cara", "Customer", "cara@parity.test", 1],
    [880202, "Dev", "Inactive", "dev@parity.test", 0],
  ];
  for (const [id, first, last, email, active] of customers) {
    await db.run(
      `INSERT INTO customer_entity (entity_id, email, is_active, created_at, updated_at) VALUES (?, ?, ?, '2026-12-02 09:00:00', '2026-12-02 09:00:00')`,
      [id, email, active],
    );
    await db.run(`INSERT INTO customer_entity_varchar (entity_type_id, attribute_id, entity_id, value) VALUES (1, ?, ?, ?)`, [await attrId("firstname"), id, first]);
    await db.run(`INSERT INTO customer_entity_varchar (entity_type_id, attribute_id, entity_id, value) VALUES (1, ?, ?, ?)`, [await attrId("lastname"), id, last]);
  }
  await db.run(
    `INSERT INTO sales_flat_order (entity_id, increment_id, status, state, customer_id, customer_email, grand_total, created_at, updated_at)
     VALUES (880301, 'PARU0001', 'pending', 'new', 880201, 'cara@parity.test', 10, '2026-12-15 08:00:00', '2026-12-15 08:00:00')`,
  );
  return attrs;
}

async function main() {
  const addedMy = await seed(mysql);
  const addedPg = await seed(postgres);
  let failures = 0;
  try {
    const checks: [string, () => Promise<unknown>, () => Promise<unknown>][] = [
      ["admin view", () => my.listUsers("admin", { q: "parity" }), () => pgm.listUsers("admin", { q: "parity" })],
      ["trainer view", () => my.listUsers("trainer", { q: "parity" }), () => pgm.listUsers("trainer", { q: "parity" })],
      ["trainer view, active only", () => my.listUsers("trainer", { q: "parity", status: "1" }), () => pgm.listUsers("trainer", { q: "parity", status: "1" })],
      ["trainer view, inactive only", () => my.listUsers("trainer", { q: "parity", status: "0" }), () => pgm.listUsers("trainer", { q: "parity", status: "0" })],
      ["learner view", () => my.listUsers("learner", { q: "parity" }), () => pgm.listUsers("learner", { q: "parity" })],
      ["learner view, search by name", () => my.listUsers("learner", { q: "CARA" }), () => pgm.listUsers("learner", { q: "CARA" })],
      ["admin view, page 9 (clamped)", () => my.listUsers("admin", { q: "parity", page: 9 }), () => pgm.listUsers("admin", { q: "parity", page: 9 })],
    ];
    // The MySQL dev database also holds the seeded @local.test staff, so its KPI counts are not the fixture's.
    // The KPIs are compared on PostgreSQL, which holds only the fixture, against the fixture arithmetic below.
    const rowsOnly = (list: any) => { const { kpis, ...rest } = list; return rest; };
    for (const [label, mine, theirs] of checks) {
      const a = JSON.stringify(rowsOnly(await mine()));
      const b = JSON.stringify(rowsOnly(await theirs()));
      if (a !== b) {
        failures++;
        console.log(`DIFF ${label}\n  mysql:    ${a.slice(0, 400)}\n  postgres: ${b.slice(0, 400)}`);
      } else {
        console.log(`same ${label}: ${a.slice(0, 120)}`);
      }
    }
    const kpi = (await pgm.listUsers("trainer", { q: "parity" })).kpis;
    const expected = { total: 2, active: 1, inactive: 1 };
    if (JSON.stringify(kpi) !== JSON.stringify(expected)) {
      failures++;
      console.log(`DIFF postgres trainer KPIs ${JSON.stringify(kpi)} expected ${JSON.stringify(expected)}`);
    } else {
      console.log(`postgres trainer KPIs match the fixture: ${JSON.stringify(kpi)}`);
    }
    for (const id of [880101, 880103, 880104, 999999]) {
      const a = JSON.stringify(await my.staffDetail(id));
      const b = JSON.stringify(await pgm.staffDetail(id));
      if (a !== b) {
        failures++;
        console.log(`DIFF staff ${id}\n  mysql:    ${a.slice(0, 300)}\n  postgres: ${b.slice(0, 300)}`);
      } else {
        console.log(`same staff ${id}: ${a.slice(0, 100)}`);
      }
    }
  } finally {
    await clean(mysql, addedMy);
    await clean(postgres, addedPg);
  }
  console.log(failures ? `${failures} difference(s)` : "parity OK");
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
