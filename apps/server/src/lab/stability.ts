/**
 * Pure helpers for scripts/lab-stability.ts: how much does one entry's score move when it is scored twice with the same inputs?
 * No I/O. Scores are whole numbers 0-100 or null (no row examined).
 */
export interface Pass { score: number | null; ranked: boolean }
export interface StabilityEntry { id: string; first: Pass; second: Pass }
/** Mean and largest absolute difference between the two passes, over entries where both passes produced a score. */
export function spread(entries: readonly StabilityEntry[]): { compared: number; meanAbsDiff: number | null; maxAbsDiff: number | null } {
  const d = entries.flatMap((e) => (e.first.score !== null && e.second.score !== null ? [Math.abs(e.first.score - e.second.score)] : []));
  return { compared: d.length, meanAbsDiff: d.length ? d.reduce((a, b) => a + b, 0) / d.length : null, maxAbsDiff: d.length ? Math.max(...d) : null };
}
/** Entries whose ranked/thin status differs between the passes (a pass with no score counts as not ranked). */
export function flipCount(entries: readonly StabilityEntry[]): { flipped: number; total: number; share: number | null } {
  const rankedOf = (p: Pass) => p.ranked && p.score !== null;
  const flipped = entries.filter((e) => rankedOf(e.first) !== rankedOf(e.second)).length;
  return { flipped, total: entries.length, share: entries.length ? flipped / entries.length : null };
}
/** Ranks from 1, tied values share the average of the positions they cover. */
export function averageRanks(values: readonly number[]): number[] {
  const order = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const out = new Array<number>(values.length);
  for (let s = 0; s < order.length;) {
    let e = s;
    while (e + 1 < order.length && order[e + 1]!.v === order[s]!.v) e++;
    const avg = (s + e) / 2 + 1;
    for (let k = s; k <= e; k++) out[order[k]!.i] = avg;
    s = e + 1;
  }
  return out;
}
/** Spearman rank correlation (Pearson on average ranks, so ties are handled). Null when fewer than 2 pairs or one side has no variation. */
export function spearman(a: readonly number[], b: readonly number[]): number | null {
  if (a.length !== b.length) throw new Error("spearman needs two lists of the same length.");
  if (a.length < 2) return null;
  const ra = averageRanks(a), rb = averageRanks(b);
  const mean = (x: number[]) => x.reduce((s, v) => s + v, 0) / x.length;
  const ma = mean(ra), mb = mean(rb);
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < ra.length; i++) { num += (ra[i]! - ma) * (rb[i]! - mb); da += (ra[i]! - ma) ** 2; db += (rb[i]! - mb) ** 2; }
  return da === 0 || db === 0 ? null : num / Math.sqrt(da * db);
}
/** Spearman between the two passes among entries ranked in BOTH passes. */
export function rankedSpearman(entries: readonly StabilityEntry[]): { n: number; rho: number | null } {
  const both = entries.filter((e) => e.first.ranked && e.second.ranked && e.first.score !== null && e.second.score !== null);
  return { n: both.length, rho: spearman(both.map((e) => e.first.score!), both.map((e) => e.second.score!)) };
}
