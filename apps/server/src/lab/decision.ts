import type { CriterionResult } from "@reamplify/core";
import { firstWebLink } from "@reamplify/ingest";
import type { Job } from "@reamplify/probes/jobs";
import type { ProbeFact, ProbeRun } from "@reamplify/probes/run";
import type { RepoAccess } from "../types.js";
import { labRows } from "./competition.js";
import { decide, type Decision, type RowOutcome, type RowResult } from "./rows.js";
import { searchScore, type SearchRecord } from "./search.js";
import type { LabReport } from "./types.js";
/**
 * Turns what the pipeline found into the eight row outcomes and one Decision. Pure: no I/O, no model.
 * Rules are the owner's (2026-12-27): a row the team's side leaves empty is floored; a row our own check could not complete is dropped
 * so nobody is charged for our limits; the demo video row is paused for everyone.
 */
/**
 * Outcome of a model-judged row. Every unknown is ours: it means our agents found no passage they could quote word for word, and the same
 * entry has gone from 99 to 56 between two runs on that alone (2026-12-30). The floor is kept for what a visitor can check without a model
 * (no repository, a private repository, no live app, a dead link), never for a model's silence.
 */
export function judgedOutcome(result: CriterionResult | undefined, id: string, failed: readonly string[], assessorFailed: boolean): RowOutcome {
  if (!result) return { kind: "dropped", why: "ours", reason: "This row produced no result, so it was left out." };
  if (result.status === "scored" && result.score !== undefined) return { kind: "scored", score: result.score, reason: result.rationale ?? "Scored from verified evidence." };
  if (assessorFailed) return { kind: "dropped", why: "ours", retry: true, reason: "The assessing step did not answer, so this row was left out." };
  if (failed.includes(id)) return { kind: "dropped", why: "ours", retry: true, reason: "Gathering evidence for this row failed on our side, so it was left out." };
  return { kind: "dropped", why: "ours", reason: "Our agents found no passage they could quote word for word for this row, so it was left out, not charged to the team." };
}
/** True when a row was left out for a reason a later run can get past (a quota, a throttle, a failed read), so the entry is worth another try. */
export const isIncomplete = (d: Pick<Decision, "notExamined">): boolean => d.notExamined.some((n) => n.retry);
/** True when the decision left out a row because of our own limits (a failed check or a model that found nothing quotable). */
export const hasOurGaps = (d: Pick<Decision, "notExamined">): boolean => d.notExamined.some((n) => n.why === "ours");
/**
 * Of two decisions for the same unchanged entry, the one that examined more of the weight. A run cut short by our own limits (a search quota,
 * a model that answered badly) must never replace a complete one. Equal coverage keeps the newer.
 */
export const moreComplete = (newer: Pick<Decision, "share">, older: Pick<Decision, "share">): boolean => newer.share + 1e-9 >= older.share;
/** floor: the required repository is not linked or cannot be read by any visitor (the team's side). ours: our download failed. */
export function repoGate(access: RepoAccess): "read" | "floor" | "ours" {
  switch (access.status) {
    case "read": return "read";
    case "not_supplied": case "not_found_or_private": case "unsupported_url": return "floor";
    default: return "ours";
  }
}
/** The reason text old reports carry on a row floored only because the model found nothing. */
export const LEGACY_UNKNOWN_FLOOR = "Nothing in the submission shows this.";
export const REPO_ROWS = ["code-aws", "technical-depth"] as const;
/** A repository row: the repository gate first, then the judged result. */
export function repoRowOutcome(access: RepoAccess, result: CriterionResult | undefined, id: string, failed: readonly string[], assessorFailed: boolean): RowOutcome {
  const gate = repoGate(access);
  if (gate === "floor") {
    const why = access.status === "not_supplied" ? "No repository link was given." : access.status === "unsupported_url" ? "The repository link is not a readable GitHub address." : "The repository is private or does not exist, so no visitor can read the code.";
    return { kind: "floor", reason: why };
  }
  if (gate === "ours") return { kind: "dropped", why: "ours", retry: true, reason: `The repository could not be read on our side (${access.status.replace(/_/g, " ")}). Retry later.` };
  return judgedOutcome(result, id, failed, assessorFailed);
}
/**
 * PROPOSAL, not owner-agreed: how the working-deployment score is split between the site check's facts. Pass is full points, warn is
 * half, fail is 0. A fact that is unknown or absent leaves out both its points and its weight. Loads is the gate, not a component to omit.
 */
export const SITE_WEIGHTS = { loads: 3, content: 2, errors: 2, phone: 1, a11y: 1, links: 1 } as const;
/**
 * PROPOSAL, not owner-agreed (ReAmplify proposed 3): weight of "main flow works, backend included" inside the Working deployment row.
 * Kept out of SITE_WEIGHTS so that object still sums to 10. A flow fact that is unknown or absent leaves out both its points and this weight.
 */
export const FLOW_WEIGHT = 3;
/** An earlier failed check must be at least this long before the latest for a dead link to count as dead. */
export const SECOND_CHECK_GAP_MS = 60 * 60_000;
const NOT_CHECKED: RowOutcome = { kind: "dropped", why: "ours", reason: "The live app has not been checked yet." };
const runOf = (j: Job): ProbeRun | null => { const r = (j.result as { run?: ProbeRun } | null)?.run; return r ?? null; };
const finishedMs = (j: Job, r: ProbeRun): number => { const t = Date.parse(r.finishedAt); return Number.isFinite(t) ? t : Date.parse(j.updatedAt); };
const factOf = (r: ProbeRun, id: string): ProbeFact | undefined => r.facts?.find((f) => f.id === id);
/** Working deployment, from the site probe's history for the live URL (oldest first, as JobQueue.history returns it). */
export function siteOutcome(history: readonly Job[], liveUrl: string | null, _now: Date): RowOutcome {
  if (!liveUrl) return { kind: "floor", reason: "A deployed app is a required item and no link was given." };
  const done = history.filter((j) => j.status === "done").map((j) => ({ j, r: runOf(j) })).filter((x): x is { j: Job; r: ProbeRun } => x.r !== null)
    .sort((a, b) => finishedMs(a.j, a.r) - finishedMs(b.j, b.r));
  const latest = done[done.length - 1];
  if (!latest) return NOT_CHECKED;
  const { r } = latest;
  if (r.status === "unknown" || r.status === "failed") return { kind: "dropped", why: "ours", reason: `The live app check could not complete (${r.reason ?? r.status}).` };
  const loads = factOf(r, "loads");
  if (!loads || loads.status === "unknown") return { kind: "dropped", why: "ours", reason: "The live app check did not show whether the page loads." };
  const at = finishedMs(latest.j, r);
  /** An earlier finished run whose fact failed at least SECOND_CHECK_GAP_MS before the latest one (exactly 60 minutes counts). */
  const earlier = (id: string) => done.slice(0, -1).some((x) => factOf(x.r, id)?.status === "fail" && at - finishedMs(x.j, x.r) >= SECOND_CHECK_GAP_MS);
  if (loads.status === "fail") {
    return earlier("loads")
      ? { kind: "floor", reason: `The live app did not load in two checks at least 1 hour apart (${loads.value}).` }
      : { kind: "dropped", why: "ours", reason: "The live app failed to load once. A second check at least 1 hour later is needed before it counts against the entry." };
  }
  // Login wall with no way in for a scorer (the hackathon asks for a minimum viable app that works without login). Only a wall seen by the
  // tool evidence is a fail; the other parts were measured on a sign-in page, so one sighting drops the whole row, no retry flag.
  if (factOf(r, "wall")?.status === "fail") {
    return earlier("wall")
      ? { kind: "floor", reason: "The app shows a login wall with no way in for an AI scorer, seen in two checks at least 1 hour apart." }
      : { kind: "dropped", why: "ours", reason: "The app showed a login wall with no way in once. A second check at least 1 hour later is needed before it counts against the entry." };
  }
  let earned = 0, known = 0;
  const parts: string[] = [];
  for (const [id, w] of [...Object.entries(SITE_WEIGHTS), ["flow", FLOW_WEIGHT] as const]) {
    const f = factOf(r, id);
    if (!f || f.status === "unknown") continue;
    if (id === "flow" && f.status === "fail" && !earlier("flow")) {
      parts.push(`${f.label}: failed once, left out until a second check at least 1 hour later decides`);
      continue;
    }
    known += w;
    earned += f.status === "pass" ? w : f.status === "warn" ? w / 2 : 0;
    parts.push(`${f.label}: ${f.status}`);
  }
  const score = Math.round((10 * earned) / known * 10) / 10;
  return { kind: "scored", score, reason: `Live app checked: ${parts.join("; ")}.` };
}
/** The independent-confirmation row from the stored search record. */
export function searchOutcome(rec: SearchRecord): RowOutcome {
  const score = searchScore(rec);
  if (score === null) {
    return { kind: "dropped", why: "ours", retry: rec.status === "failed", reason: rec.status === "failed" ? `Our search for outside confirmation did not run${rec.warnings[0] ? `: ${rec.warnings[0]}` : "."}` : "Our search found no outside page about this problem, so the row was left out." };
  }
  return { kind: "scored", score, reason: `${rec.supportingGroups} independent site(s) support the problem and ${rec.contradictingGroups} contradict it.` };
}
export const VIDEO_PAUSED: RowOutcome = { kind: "dropped", why: "paused", reason: "Paused for every entry for now." };
/** Builds the eight rows and decides. Null when the report predates lab-4 and holds no row outcomes. */
export function composeLabDecision(report: Pick<LabReport, "rows">, submission: { liveUrl: string | null }, probeHistory: readonly Job[], now: Date, opts?: { floor?: number; minShare?: number }): Decision | null {
  const rows = report.rows;
  if (!rows) return null;
  // Reports written before 2026-12-30 floored a judged row when the model found nothing quotable. That was our gap, so it is read as one,
  // and worth one more try with the better evidence step.
  const judgedNow: Record<string, RowOutcome> = Object.fromEntries(Object.entries(rows.judged).map(([k, o]) => [k, o.kind === "floor" && o.reason === LEGACY_UNKNOWN_FLOOR ? { kind: "dropped", why: "ours", retry: true, reason: "Our agents found no passage they could quote word for word for this row, so it was left out, not charged to the team." } as RowOutcome : o]));
  const results: RowResult[] = labRows().map(({ source, ...def }) => {
    const outcome: RowOutcome =
      source === "judge" ? judgedNow[def.id] ?? { kind: "dropped", why: "ours", reason: "This row produced no result, so it was left out." }
      : source === "site" ? siteOutcome(probeHistory, firstWebLink(submission.liveUrl), now)
      : source === "search" ? searchOutcome(rows.search)
      : VIDEO_PAUSED;
    return { ...def, outcome };
  });
  return decide(results, opts);
}
