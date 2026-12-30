import { describe, expect, it } from "vitest";
import type { CriterionResult } from "@reamplify/core";
import type { Job } from "@reamplify/probes/jobs";
import type { ProbeFact, ProbeRun } from "@reamplify/probes/run";
import { SITE_WEIGHTS, composeLabDecision, hasOurGaps, isIncomplete, judgedOutcome, LEGACY_UNKNOWN_FLOOR, moreComplete, repoGate, repoRowOutcome, searchOutcome, siteOutcome } from "./decision.js";
import type { SearchRecord } from "./search.js";
import { labRows } from "./competition.js";
import type { RowOutcome } from "./rows.js";
// Fixtures are MOCKS written for these tests: hand-built jobs and probe runs, no queue, no browser.
const NOW = new Date("2026-12-27T12:00:00Z");
const T0 = Date.parse("2026-12-27T08:00:00Z");
const at = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString();
const fact = (id: string, status: ProbeFact["status"]): ProbeFact => ({ id, label: id, value: `${id} ${status}`, status, evidenceIds: [] });
const job = (minutes: number, facts: ProbeFact[], o: { runStatus?: ProbeRun["status"]; jobStatus?: Job["status"]; noResult?: boolean } = {}): Job => ({
  id: `job_${minutes}`, kind: "site", dedupeKey: "https://app.example.com", input: {}, status: o.jobStatus ?? "done", attempts: 1, maxAttempts: 3, availableAt: at(minutes), leaseOwner: null, leaseUntil: null,
  result: o.noResult ? null : { run: { id: `run_${minutes}`, probe: "site", probeVersion: "site-2", subject: null, status: o.runStatus ?? "ok", coverage: {}, findings: [], facts, artifacts: [], metrics: {}, warnings: [], startedAt: at(minutes), finishedAt: at(minutes), modelsUsed: [] } },
  lastError: null, createdAt: at(minutes), updatedAt: at(minutes),
});
const cr = (over: Partial<CriterionResult>): CriterionResult => ({ criterionId: "x", name: "x", weight: 10, status: "scored", score: 6, evidenceIds: [], rationale: "Because.", downgraded: false, ...over });
const allPass = ["loads", "content", "errors", "phone", "a11y", "links"].map((id) => fact(id, "pass"));
const URL_ = "https://app.example.com";
describe("judgedOutcome", () => {
  it("scored stays scored with its rationale", () => {
    expect(judgedOutcome(cr({}), "x", [], false)).toEqual({ kind: "scored", score: 6, reason: "Because." });
  });
  it("unknown after a failed gather is dropped on our side", () => {
    expect(judgedOutcome(cr({ status: "unknown" }), "x", ["x"], false)).toMatchObject({ kind: "dropped", why: "ours" });
  });
  it("unknown when the assessor failed is dropped on our side", () => {
    expect(judgedOutcome(cr({ status: "unknown" }), "x", [], true)).toMatchObject({ kind: "dropped", why: "ours" });
  });
  it("unknown with no failure is a floor: the submission shows nothing", () => {
    expect(judgedOutcome(cr({ status: "unknown" }), "x", ["other"], false)).toMatchObject({ kind: "dropped", why: "ours" });
  });
  it("a missing result is dropped on our side", () => {
    expect(judgedOutcome(undefined, "x", [], false)).toMatchObject({ kind: "dropped", why: "ours" });
  });
});
describe("repository gate", () => {
  it("maps access status to floor, ours or read", () => {
    const g = (status: Parameters<typeof repoGate>[0]["status"]) => repoGate({ status, detail: "" });
    expect([g("not_supplied"), g("not_found_or_private"), g("unsupported_url")]).toEqual(["floor", "floor", "floor"]);
    expect([g("too_large"), g("unreachable"), g("failed")]).toEqual(["ours", "ours", "ours"]);
    expect(g("read")).toBe("read");
  });
  it("a private or missing repository floors the code rows without asking the model's result", () => {
    for (const status of ["not_found_or_private", "not_supplied"] as const)
      for (const id of ["code-aws", "technical-depth"]) expect(repoRowOutcome({ status, detail: "" }, cr({ score: 9 }), id, [], false)).toMatchObject({ kind: "floor" });
  });
  it("a repository we failed to read drops the code rows, and a read one uses the judged result", () => {
    expect(repoRowOutcome({ status: "failed", detail: "" }, cr({ score: 9 }), "code-aws", [], false)).toMatchObject({ kind: "dropped", why: "ours" });
    expect(repoRowOutcome({ status: "read", detail: "" }, cr({ score: 9 }), "code-aws", [], false)).toMatchObject({ kind: "scored", score: 9 });
  });
});
describe("working deployment", () => {
  it("no live link is a floor: the item is required", () => {
    expect(siteOutcome([], null, NOW)).toMatchObject({ kind: "floor" });
  });
  it("a link not yet checked is dropped on our side", () => {
    expect(siteOutcome([], URL_, NOW)).toMatchObject({ kind: "dropped", why: "ours" });
    expect(siteOutcome([job(0, allPass, { jobStatus: "dead", noResult: true })], URL_, NOW)).toMatchObject({ kind: "dropped", why: "ours" });
  });
  it("a run whose status is unknown or failed is dropped on our side", () => {
    for (const runStatus of ["unknown", "failed"] as const) expect(siteOutcome([job(0, [], { runStatus })], URL_, NOW)).toMatchObject({ kind: "dropped", why: "ours" });
  });
  it("one failed load is dropped, not floored", () => {
    expect(siteOutcome([job(0, [fact("loads", "fail")])], URL_, NOW)).toMatchObject({ kind: "dropped", why: "ours" });
  });
  it("two failed loads 59 minutes apart are still dropped", () => {
    expect(siteOutcome([job(0, [fact("loads", "fail")]), job(59, [fact("loads", "fail")])], URL_, NOW)).toMatchObject({ kind: "dropped", why: "ours" });
  });
  it("two failed loads 61 minutes apart are a floor, and exactly 60 counts", () => {
    expect(siteOutcome([job(0, [fact("loads", "fail")]), job(61, [fact("loads", "fail")])], URL_, NOW)).toMatchObject({ kind: "floor" });
    expect(siteOutcome([job(0, [fact("loads", "fail")]), job(60, [fact("loads", "fail")])], URL_, NOW)).toMatchObject({ kind: "floor" });
  });
  it("an earlier failure followed by a passing check scores: the latest run decides", () => {
    expect(siteOutcome([job(0, [fact("loads", "fail")]), job(120, allPass)], URL_, NOW)).toMatchObject({ kind: "scored", score: 10 });
  });
  it("a failure after a pass with no earlier failure is dropped until a second check", () => {
    expect(siteOutcome([job(0, allPass), job(120, [fact("loads", "fail")])], URL_, NOW)).toMatchObject({ kind: "dropped", why: "ours" });
  });
  it("weights: pass is full, warn half, fail 0, and an unknown or absent fact leaves out points and weight (PROPOSED weights)", () => {
    expect(Object.values(SITE_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(10);
    // loads pass 3, content warn 1, errors fail 0, phone pass 1, a11y unknown (out), links absent (out): 5 of known 3+2+2+1 = 8
    const facts = [fact("loads", "pass"), fact("content", "warn"), fact("errors", "fail"), fact("phone", "pass"), fact("a11y", "unknown")];
    expect(siteOutcome([job(0, facts)], URL_, NOW)).toMatchObject({ kind: "scored", score: 6.3 });
    // only loads known and passing: full marks on what was measured
    expect(siteOutcome([job(0, [fact("loads", "pass")])], URL_, NOW)).toMatchObject({ kind: "scored", score: 10 });
    // facts outside the weights (speed, viewport) are ignored
    expect(siteOutcome([job(0, [fact("loads", "warn"), fact("speed", "fail"), fact("viewport", "fail")])], URL_, NOW)).toMatchObject({ kind: "scored", score: 5 });
  });
  it("an unknown loads fact is dropped, never a number", () => {
    expect(siteOutcome([job(0, [fact("loads", "unknown"), fact("content", "pass")])], URL_, NOW)).toMatchObject({ kind: "dropped", why: "ours" });
  });
});
describe("search row and video row", () => {
  const rec = (status: SearchRecord["status"], s: number, c: number): SearchRecord => ({ status, queries: [], sources: [], supportingGroups: s, contradictingGroups: c, injectionAttempts: [], warnings: ["a search failed"] });
  it("scores ok records and drops failed or empty ones on our side", () => {
    expect(searchOutcome(rec("ok", 2, 0))).toMatchObject({ kind: "scored", score: 10 });
    expect(searchOutcome(rec("ok", 1, 1))).toMatchObject({ kind: "scored", score: 0 });
    expect(searchOutcome(rec("failed", 0, 0))).toMatchObject({ kind: "dropped", why: "ours" });
    expect(searchOutcome(rec("none", 0, 0))).toMatchObject({ kind: "dropped", why: "ours" });
  });
});
describe("composeLabDecision", () => {
  const ok = (score: number): RowOutcome => ({ kind: "scored", score, reason: "r" });
  const search = (status: SearchRecord["status"], s = 2, c = 0): SearchRecord => ({ status, queries: [], sources: [], supportingGroups: s, contradictingGroups: c, injectionAttempts: [], warnings: [] });
  const report = (judged: Record<string, RowOutcome>, s: SearchRecord) => ({ rows: { judged, search: s, repoAccessStatus: "read" as const } });
  const full = { "problem-severity": ok(8), "solution-fit": ok(8), "code-aws": ok(8), "technical-depth": ok(8), presentation: ok(8) };
  it("returns null for a report made before lab-4", () => {
    expect(composeLabDecision({}, { liveUrl: URL_ }, [], NOW)).toBeNull();
  });
  it("normalises over the rows examined: the paused video is out of the denominator and the list", () => {
    const d = composeLabDecision(report(full, search("ok", 2)), { liveUrl: URL_ }, [job(0, allPass)], NOW)!;
    // judged 15x8+10x8+15x8+10x8+15x8 = 520/10; search 10x10/10 = 10; site 15x10/10 = 15: 77.. points 52+10+15 = 77 over 90
    expect(d).toMatchObject({ examinedWeight: 90, appliedWeight: 90, share: 1, ranked: true, notExamined: [], score: 86 });
    expect(d.rows).toHaveLength(8);
    expect(d.rows.find((r) => r.id === "demo-video")).toMatchObject({ kind: "dropped", why: "paused", points: null });
  });
  it("a private repository floors both code rows and the entry is still ranked", () => {
    const j = { ...full, "code-aws": { kind: "floor", reason: "private" } as RowOutcome, "technical-depth": { kind: "floor", reason: "private" } as RowOutcome };
    const d = composeLabDecision(report(j, search("ok", 2)), { liveUrl: URL_ }, [job(0, allPass)], NOW)!;
    expect(d.rows.filter((r) => r.kind === "floor").map((r) => [r.id, r.score])).toEqual([["code-aws", 2], ["technical-depth", 2]]);
    expect(d.ranked).toBe(true);
  });
  it("no live link floors the deployment row", () => {
    const d = composeLabDecision(report(full, search("ok", 2)), { liveUrl: null }, [], NOW)!;
    expect(d.rows.find((r) => r.id === "working-deployment")).toMatchObject({ kind: "floor", score: 2 });
  });
  it("is thin and unranked when under 70% of the applied weight was examined, but still shows a score", () => {
    const dropped: RowOutcome = { kind: "dropped", why: "ours", reason: "x" };
    const j = { "problem-severity": ok(8), "solution-fit": dropped, "code-aws": dropped, "technical-depth": dropped, presentation: dropped };
    // examined: problem-severity 15 only (search failed, site not checked): 15 of 90
    const d = composeLabDecision(report(j, search("failed", 0, 0)), { liveUrl: URL_ }, [], NOW)!;
    expect(d).toMatchObject({ examinedWeight: 15, appliedWeight: 90, ranked: false, score: 80 });
    expect(d.share).toBeLessThan(0.7);
    expect(d.notExamined.map((n) => n.id).sort()).toEqual(["code-aws", "independent-confirmation", "presentation", "solution-fit", "technical-depth", "working-deployment"]);
  });
  it("a missing judged row is dropped on our side, never a number", () => {
    const { presentation: _p, ...rest } = full;
    const d = composeLabDecision(report(rest, search("ok", 2)), { liveUrl: URL_ }, [job(0, allPass)], NOW)!;
    expect(d.rows.find((r) => r.id === "presentation")).toMatchObject({ kind: "dropped", score: null });
  });
});

describe("a model's silence is our gap, and a cut-short run never replaces a complete one", () => {
  it("an unknown row with no failed step is dropped as ours, never floored", () => {
    expect(judgedOutcome(cr({ status: "unknown" }), "x", [], false)).toMatchObject({ kind: "dropped", why: "ours" });
  });
  it("moreComplete compares the share of the weight examined", () => {
    expect(moreComplete({ share: 0.83 }, { share: 0.56 })).toBe(true);
    expect(moreComplete({ share: 0.56 }, { share: 0.83 })).toBe(false);
    expect(moreComplete({ share: 0.83 }, { share: 0.83 })).toBe(true);
  });
  it("hasOurGaps is true only when a row was left out because of our side", () => {
    expect(hasOurGaps({ notExamined: [{ id: "a", label: "A", why: "ours", reason: "", retry: false }] })).toBe(true);
    expect(hasOurGaps({ notExamined: [{ id: "a", label: "A", why: "not_provided", reason: "", retry: false }] })).toBe(false);
    expect(hasOurGaps({ notExamined: [] })).toBe(false);
  });
});
describe("incomplete runs and old reports", () => {
  it("isIncomplete is true only for a row our own limit left out and a later run can get past", () => {
    expect(isIncomplete({ notExamined: [{ id: "a", label: "A", why: "ours", reason: "", retry: true }] })).toBe(true);
    expect(isIncomplete({ notExamined: [{ id: "a", label: "A", why: "ours", reason: "", retry: false }] })).toBe(false);
  });
  it("a failed search or an unreadable repository is worth another try; no outside page found is not", () => {
    expect(searchOutcome({ status: "failed", queries: [], sources: [], supportingGroups: 0, contradictingGroups: 0, injectionAttempts: [], warnings: ["limit"] })).toMatchObject({ kind: "dropped", retry: true });
    expect(searchOutcome({ status: "none", queries: ["q"], sources: [], supportingGroups: 0, contradictingGroups: 0, injectionAttempts: [], warnings: [] })).toMatchObject({ kind: "dropped", retry: false });
    expect(repoRowOutcome({ status: "unreachable", detail: "" }, undefined, "code-aws", [], false)).toMatchObject({ kind: "dropped", retry: true });
    expect(judgedOutcome(cr({ status: "unknown" }), "x", ["x"], false)).toMatchObject({ retry: true });
  });
  it("an old report that floored a row only because the model found nothing is read as our gap", () => {
    const judged = Object.fromEntries(labRows().filter((r) => r.source === "judge").map((r) => [r.id, { kind: "scored", score: 7, reason: "ok" } as RowOutcome]));
    judged["solution-fit"] = { kind: "floor", reason: LEGACY_UNKNOWN_FLOOR };
    const d = composeLabDecision({ rows: { judged, search: { status: "ok", queries: [], sources: [], supportingGroups: 2, contradictingGroups: 0, injectionAttempts: [], warnings: [] }, repoAccessStatus: "read" } } as never, { liveUrl: null }, [], NOW)!;
    expect(d.rows.find((r) => r.id === "solution-fit")).toMatchObject({ kind: "dropped" });
    expect(d.notExamined.find((n) => n.id === "solution-fit")).toMatchObject({ why: "ours", retry: true });
  });
});