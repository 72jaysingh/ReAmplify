import { describe, expect, it } from "vitest";
import { quotaGuard } from "./setup.js";
describe("quotaGuard", () => {
  it("stops calling the provider for 30 minutes after a quota error", async () => {
    let calls = 0, clock = 0;
    const g = quotaGuard({ search: async () => { calls++; throw new Error("Web search limit reached (HTTP 432)."); } }, () => clock);
    await expect(g.search("a")).rejects.toThrow(/432/);
    await expect(g.search("b")).rejects.toThrow(/paused for 30 minutes/);
    expect(calls).toBe(1);
    clock = 31 * 60_000;
    await expect(g.search("c")).rejects.toThrow(/432/);
    expect(calls).toBe(2);
  });
  it("does not block on an ordinary failure", async () => {
    let calls = 0;
    const g = quotaGuard({ search: async () => { calls++; throw new Error("network down"); } }, () => 0);
    await expect(g.search("a")).rejects.toThrow(/network/);
    await expect(g.search("b")).rejects.toThrow(/network/);
    expect(calls).toBe(2);
  });
});