// PostgreSQL twin of src/profile.ts (My Profile: own name and own password).
import { pq } from "../pgdb.js";
import { hashPassword, verifyPassword } from "../passwords.js";
import { UserError } from "../users.js";
import { MIN_PASSWORD, checkName } from "../profile.js";

export async function updateOwnNamePg(userId: number, firstname: string, lastname: string): Promise<void> {
  if (!(userId > 0)) throw new UserError(401, "Sign in again.");
  const { first, last } = checkName(firstname, lastname);
  await pq("UPDATE admin_user SET firstname = ?, lastname = ? WHERE user_id = ?", [first, last, userId]);
}

export async function changeOwnPasswordPg(userId: number, current: string, next: string): Promise<void> {
  if (!(userId > 0)) throw new UserError(401, "Sign in again.");
  if (next.length < MIN_PASSWORD) throw new UserError(400, `Password must be at least ${MIN_PASSWORD} characters.`);
  const [row] = await pq<{ password: string | null }>("SELECT password FROM admin_user WHERE user_id = ?", [userId]);
  if (!row || !(await verifyPassword(current, row.password))) throw new UserError(400, "The current password is not right.");
  await pq("UPDATE admin_user SET password = ? WHERE user_id = ?", [await hashPassword(next), userId]);
}
