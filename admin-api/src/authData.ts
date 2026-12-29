// The database reads the staff sign-in needs, behind one interface so the same sign-in logic (auth.ts) runs on
// MySQL today and on PostgreSQL after the route switch. Only reads live here; the session stays in memory.

import { q } from "./db.js";
import { pq } from "./pgdb.js";

export type StaffRow = {
  user_id: number;
  firstname: string | null;
  lastname: string | null;
  email: string;
  password: string | null;
  is_active: number;
  mmd_force_password_change: number;
};

export interface AuthStore {
  findStaff(email: string): Promise<StaffRow | null>;
  staffById(userId: number): Promise<StaffRow | null>;
  roleCodes(userId: number): Promise<string[]>;
}

const COLUMNS = "user_id, firstname, lastname, email, password, is_active, mmd_force_password_change";

export const mysqlAuthStore: AuthStore = {
  async findStaff(email) {
    const [row] = await q<StaffRow>(`SELECT ${COLUMNS} FROM admin_user WHERE LOWER(email) = ? LIMIT 1`, [email]);
    return row ?? null;
  },
  async staffById(userId) {
    const [row] = await q<StaffRow>(`SELECT ${COLUMNS} FROM admin_user WHERE user_id = ? LIMIT 1`, [userId]);
    return row ?? null;
  },
  async roleCodes(userId) {
    const rows = await q<{ role_code: string }>("SELECT role_code FROM mmd_user_role_map WHERE user_id = ?", [userId]);
    return rows.map((r) => r.role_code);
  },
};

export const pgAuthStore: AuthStore = {
  async findStaff(email) {
    const [row] = await pq<StaffRow>(`SELECT ${COLUMNS} FROM admin_user WHERE LOWER(email) = ? LIMIT 1`, [email]);
    return row ?? null;
  },
  async staffById(userId) {
    const [row] = await pq<StaffRow>(`SELECT ${COLUMNS} FROM admin_user WHERE user_id = ? LIMIT 1`, [userId]);
    return row ?? null;
  },
  async roleCodes(userId) {
    const rows = await pq<{ role_code: string }>("SELECT role_code FROM mmd_user_role_map WHERE user_id = ?", [userId]);
    return rows.map((r) => r.role_code);
  },
};
