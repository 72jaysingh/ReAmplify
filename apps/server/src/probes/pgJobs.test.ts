import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DataType, newDb } from "pg-mem";
import { backoffMs } from "@reamplify/probes/jobs";
import { PostgresJobQueue } from "./pgJobs.js";
// The real migration, run on an in-memory Postgres (pg-mem, a test double). Row level security is not modelled by pg-mem, so that line is dropped.
const MIGRATION = readFileSync(new URL("../../../../migrations/20261227120000_create_probe_jobs.sql", import.meta.url), "utf8").replace(/^alter table .* enable row level security;$/m, "");
function setup() {
  let clock = Date.parse("2027-01-01T00:00:00Z");
  const db = newDb();
  // Test double: pg-mem has no jsonb_build_object, so this one-pair stand-in is registered (history() only calls it with one key).
  db.public.registerFunction({ name: "jsonb_build_object", args: [DataType.text, DataType.jsonb], returns: DataType.jsonb, implementation: (k: string, v: unknown) => ({ [k]: v }) });
  db.public.none(MIGRATION);
  const { Pool } = db.adapters.createPg();
  const pool = new Pool();
  return { q: new PostgresJobQueue(async () => pool as never, () => new Date(clock)), tick: (ms: number) => { clock += ms; } };
}
describe("PostgresJobQueue", () => {
  it("keeps one active job per input and reuses a finished one", async () => {
    const { q } = setup();
    const a = await q.enqueue("site", "https://x.example", { url: "https://x.example" });
    expect(a.reused).toBeNull();
    expect((await q.enqueue("site", "https://x.example", {})).reused).toBe("running");
    const j = (await q.claim(["site"], "w1", 60_000))!;
    expect(j).toMatchObject({ status: "running", attempts: 1, leaseOwner: "w1", input: { url: "https://x.example" } });
    expect(await q.complete(j.id, "w1", { facts: 3 })).toBe(true);
    const again = await q.enqueue("site", "https://x.example", {});
    expect(again.reused).toBe("done");
    expect(again.job.result).toEqual({ facts: 3 });
    expect((await q.enqueue("site", "https://x.example", {}, { reuseDone: false })).job.id).not.toBe(a.job.id);
  });
  it("takes over a job whose worker stopped, and the old worker cannot write", async () => {
    const { q, tick } = setup();
    await q.enqueue("video", "v1", {});
    const j = (await q.claim(["video"], "w1", 60_000))!;
    expect(await q.claim(["video"], "w2", 60_000)).toBeNull();
    tick(61_000);
    expect((await q.claim(["video"], "w2", 60_000))!.attempts).toBe(2);
    expect(await q.renew(j.id, "w1", 60_000)).toBe(false);
    expect(await q.complete(j.id, "w1", "late")).toBe(false);
    expect(await q.renew(j.id, "w2", 60_000)).toBe(true);
    expect(await q.complete(j.id, "w2", "good")).toBe(true);
    expect((await q.get(j.id))!.result).toBe("good");
  });
  it("retries after the delay, then marks the job dead with its last error", async () => {
    const { q, tick } = setup();
    await q.enqueue("code", "c1", {}, { maxAttempts: 2 });
    let j = (await q.claim(["code"], "w", 60_000))!;
    await q.fail(j.id, "w", "build failed", backoffMs(1));
    expect(await q.claim(["code"], "w", 60_000)).toBeNull();
    tick(backoffMs(1));
    j = (await q.claim(["code"], "w", 60_000))!;
    await q.fail(j.id, "w", "build failed again", backoffMs(2));
    expect(await q.get(j.id)).toMatchObject({ status: "dead", attempts: 2, lastError: "build failed again" });
  });
  it("marks a job dead when its last attempt's worker vanished", async () => {
    const { q, tick } = setup();
    await q.enqueue("site", "s", {}, { maxAttempts: 1 });
    const j = (await q.claim(["site"], "w", 1000))!;
    tick(2000);
    expect(await q.claim(["site"], "w2", 1000)).toBeNull();
    expect(await q.get(j.id)).toMatchObject({ status: "dead" });
  });
  it("history lists every job for the key oldest first with only {run} in the result", async () => {
    const { q, tick } = setup();
    await q.enqueue("site", "h", {});
    const a = (await q.claim(["site"], "w", 60_000))!;
    await q.complete(a.id, "w", { run: { n: 1 }, images: { x: "AAAA" } });
    tick(5000);
    await q.enqueue("site", "h", {}, { reuseDone: false });
    const b = (await q.claim(["site"], "w", 60_000))!;
    tick(5000);
    expect(await q.fail(b.id, "w", "boom", 0)).toBe(true);
    const h = await q.history("site", "h");
    expect(h.map((j) => j.id)).toEqual([a.id, b.id]);
    expect(h[0]!.result).toEqual({ run: { n: 1 } });
    expect(h[1]!.result).toBeNull();
    expect(JSON.stringify(h)).not.toContain("AAAA");
    expect(await q.history("site", "nope")).toEqual([]);
  });
});
