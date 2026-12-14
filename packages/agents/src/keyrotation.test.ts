import { describe, expect, it } from "vitest";
import { KeyRotatingModel, ModelCallError, type ModelPort } from "./index.js";
const REQ = { system: "s", user: "u" };
function fake(behaviour: Record<string, "ok" | "429" | "401" | "500">, calls: string[]) {
  return (key: string): ModelPort => ({ id: "fake", generate: async () => {
    calls.push(key);
    const b = behaviour[key] ?? "ok";
    if (b === "ok") return { text: `from ${key}`, modelId: "fake" };
    throw new ModelCallError(b === "500" ? "Empty response." : `HTTP ${b}`, "fake");
  } });
}
describe("KeyRotatingModel", () => {
  it("uses the keys in turn", async () => {
    const calls: string[] = [];
    const m = new KeyRotatingModel({ keys: ["a", "b", "c"], build: fake({}, calls), label: "groq", model: "m" });
    for (let i = 0; i < 4; i++) await m.generate(REQ);
    expect(calls).toEqual(["a", "b", "c", "a"]);
    expect(m.id).toBe("groq:m");
  });
  it("moves to the next key on a rate limit and rests the limited key, longer each time", async () => {
    const calls: string[] = [];
    let now = 0;
    const m = new KeyRotatingModel({ keys: ["a", "b"], build: fake({ a: "429" }, calls), label: "groq", model: "m", restMs: 1000, now: () => now });
    expect((await m.generate(REQ)).text).toBe("from b");
    expect(calls).toEqual(["a", "b"]);
    expect(m.ready()).toBe(1);
    calls.length = 0;
    await m.generate(REQ); await m.generate(REQ);
    expect(calls.every((c) => c === "b")).toBe(true);
    now = 1500;
    expect(m.ready()).toBe(2);
    calls.length = 0;
    await m.generate(REQ); // starts at a (rested), limited again, 2x rest
    await m.generate(REQ);
    now = 2600;
    expect(m.ready()).toBe(1);
    now = 3600;
    expect(m.ready()).toBe(2);
  });
  it("rests a rejected key for an hour", async () => {
    let now = 0;
    const m = new KeyRotatingModel({ keys: ["bad", "good"], build: fake({ bad: "401" }, []), label: "groq", model: "m", now: () => now });
    await m.generate(REQ);
    now = 3_000_000;
    expect(m.ready()).toBe(1);
    now = 3_700_000;
    expect(m.ready()).toBe(2);
  });
  it("fails when every key is resting, so a fallback chain can take over", async () => {
    const m = new KeyRotatingModel({ keys: ["a", "b"], build: fake({ a: "429", b: "429" }, []), label: "groq", model: "m" });
    await expect(m.generate(REQ)).rejects.toThrow(/Every key/);
    await expect(m.generate(REQ)).rejects.toThrow(/resting/);
  });
  it("tries the next key after another kind of failure without resting the first", async () => {
    const m = new KeyRotatingModel({ keys: ["a", "b"], build: fake({ a: "500" }, []), label: "groq", model: "m" });
    expect((await m.generate(REQ)).text).toBe("from b");
    expect(m.ready()).toBe(2);
  });
  it("refuses to start without keys", () => {
    expect(() => new KeyRotatingModel({ keys: [], build: fake({}, []), label: "groq", model: "m" })).toThrow();
  });
});
describe("KeyRotatingModel limits", () => {
  it("refuses an oversized request at once without calling any key", async () => {
    const calls: string[] = [];
    const m = new KeyRotatingModel({ keys: ["a", "b"], build: fake({}, calls), label: "groq", model: "m", maxInputChars: 100 });
    await expect(m.generate({ system: "s", user: "x".repeat(200) })).rejects.toThrow(/longer than groq accepts/);
    expect(calls).toEqual([]);
  });
  it("does not try the other keys when the provider says the request is too large", async () => {
    const calls: string[] = [];
    const m = new KeyRotatingModel({ keys: ["a", "b", "c"], build: (k) => ({ id: "f", generate: async () => { calls.push(k); throw new ModelCallError("HTTP 413", "f"); } }), label: "groq", model: "m" });
    await expect(m.generate(REQ)).rejects.toThrow(/413/);
    expect(calls).toEqual(["a"]);
  });
});
