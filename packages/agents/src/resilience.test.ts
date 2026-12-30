import { describe, expect, it } from "vitest";
import { ModelCallError, type ModelPort, type ModelRequest } from "./model.js";
import { KeyRotatingSearch, ResilientModel } from "./resilience.js";
import { SearchError } from "./search.js";
const req: ModelRequest = { system: "s", user: "u" };
const ok = { text: "ok", modelId: "m" };
const noSleep = async () => undefined;
describe("ResilientModel", () => {
  it("waits and tries again when the provider is throttled, then answers", async () => {
    let calls = 0;
    const waits: number[] = [];
    const inner: ModelPort = { id: "m", generate: async () => { if (++calls < 3) throw new ModelCallError("ThrottlingException: Too many requests", "m"); return ok; } };
    const m = new ResilientModel(inner, { sleep: async (ms) => { waits.push(ms); }, random: () => 0.5 });
    await expect(m.generate(req)).resolves.toEqual(ok);
    expect(calls).toBe(3);
    expect(waits).toEqual([1500, 3000]);
    expect(m.retried).toBe(2);
  });
  it("gives up after the retries and rethrows the last error", async () => {
    let calls = 0;
    const m = new ResilientModel({ id: "m", generate: async () => { calls++; throw new ModelCallError("503 Service Unavailable", "m"); } }, { retries: 2, sleep: noSleep });
    await expect(m.generate(req)).rejects.toThrow(/503/);
    expect(calls).toBe(3);
  });
  it("does not retry an error that is not transient", async () => {
    let calls = 0;
    const m = new ResilientModel({ id: "m", generate: async () => { calls++; throw new ModelCallError("AccessDeniedException: not allowed", "m"); } }, { sleep: noSleep });
    await expect(m.generate(req)).rejects.toThrow(/AccessDenied/);
    expect(calls).toBe(1);
  });
  it("keeps to the per-minute ceiling by waiting, not by failing", async () => {
    let clock = 0;
    const started: number[] = [];
    const m = new ResilientModel({ id: "m", generate: async () => { started.push(clock); return ok; } }, { maxPerMinute: 2, now: () => clock, sleep: async (ms) => { clock += ms; } });
    for (let i = 0; i < 5; i++) await m.generate(req);
    expect(started).toHaveLength(5);
    // never more than two starts inside any 60 seconds
    for (let i = 2; i < started.length; i++) expect(started[i]! - started[i - 2]!).toBeGreaterThanOrEqual(60_000);
  });
  it("never runs more than maxConcurrent calls at once", async () => {
    let active = 0, peak = 0;
    const m = new ResilientModel({ id: "m", generate: async () => { peak = Math.max(peak, ++active); await new Promise((r) => setTimeout(r, 5)); active--; return ok; } }, { maxConcurrent: 2, sleep: noSleep });
    await Promise.all(Array.from({ length: 7 }, () => m.generate(req)));
    expect(peak).toBe(2);
  });
});
describe("KeyRotatingSearch", () => {
  const engine = (name: string, log: string[], fail?: () => string | null) => ({ search: async () => { log.push(name); const f = fail?.(); if (f) throw new SearchError(f); return [{ title: name, url: `https://${name}.example/`, snippet: "" }]; } });
  it("uses the keys in turn", async () => {
    const log: string[] = [];
    const s = new KeyRotatingSearch(["a", "b", "c"], { build: (k) => engine(k, log) });
    for (let i = 0; i < 4; i++) await s.search("q");
    expect(log).toEqual(["a", "b", "c", "a"]);
  });
  it("sets a spent key aside and carries on with the next", async () => {
    const log: string[] = [];
    let now = 0;
    const s = new KeyRotatingSearch(["a", "b"], { now: () => now, build: (k) => engine(k, log, k === "a" ? () => "Web search limit reached (HTTP 432)." : undefined) });
    await s.search("q"); await s.search("q"); await s.search("q");
    expect(log).toEqual(["a", "b", "b", "b"]);
    expect(s.available).toBe(1);
    now = 7 * 3_600_000;
    expect(s.available).toBe(2);
  });
  it("fails with a limit message only when every key is spent", async () => {
    const s = new KeyRotatingSearch(["a", "b"], { build: (k) => engine(k, [], () => "Web search limit reached (HTTP 432).") });
    await expect(s.search("q")).rejects.toThrow(/limit reached on all 2 key/);
  });
  it("passes an ordinary failure through without setting the key aside", async () => {
    let n = 0;
    const s = new KeyRotatingSearch(["a"], { build: () => engine("a", [], () => (n++ === 0 ? "network down" : null)) });
    await expect(s.search("q")).rejects.toThrow(/network/);
    await expect(s.search("q")).resolves.toHaveLength(1);
  });
});
