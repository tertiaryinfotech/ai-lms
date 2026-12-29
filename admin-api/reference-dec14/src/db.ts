import mysql from "mysql2/promise";

const host = process.env.DB_HOST ?? "127.0.0.1";
if (!["127.0.0.1", "localhost"].includes(host)) {
  // The rewrite only uses the local database.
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

// Same session setup as Magento's PDO adapter (initStatements "SET SQL_MODE=''"), so queries ported
// from PHP that rely on MySQL's relaxed GROUP BY behave identically.
pool.pool.on("connection", (conn) => conn.query("SET SESSION sql_mode = ''"));

export const STORE_ID = Number(process.env.STORE_ID ?? 1);

export async function q<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
  const [rows] = await pool.query(sql, params);
  return rows as T[];
}
