// My Profile (own account only): change the signed-in user's first and last name, and change their own password.
// The password change asks for the current password first. Shared checks here; the SQL is in profile.ts (MySQL)
// and pg/profilePg.ts (PostgreSQL), picked in routeDb.ts.
import { q } from "./db.js";
import { hashPassword, verifyPassword } from "./passwords.js";
import { UserError } from "./users.js";

export const MIN_PASSWORD = 7;

export function checkName(firstname: string, lastname: string): { first: string; last: string } {
  const first = firstname.trim();
  const last = lastname.trim();
  if (!first || !last) throw new UserError(400, "First name and last name are required.");
  return { first, last };
}

export async function updateOwnName(userId: number, firstname: string, lastname: string): Promise<void> {
  if (!(userId > 0)) throw new UserError(401, "Sign in again.");
  const { first, last } = checkName(firstname, lastname);
  await q("UPDATE admin_user SET firstname = ?, lastname = ? WHERE user_id = ?", [first, last, userId]);
}

export async function changeOwnPassword(userId: number, current: string, next: string): Promise<void> {
  if (!(userId > 0)) throw new UserError(401, "Sign in again.");
  if (next.length < MIN_PASSWORD) throw new UserError(400, `Password must be at least ${MIN_PASSWORD} characters.`);
  const [row] = await q<{ password: string | null }>("SELECT password FROM admin_user WHERE user_id = ?", [userId]);
  if (!row || !(await verifyPassword(current, row.password))) throw new UserError(400, "The current password is not right.");
  await q("UPDATE admin_user SET password = ? WHERE user_id = ?", [await hashPassword(next), userId]);
}
