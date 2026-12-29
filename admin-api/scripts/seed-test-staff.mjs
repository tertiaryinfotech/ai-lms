// LOCAL ONLY. Adds a few fake staff accounts (@local.test) to the dev database so sign-in can be tested.
// Passwords are random and written to the file given as the first argument (outside the repo), never printed.
// Refuses to run against any database whose name does not contain "dev" or "test".
import { writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import mysql from "mysql2/promise";

const out = process.argv[2];
if (!out) throw new Error("usage: node --env-file=.env scripts/seed-test-staff.mjs <password-file>");
if (!/dev|test/.test(process.env.DB_NAME ?? "")) throw new Error(`refusing to seed database ${process.env.DB_NAME}`);

const accounts = [
  { email: "admin.single@local.test", firstname: "Ada", roles: ["admin"] },
  { email: "multi.role@local.test", firstname: "Mina", roles: ["admin", "trainer", "training_provider"] },
  { email: "learner.only@local.test", firstname: "Lee", roles: ["learner"] },
  { email: "inactive@local.test", firstname: "Ian", roles: ["admin"], active: 0 },
  { email: "no.role@local.test", firstname: "Nora", roles: [] },
  { email: "forced.change@local.test", firstname: "Fay", roles: ["admin"], forced: 1 },
];

const db = await mysql.createConnection({
  host: process.env.DB_HOST ?? "127.0.0.1", port: Number(process.env.DB_PORT ?? 3307),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
});

const lines = [];
for (const a of accounts) {
  const password = randomBytes(12).toString("base64url");
  const hash = await bcrypt.hash(password, 12);
  await db.query("DELETE FROM mmd_user_role_map WHERE user_id IN (SELECT user_id FROM admin_user WHERE email = ?)", [a.email]);
  await db.query("DELETE FROM admin_user WHERE email = ?", [a.email]);
  const [res] = await db.query(
    `INSERT INTO admin_user (firstname, lastname, email, username, password, created, lognum, reload_acl_flag, is_active, mmd_force_password_change)
     VALUES (?, 'Test', ?, ?, ?, NOW(), 0, 0, ?, ?)`,
    [a.firstname, a.email, a.email, hash, a.active ?? 1, a.forced ?? 0],
  );
  for (const role of a.roles) {
    await db.query("INSERT INTO mmd_user_role_map (user_id, role_code, is_primary, created_at) VALUES (?, ?, ?, NOW())",
      [res.insertId, role, role === a.roles[0] ? 1 : 0]);
  }
  lines.push(`${a.email}\t${password}\t[${a.roles.join(", ")}]`);
}
writeFileSync(out, lines.join("\n") + "\n");
await db.end();
console.log(`seeded ${accounts.length} test accounts; passwords written to ${out}`);
