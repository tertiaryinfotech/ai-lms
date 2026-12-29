// The signed-in staff member's email and display name, read by the server routes. The query runner is passed in, so the
// PostgreSQL server reads the same rows through the same functions.

import { q, type QueryFn } from "./db.js";

export async function signedInEmail(userId: number, query: QueryFn = q): Promise<string> {
  const [me] = await query<{ email: string }>("SELECT email FROM admin_user WHERE user_id = ?", [userId]);
  return me?.email ?? "";
}

export async function signedInName(userId: number, query: QueryFn = q): Promise<string> {
  const [me] = await query<{ name: string }>(
    "SELECT TRIM(CONCAT(COALESCE(firstname,''),' ',COALESCE(lastname,''))) AS name FROM admin_user WHERE user_id = ?", [userId]);
  return me?.name ?? "";
}
