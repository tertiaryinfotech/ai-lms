// Staff-created learner accounts against the local dev database. The dev copy has no storefront customer metadata,
// so this test adds the customer entity type and its three attributes when they are missing, and removes them after.
// Mail goes to the local Mailpit catcher only. Removes every row it creates.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { UserError } from "../src/users.js";
import { listUsers, createLearner } from "../src/routeDb.js";
import { closeDb, query, runQuery } from "./support/dialect.js";

const EMAIL = "staff.made.learner@learner.test";
let addedType = false;
let addedAttrs: number[] = [];

before(async () => {
  const types = await query<{ entity_type_id: number }>("SELECT entity_type_id FROM eav_entity_type WHERE entity_type_code = 'customer'");
  if (!types.length) {
    const [res] = await runQuery(
      "INSERT INTO eav_entity_type (entity_type_code, entity_model, attribute_model, entity_table, increment_model, entity_attribute_collection) VALUES ('customer', 'customer/customer', 'customer/attribute', 'customer/entity', 'eav/entity_increment_numeric', 'customer/attribute_collection')");
    addedType = true;
    const typeId = Number(res.insertId);
    for (const code of ["firstname", "lastname", "password_hash"]) {
      const [a] = await runQuery(
        "INSERT INTO eav_attribute (entity_type_id, attribute_code, backend_type, frontend_input) VALUES (?, ?, 'varchar', 'text')", [typeId, code]);
      addedAttrs.push(Number(a.insertId));
    }
  }
});

after(async () => {
  const rows = await query<{ entity_id: number }>("SELECT entity_id FROM customer_entity WHERE email = ?", [EMAIL]);
  for (const { entity_id: id } of rows) {
    await query("DELETE FROM customer_entity_varchar WHERE entity_id = ?", [id]);
    await query("DELETE FROM customer_entity WHERE entity_id = ?", [id]);
  }
  const users = await query<{ user_id: number }>("SELECT user_id FROM admin_user WHERE email = ?", [EMAIL]);
  for (const { user_id: id } of users) {
    await query("DELETE FROM admin_role WHERE user_id = ? AND role_type = 'U'", [id]);
    await query("DELETE FROM mmd_user_role_map WHERE user_id = ?", [id]);
    await query("DELETE FROM admin_user WHERE user_id = ?", [id]);
  }
  for (const id of addedAttrs) await query("DELETE FROM eav_attribute WHERE attribute_id = ?", [id]);
  if (addedType) await query("DELETE FROM eav_entity_type WHERE entity_type_code = 'customer'");
  await closeDb();
});

async function expectUserError(p: Promise<unknown>, status: number, message: string) {
  await assert.rejects(p, (err: unknown) => {
    assert.ok(err instanceof UserError, `expected UserError, got ${String(err)}`);
    assert.equal(err.status, status);
    assert.equal(err.message, message);
    return true;
  });
}

test("a name or email is required", async () => {
  await expectUserError(createLearner({ firstname: "", lastname: "Tan", email: EMAIL }), 400, "Email, first name and last name are required.");
  await expectUserError(createLearner({ firstname: "Ann", lastname: "Tan", email: "nope" }), 400, "Invalid email address.");
});

test("a learner gets a customer, an inactive learner-role admin shadow, and shows on the learner list", async () => {
  const id = await createLearner({ firstname: " Ann ", lastname: "Tan  Mei", email: EMAIL.toUpperCase() });
  assert.ok(id > 0);

  const [cust] = await query<{ email: string; is_active: number }>("SELECT email, is_active FROM customer_entity WHERE entity_id = ?", [id]);
  assert.equal(cust.email, EMAIL);
  assert.equal(cust.is_active, 1);

  const names = await query<{ value: string }>(
    "SELECT v.value FROM customer_entity_varchar v JOIN eav_attribute a ON a.attribute_id = v.attribute_id WHERE v.entity_id = ? AND a.attribute_code IN ('firstname', 'lastname') ORDER BY a.attribute_code",
    [id]);
  assert.deepEqual(names.map((n) => n.value), ["Ann", "Tan Mei"]); // ordered by attribute code: firstname, lastname

  const [shadow] = await query<{ user_id: number; is_active: number }>("SELECT user_id, is_active FROM admin_user WHERE email = ?", [EMAIL]);
  assert.equal(shadow.is_active, 0);
  const roles = await query<{ role_code: string }>("SELECT role_code FROM mmd_user_role_map WHERE user_id = ?", [shadow.user_id]);
  assert.deepEqual(roles.map((r) => r.role_code), ["learner"]);

  const list = await listUsers("learner", { q: EMAIL });
  assert.equal(list.rows.length, 1);
  assert.equal(list.rows[0].email, EMAIL);
});

test("the same email twice is refused", async () => {
  await expectUserError(
    createLearner({ firstname: "Ann", lastname: "Tan", email: EMAIL }),
    409, "A learner with that email already exists.");
});
