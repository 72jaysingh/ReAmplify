import { describe, expect, it } from "vitest";
import { newDb } from "pg-mem";
import { PostgresStore, countUse } from "./pgstore.js";
async function setup() {
  const db = newDb();
  db.public.none(`create table public.records (workspace_id text not null, collection text not null, id text not null, data jsonb not null,
    created_at timestamptz not null default now(), updated_at timestamptz not null default now(), primary key (workspace_id, collection, id));
    create table public.usage_daily (day date not null, scope text not null, key text not null, count integer not null default 0, primary key (day, scope, key));`);
  const { Pool } = db.adapters.createPg();
  const pool = new Pool();
  return { pool, store: new PostgresStore(async () => pool as never) };
}
describe("PostgresStore", () => {
  it("keeps what is put, and replaces by id", async () => {
    const { store } = await setup();
    await store.put("ws_a", "problems", "p1", { n: 1 });
    await store.put("ws_a", "problems", "p1", { n: 2 });
    expect(await store.get("ws_a", "problems", "p1")).toEqual({ n: 2 });
    expect(await store.list("ws_a", "problems")).toEqual([{ n: 2 }]);
  });
  it("never shows one workspace another's records", async () => {
    const { store } = await setup();
    await store.put("ws_a", "problems", "p1", { owner: "a" });
    await store.put("ws_b", "problems", "p1", { owner: "b" });
    expect(await store.get("ws_b", "problems", "p1")).toEqual({ owner: "b" });
    expect(await store.list("ws_b", "problems")).toEqual([{ owner: "b" }]);
    expect(await store.get("ws_b", "problems", "missing")).toBeUndefined();
  });
  it("deletes one record, and deletes everything for one workspace only", async () => {
    const { store } = await setup();
    await store.put("ws_a", "problems", "p1", 1);
    await store.put("ws_a", "dossiers", "d1", 2);
    await store.put("ws_b", "problems", "p1", 3);
    expect(await store.delete("ws_a", "problems", "p1")).toBe(true);
    expect(await store.delete("ws_a", "problems", "p1")).toBe(false);
    expect(await store.deleteAll("ws_a")).toBe(1);
    expect(await store.list("ws_b", "problems")).toEqual([3]);
  });
  it("rejects unsafe keys before any query", async () => {
    const { store } = await setup();
    await expect(store.put("ws_a/../x", "problems", "p1", 1)).rejects.toThrow(/Unsafe/);
  });
  it("stores a value that contains quotes and unicode unchanged", async () => {
    const { store } = await setup();
    const v = { text: "It's \"quoted\" \u2014 and \u0905\u0928\u0941" };
    await store.put("ws_a", "problems", "p1", v);
    expect(await store.get("ws_a", "problems", "p1")).toEqual(v);
  });
});
describe("countUse", () => {
  it("allows up to the limit and then refuses", async () => {
    const { pool } = await setup();
    const results = [];
    for (let i = 0; i < 4; i++) results.push((await countUse(pool as never, "ai", "ws_a", 3)).allowed);
    expect(results).toEqual([true, true, true, false]);
    expect((await countUse(pool as never, "ai", "ws_b", 3)).allowed).toBe(true);
  });
});