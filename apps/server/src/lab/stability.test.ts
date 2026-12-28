import { describe, expect, it } from "vitest";
import { averageRanks, flipCount, rankedSpearman, spearman, spread, type StabilityEntry } from "./stability.js";
const e = (id: string, a: number | null, ar: boolean, b: number | null, br: boolean): StabilityEntry => ({ id, first: { score: a, ranked: ar }, second: { score: b, ranked: br } });
describe("stability helpers", () => {
  it("spread gives the mean and largest absolute difference, skipping entries without two scores", () => {
    const r = spread([e("a", 70, true, 74, true), e("b", 50, true, 49, true), e("c", null, false, 60, true)]);
    expect(r).toEqual({ compared: 2, meanAbsDiff: 2.5, maxAbsDiff: 4 });
    expect(spread([])).toEqual({ compared: 0, meanAbsDiff: null, maxAbsDiff: null });
  });
  it("counts entries whose ranked status changed, and treats a missing score as not ranked", () => {
    const r = flipCount([e("a", 70, true, 70, true), e("b", 60, true, 60, false), e("c", null, true, 50, true), e("d", 40, false, 41, false)]);
    expect(r).toEqual({ flipped: 2, total: 4, share: 0.5 });
    expect(flipCount([]).share).toBeNull();
  });
  it("gives tied values the average rank", () => {
    expect(averageRanks([10, 20, 20, 30])).toEqual([1, 2.5, 2.5, 4]);
  });
  it("spearman is 1 for the same order, -1 for the reverse, handles ties, and is null without variation", () => {
    expect(spearman([1, 2, 3, 4], [10, 20, 30, 40])).toBeCloseTo(1);
    expect(spearman([1, 2, 3, 4], [4, 3, 2, 1])).toBeCloseTo(-1);
    // hand-computed: ranks a = [1,2.5,2.5,4], b = [1,2,3,4]; Pearson = 0.9486832981
    expect(spearman([1, 2, 2, 3], [5, 6, 7, 8])).toBeCloseTo(0.9486832981, 8);
    expect(spearman([5, 5, 5], [1, 2, 3])).toBeNull();
    expect(spearman([1], [1])).toBeNull();
    expect(() => spearman([1, 2], [1])).toThrow();
  });
  it("rankedSpearman uses only entries ranked in both passes", () => {
    const r = rankedSpearman([e("a", 90, true, 80, true), e("b", 70, true, 75, true), e("c", 50, true, 40, true), e("d", 30, true, 20, false)]);
    expect(r.n).toBe(3);
    expect(r.rho).toBeCloseTo(1);
  });
});
