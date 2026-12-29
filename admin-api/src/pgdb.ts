// PostgreSQL connection for the port from MySQL (Neon in production, a local Postgres 16 container in dev).
// Modules are moved one at a time: a ported module imports `pq` from here, the rest keep `q` from db.ts.
//
// `pq` takes the same `?` placeholders as `q`; they are numbered to $1..$n outside string literals, so the
// SQL reads the same in both dialects. Return types match mysql2 where the code depends on them:
// BIGINT / COUNT come back as numbers (pg returns int8 as a string by default).

import pg from "pg";

const host = process.env.PG_HOST ?? "127.0.0.1";
// Local-only guard, the same as db.ts: this API must never point at a production database from a dev machine.
// Hosted databases are reached through PG_URL on the deployed host, which the guard does not apply to.
if (!process.env.PG_URL && !["127.0.0.1", "localhost"].includes(host)) {
  throw new Error(`PG_HOST must be local (got ${host})`);
}

// int8 (BIGINT, COUNT, SUM of integers) as a JS number, as mysql2 returns it.
pg.types.setTypeParser(20, (value: string) => Number(value));

export const pgPool = new pg.Pool(
  process.env.PG_URL
    ? { connectionString: process.env.PG_URL, max: 5, ssl: process.env.PG_SSL === "0" ? false : { rejectUnauthorized: true } }
    : {
        host,
        port: Number(process.env.PG_PORT ?? 5439),
        user: process.env.PG_USER ?? "postgres",
        password: process.env.PG_PASSWORD,
        database: process.env.PG_NAME ?? "tia_admin_pg",
        max: 5,
      },
);

/** Turns each `?` outside a quoted literal or identifier into $1, $2, ... */
export function numberPlaceholders(sql: string): string {
  let n = 0;
  let out = "";
  let quote: string | null = null;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (quote) {
      out += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      out += ch;
    } else if (ch === "?") {
      out += `$${++n}`;
    } else {
      out += ch;
    }
  }
  return out;
}

export async function pq<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
  const result = await pgPool.query(numberPlaceholders(sql), params as unknown[]);
  return result.rows as T[];
}

/** A query function bound to one transaction (or one connection). */
export type PgTx = { q: <T = any>(sql: string, params?: unknown[]) => Promise<T[]> };

/** Runs `fn` inside BEGIN / COMMIT on one connection; rolls back and rethrows on error. */
export async function pqTx<T>(fn: (tx: PgTx) => Promise<T>): Promise<T> {
  const client = await pgPool.connect();
  try {
    await client.query("BEGIN");
    const tx: PgTx = {
      q: async <R = any>(sql: string, params: unknown[] = []) =>
        (await client.query(numberPlaceholders(sql), params as unknown[])).rows as R[],
    };
    const result = await fn(tx);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
