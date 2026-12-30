/**
 * The Lab's decision layer: turns per-row results into one whole-number score and a ranking eligibility flag.
 *
 * Owner's decisions (2026-12-27):
 * - Row weights are relative points; they need not add up to 100. The score is normalised: points earned divided by the weight of the rows
 *   examined, times 100. Adding or removing a row never needs the others rebalanced.
 * - A row can come out three ways:
 *     scored   a 0-10 score from evidence;
 *     floor    checked on the team's side and nothing is shown (a linked repo that is private, a dead deployed link): FLOOR out of 10;
 *     dropped  left out of the sum. Because our check failed (a blocked download, a model failure), because the team did not provide an
 *              optional item, or because the row is paused for every entry (the demo video, until its infrastructure is ready).
 *   A dropped row leaves both the points and the weight examined, so nobody is charged for our limits.
 * - An entry is ranked only when the rows examined cover at least MIN_SHARE of the weight that applies now (paused rows do not count).
 *   Below that the score is still computed and shown, marked thin, but the entry waits for a re-run.
 *
 * The engine's own rule (missing evidence is "unknown", never a number) is unchanged: this layer sits on top for the Lab's ranking, and
 * the per-row outcome with its reason is kept so every score can be audited.
 */
export const FLOOR = 2;
export const MIN_SHARE = 0.7;

export interface RowDef { id: string; label: string; /** relative points */ weight: number; /** left out for every entry, for now */ paused?: boolean }
export type DropWhy = "ours" | "not_provided" | "paused";
export type RowOutcome =
  | { kind: "scored"; score: number; reason: string }
  | { kind: "floor"; reason: string }
  | { kind: "dropped"; why: DropWhy; reason: string; /** Our own limit (a quota, a throttle, a failed read) that a later run can get past. */ retry?: boolean };
export interface RowResult extends RowDef { outcome: RowOutcome }
export interface RowLine { id: string; label: string; weight: number; kind: RowOutcome["kind"]; score: number | null; points: number | null; reason: string; why?: DropWhy }
export interface Decision {
  /** Whole number 0-100, or null when no row was examined. */
  score: number | null;
  /** Weighted points earned, before normalising. */
  points: number;
  examinedWeight: number;
  /** Weight of the rows that apply now (paused rows excluded). */
  appliedWeight: number;
  /** examinedWeight / appliedWeight. */
  share: number;
  /** True when the entry may appear in the ranking. */
  ranked: boolean;
  /** Rows left out because of our side or a missing optional item (paused rows are not listed: they are the same for everyone). */
  notExamined: { id: string; label: string; why: DropWhy; reason: string; retry: boolean }[];
  rows: RowLine[];
}

export function decide(results: RowResult[], opts: { floor?: number; minShare?: number } = {}): Decision {
  const floor = opts.floor ?? FLOOR, minShare = opts.minShare ?? MIN_SHARE;
  const seen = new Set<string>();
  let points = 0, examined = 0, applied = 0;
  const rows: RowLine[] = [], notExamined: Decision["notExamined"] = [];
  for (const r of results) {
    if (seen.has(r.id)) throw new Error(`Row ${r.id} appears twice.`);
    seen.add(r.id);
    if (!(Number.isFinite(r.weight) && r.weight > 0)) throw new Error(`Row ${r.id} needs a positive weight.`);
    const o = r.outcome;
    if (o.kind === "scored" && !(Number.isFinite(o.score) && o.score >= 0 && o.score <= 10)) throw new Error(`Row ${r.id}: a score is between 0 and 10.`);
    // a row the owner paused for everyone is out of the denominator whatever its outcome says
    const paused = r.paused === true || (o.kind === "dropped" && o.why === "paused");
    if (!paused) applied += r.weight;
    if (o.kind === "dropped") {
      rows.push({ id: r.id, label: r.label, weight: r.weight, kind: "dropped", score: null, points: null, reason: o.reason, why: o.why });
      if (!paused) notExamined.push({ id: r.id, label: r.label, why: o.why, reason: o.reason, retry: o.retry === true });
      continue;
    }
    if (paused) { rows.push({ id: r.id, label: r.label, weight: r.weight, kind: "dropped", score: null, points: null, reason: "Paused for every entry for now.", why: "paused" }); continue; }
    const s = o.kind === "scored" ? o.score : floor;
    const p = (r.weight * s) / 10;
    points += p; examined += r.weight;
    rows.push({ id: r.id, label: r.label, weight: r.weight, kind: o.kind, score: s, points: p, reason: o.reason });
  }
  const share = applied > 0 ? examined / applied : 0;
  return { score: examined > 0 ? Math.round((points / examined) * 100) : null, points, examinedWeight: examined, appliedWeight: applied, share, ranked: examined > 0 && share >= minShare - 1e-9, notExamined, rows };
}

/**
 * Order for the public list: higher score first; on a tie, the entry with more of its rows examined; then the earlier publication.
 * Only ranked entries are placed; the rest are listed after, unranked.
 */
export interface Rankable { id: string; decision: Decision; publishedAt: string | null }
export function rank<T extends Rankable>(entries: T[]): { ranked: (T & { position: number })[]; unranked: T[] } {
  const ranked = entries.filter((e) => e.decision.ranked && e.decision.score !== null).sort((a, b) =>
    b.decision.score! - a.decision.score! || b.decision.share - a.decision.share || (a.publishedAt ?? "9").localeCompare(b.publishedAt ?? "9") || a.id.localeCompare(b.id));
  return { ranked: ranked.map((e, i) => ({ ...e, position: i + 1 })), unranked: entries.filter((e) => !ranked.includes(e)) };
}
