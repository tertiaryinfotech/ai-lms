import mysql from "mysql2/promise";

// Local-only guard: this API reads and writes the database named in .env. It must never point at production.
const host = process.env.DB_HOST ?? "127.0.0.1";
if (!["127.0.0.1", "localhost"].includes(host)) {
  throw new Error(`DB_HOST must be local (got ${host})`);
}

export const pool = mysql.createPool({
  host,
  port: Number(process.env.DB_PORT ?? 3307),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  charset: "utf8mb4",
  connectionLimit: 5,
});

// Same SQL mode as Magento's PDO adapter, so queries ported from PHP behave the same (relaxed GROUP BY).
pool.pool.on("connection", (conn) => conn.query("SET SESSION sql_mode = ''"));

/** A query runner: the MySQL pool (q) or the PostgreSQL pool (pq). Modules that take one default to q. */
export type QueryFn = <T = any>(sql: string, params?: unknown[]) => Promise<T[]>;

export async function q<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
  const [rows] = await pool.query(sql, params);
  return rows as T[];
}
