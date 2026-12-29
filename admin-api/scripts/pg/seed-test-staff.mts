// Seeds the local PostgreSQL DEV database with the test accounts that the test suite signs in as.
// Usage: TEST_STAFF_FILE=<tab-separated file: email, password, [roles]> node --env-file=.env --import tsx scripts/pg/seed-test-staff.mts
// Never run against a hosted database. Idempotent: an existing email is kept, and its state is set to the seed's state
// (inactive / forced password change), so the auth tests see the same accounts as on MySQL. Passwords are never printed.
import { readFileSync } from "node:fs";
import bcrypt from "bcryptjs";
import { pq, pgPool } from "../../src/pgdb.js";
import { createStaff } from "../../src/pg/usersWritesPg.js";

if (process.env.PG_URL) throw new Error("refusing to seed a hosted database (PG_URL is set)");
const file = process.env.TEST_STAFF_FILE ?? "";
const rows = readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => l.split("\t"));
for (const [email, password, rolesText] of rows) {
  const roles = rolesText.replace(/[\[\]\s]/g, "").split(",").filter(Boolean);
  const isActive = !email.startsWith("inactive");
  const forceChange = email.startsWith("forced.change");
  let [exists] = await pq<{ user_id: number }>("SELECT user_id FROM admin_user WHERE email = ?", [email]);
  if (!exists) {
    if (roles.length === 0 || (roles.length === 1 && roles[0] === "learner")) {
      // not a staff role: a learner's shadow account, or an account with no role at all (both refused at sign-in)
      const [first, ...rest] = email.split("@")[0].split(".");
      [exists] = await pq<{ user_id: number }>(
        "INSERT INTO admin_user (username, email, firstname, lastname, password, is_active, created) VALUES (?, ?, ?, ?, ?, 1, CURRENT_TIMESTAMP) RETURNING user_id",
        [email, email, first[0].toUpperCase() + first.slice(1), rest.join(" ") || "Test", await bcrypt.hash(password, 10)]);
      if (roles.length === 1) await pq("INSERT INTO mmd_user_role_map (user_id, role_code, is_primary, created_at) VALUES (?, 'learner', 1, CURRENT_TIMESTAMP)", [exists.user_id]);
    } else {
      // a training provider is the only actor allowed to create a training-provider account
      const actor = roles.includes("training_provider") ? "training_provider" : "admin";
      try {
        const id = await createStaff(actor, { firstname: "Test", lastname: email.split("@")[0], email, password, is_active: true, roles });
        exists = { user_id: id };
      } catch (e) { console.log("skipped", email, (e as Error).message); continue; }
    }
    console.log("created", email);
  } else {
    console.log("exists", email);
  }
  await pq("UPDATE admin_user SET is_active = ?, mmd_force_password_change = ? WHERE email = ?", [isActive ? 1 : 0, forceChange ? 1 : 0, email]);
}
await pgPool.end();
