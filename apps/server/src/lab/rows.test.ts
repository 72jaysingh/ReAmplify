import { describe, expect, it } from "vitest";
import { FLOOR, decide, rank, type RowResult } from "./rows.js";

const row = (id: string, weight: number, outcome: RowResult["outcome"], paused = false): RowResult => ({ id, label: id, weight, outcome, ...(paused ? { paused } : {}) });
const ok = (score: number) => ({ kind: "scored" as const, score, reason: "x" });

describe("Lab decision layer", () => {
  it("normalises: the example from the plan, a floor row and a row dropped on our side", () => {
    const d = decide([
      row("idea", 25, ok(8)), row("app", 25, ok(8)),
      row("code", 25, { kind: "floor", reason: "the linked repo is private" }),
      row("video", 25, { kind: "dropped", why: "ours", reason: "YouTube blocked our download" }),
    ]);
    // 20 + 20 + 25 x 2/10 = 45 points over the 75 examined
    expect(d).toMatchObject({ points: 45, examinedWeight: 75, appliedWeight: 100, score: 60, ranked: true });
    expect(d.share).toBe(0.75);
    expect(d.notExamined).toEqual([{ id: "video", label: "video", why: "ours", reason: "YouTube blocked our download", retry: false }]);
  });
  it("needs no weights that add up to 100: scaling every weight or adding a row changes nothing it should not", () => {
    const base = [row("a", 15, ok(6)), row("b", 10, ok(9)), row("c", 15, ok(4))];
    const scaled = base.map((r) => ({ ...r, weight: r.weight * 3 }));
    expect(decide(scaled).score).toBe(decide(base).score);
    // 15x6 + 10x9 + 15x4 = 240 over 40 weight, x10 = 60
    expect(decide(base).score).toBe(60);
    // a new row of weight 7 just joins the weighted mean: (240 + 7x10) / 47 x 10 = 66
    expect(decide([...base, row("d", 7, ok(10))]).score).toBe(66);
  });
  it("a paused row is out for everyone: it is not in the denominator and not listed as missing", () => {
    const rows = [row("a", 40, ok(7)), row("b", 50, ok(7)), row("video", 10, { kind: "dropped", why: "paused", reason: "paused" })];
    const d = decide(rows);
    expect(d).toMatchObject({ score: 70, appliedWeight: 90, examinedWeight: 90, share: 1, ranked: true, notExamined: [] });
    expect(d.rows.find((r) => r.id === "video")).toMatchObject({ kind: "dropped", why: "paused", points: null });
    // even a scored outcome on a paused row is not counted
    expect(decide([row("a", 40, ok(7)), row("video", 10, ok(0), true)]).examinedWeight).toBe(40);
  });
  it("waits for a re-run below 70% of the weight that applies, but still shows the score", () => {
    const thin = decide([row("a", 30, ok(8)), row("b", 70, { kind: "dropped", why: "ours", reason: "blocked" })]);
    expect(thin).toMatchObject({ score: 80, share: 0.3, ranked: false });
    const enough = decide([row("a", 70, ok(8)), row("b", 30, { kind: "dropped", why: "ours", reason: "blocked" })]);
    expect(enough.ranked).toBe(true);
    expect(decide([row("a", 10, { kind: "dropped", why: "ours", reason: "x" })])).toMatchObject({ score: null, ranked: false });
  });
  it("an optional item the team did not provide is dropped, not failed; a linked but unreadable one gets the floor", () => {
    const notProvided = decide([row("app", 50, ok(8)), row("code", 50, { kind: "dropped", why: "not_provided", reason: "no repository linked" })]);
    const unreadable = decide([row("app", 50, ok(8)), row("code", 50, { kind: "floor", reason: "linked, but private" })]);
    expect(notProvided.score).toBe(80);
    expect(unreadable.score).toBe(Math.round((50 * 0.8 + 50 * (FLOOR / 10)) / 100 * 100));
    expect(unreadable.score).toBe(50);
  });
  it("refuses bad input instead of guessing", () => {
    expect(() => decide([row("a", 10, ok(11))])).toThrow(/between 0 and 10/);
    expect(() => decide([row("a", 0, ok(5))])).toThrow(/positive weight/);
    expect(() => decide([row("a", 5, ok(5)), row("a", 5, ok(5))])).toThrow(/twice/);
  });
});

describe("ranking", () => {
  const e = (id: string, score: number, share: number, publishedAt: string | null, ranked = true) => ({ id, publishedAt, decision: { score, share, ranked } as never });
  it("orders by score, then by how much was examined, then by earlier publication; unranked entries wait", () => {
    const r = rank([e("a", 70, 0.8, "2026-12-02"), e("b", 80, 0.75, "2026-12-03"), e("c", 70, 1, "2026-12-04"), e("d", 70, 0.8, "2026-12-01"), e("e", 95, 0.3, "2026-12-01", false)]);
    expect(r.ranked.map((x) => [x.id, x.position])).toEqual([["b", 1], ["c", 2], ["d", 3], ["a", 4]]);
    expect(r.unranked.map((x) => x.id)).toEqual(["e"]);
  });
});
