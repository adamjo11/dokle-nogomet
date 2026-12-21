import { Pool } from "pg";

const g = globalThis as unknown as { pool?: Pool };

// Neonov string često završava s &channel_binding=require, što node-postgres ne treba; uklanjamo ga.
function cleanUrl(u: string | undefined): string | undefined {
  if (!u) return u;
  try {
    const url = new URL(u.trim());
    url.searchParams.delete("channel_binding");
    return url.toString();
  } catch {
    return u.trim();
  }
}

export const pool =
  g.pool ??
  new Pool({
    connectionString: cleanUrl(process.env.DATABASE_URL),
    max: 10,
    ssl: process.env.DATABASE_SSL === "1" ? { rejectUnauthorized: false } : undefined,
  });
if (process.env.NODE_ENV !== "production") g.pool = pool;

export async function q<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const r = await pool.query(text, params);
  return r.rows as T[];
}
