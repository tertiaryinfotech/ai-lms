// Test fixtures for the active database: MySQL by default, PostgreSQL when DB_DIALECT=pg.
// Tests seed and clean their own rows through these helpers; the code under test picks its dialect in src/routeDb.ts.
import { pool, q } from "../../src/db.js";
import { pq, pgPool } from "../../src/pgdb.js";

export const PG = process.env.DB_DIALECT === "pg";

export const query = <T = any>(sql: string, params: unknown[] = []): Promise<T[]> =>
  PG ? pq<T>(sql, params) : q<T>(sql, params);

/** Runs an INSERT and returns the new id. `pgSql` is the same statement ending in `RETURNING <id column>`. */
export async function insertId(mysqlSql: string, pgSql: string, params: unknown[]): Promise<number> {
  if (PG) {
    const [row] = await pq<Record<string, number>>(pgSql, params);
    return Number(Object.values(row)[0]);
  }
  const [r] = await pool.query<any>(mysqlSql, params);
  return Number(r.insertId);
}

export async function closeDb(): Promise<void> {
  if (PG) await pgPool.end();
  else await pool.end();
}

/** Runs an INSERT and returns the new id. PostgreSQL gets `RETURNING <idColumn>` appended, so one statement serves both. */
export async function insertRow(sql: string, params: unknown[], idColumn: string): Promise<number> {
  if (PG) {
    const [row] = await pq<Record<string, number>>(`${sql} RETURNING ${idColumn}`, params);
    return Number(row[idColumn]);
  }
  const [r] = await pool.query<any>(sql, params);
  return Number(r.insertId);
}

/**
 * An SQL expression for a time in the past, read from the database's own clock (never from the machine's clock,
 * which can differ by the timezone offset). Use it instead of passing a JS Date for relative times.
 */
export const agoSql = (amount: number, unit: "HOUR" | "DAY"): string =>
  PG ? `(NOW() - INTERVAL '${amount} ${unit.toLowerCase()}s')` : `(NOW() - INTERVAL ${amount} ${unit})`;

/**
 * Runs any statement and returns `[{ insertId }]` on both databases, like mysql2's pool.query for an INSERT.
 * On PostgreSQL an INSERT gets `RETURNING <primary key of its table>` appended, found from the catalogue once per table.
 */
const pkCache = new Map<string, string>();
export async function runQuery(sql: string, params: unknown[] = []): Promise<[{ insertId: number }]> {
  if (!PG) {
    const [r] = await pool.query<any>(sql, params);
    return [{ insertId: Number(r.insertId ?? 0) }];
  }
  const m = /^\s*INSERT\s+INTO\s+(\w+)/i.exec(sql);
  if (!m) {
    await pq(sql, params);
    return [{ insertId: 0 }];
  }
  const table = m[1].toLowerCase();
  let pk = pkCache.get(table);
  if (!pk) {
    const [row] = await pq<{ attname: string }>(
      `SELECT a.attname FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
        WHERE i.indrelid = ?::regclass AND i.indisprimary LIMIT 1`, [table]);
    if (!row) throw new Error(`no primary key found for ${table}`);
    pk = row.attname;
    pkCache.set(table, pk);
  }
  const [row] = await pq<Record<string, number>>(`${sql} RETURNING ${pk}`, params);
  return [{ insertId: Number(row[pk]) }];
}
