import type { Pool } from "pg";
import { assertSafeKey, type Store } from "./store.js";
/**
 * Postgres adapter for the storage port. One table (public.records) holds every collection as jsonb, keyed by
 * (workspace, collection, id), which keeps the port's shape and makes a new collection a code change only.
 * The organisation id the port passes is the workspace id here.
 */
export class PostgresStore implements Store {
  constructor(private readonly pool: () => Promise<Pool>) {}
  async put<T>(org: string, col: string, id: string, value: T) {
    assertSafeKey("org id", org); assertSafeKey("collection", col); assertSafeKey("id", id);
    const pool = await this.pool();
    await pool.query(
      `insert into public.records (workspace_id, collection, id, data) values ($1, $2, $3, $4::jsonb)
       on conflict (workspace_id, collection, id) do update set data = excluded.data, updated_at = now()`,
      [org, col, id, JSON.stringify(value)],
    );
  }
  async get<T>(org: string, col: string, id: string) {
    assertSafeKey("org id", org); assertSafeKey("collection", col); assertSafeKey("id", id);
    const r = await (await this.pool()).query("select data from public.records where workspace_id = $1 and collection = $2 and id = $3", [org, col, id]);
    return r.rows[0] ? (r.rows[0].data as T) : undefined;
  }
  async list<T>(org: string, col: string) {
    assertSafeKey("org id", org); assertSafeKey("collection", col);
    const r = await (await this.pool()).query("select data from public.records where workspace_id = $1 and collection = $2 order by created_at, id", [org, col]);
    return r.rows.map((row) => row.data as T);
  }
  async delete(org: string, col: string, id: string) {
    assertSafeKey("org id", org); assertSafeKey("collection", col); assertSafeKey("id", id);
    const r = await (await this.pool()).query("delete from public.records where workspace_id = $1 and collection = $2 and id = $3", [org, col, id]);
    return (r.rowCount ?? 0) > 0;
  }
  async deleteAll(org: string) {
    assertSafeKey("org id", org);
    const r = await (await this.pool()).query("delete from public.records where workspace_id = $1", [org]);
    return r.rowCount ?? 0;
  }
}
/** Counts one use of a limited action and says whether it is still within the limit. Atomic in one statement. */
export async function countUse(pool: Pool, scope: string, key: string, limit: number, day: string = new Date().toISOString().slice(0, 10)): Promise<{ allowed: boolean; used: number }> {
  const r = await pool.query(
    `insert into public.usage_daily (day, scope, key, count) values ($3::date, $1, $2, 1)
     on conflict (day, scope, key) do update set count = public.usage_daily.count + 1 returning count`,
    [scope, key, day],
  );
  const used = Number(r.rows[0]?.count ?? 1);
  return { allowed: used <= limit, used };
}