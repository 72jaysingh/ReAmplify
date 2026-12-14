import { describe, expect, it } from "vitest";
import {
  ZECODE_PROBLEM_DISCOVERY_RUBRIC,
  independenceGroup,
  registrableDomain,
  sourceCategory,
  EvidenceSchema,
  CriterionAssessmentSchema,
  RubricEvaluationError,
  STAGE_PRESETS,
  assessArtifacts,
  canonicalJson,
  checkTechCompliance,
  composeRecommendation,
  computeTechLevel,
  evaluateRubric,
  filterEvidenceForStage,
  isFinal,
  nextRubricVersion,
  openAppeal,
  openDecisionRecord,
  parseRubric,
  recordHumanDecision,
  rubricHash,
  sha256Hex,
  type Evidence,
  type StageConfig,
} from "./index.js";

// The engine tests below use the plain shape of the shipped rubric (criteria and weights, no corroboration rules), so each test controls exactly one behaviour.
// The rules the shipped rubric adds on top are tested on their own further down.
const RUBRIC = parseRubric({ ...ZECODE_PROBLEM_DISCOVERY_RUBRIC, version: 1, criteria: ZECODE_PROBLEM_DISCOVERY_RUBRIC.criteria.map(({ requiresShowing: _r, minIndependentSources: _m, ...c }) => c) });
const HASH = await sha256Hex("fixture");

function doc(id: string, over: Partial<Evidence> = {}): Evidence {
  return EvidenceSchema.parse({
    id,
    claim: `claim ${id}`,
    quote: `quote ${id}`,
    kind: "documented_observation",
    origin: "source",
    stance: "supports",
    provenance: [
      { sourceId: "s1", sourceName: "Fixture", accessMethod: "user-import", retrievedAt: "2026-12-01T00:00:00Z", contentHash: HASH },
    ],
    ...over,
  });
}

function hyp(id: string): Evidence {
  return EvidenceSchema.parse({
    id,
    claim: `simulated ${id}`,
    kind: "hypothesis",
    origin: "simulation",
    stance: "supports",
    provenance: [],
  });
}

const scored = (criterionId: string, score: number, evidenceIds: string[]) => ({
  status: "scored" as const,
  criterionId,
  score,
  evidenceIds,
  rationale: "because the cited evidence says so",
});

describe("hashing", () => {
  it("canonicalJson ignores key order and drops undefined", () => {
    expect(canonicalJson({ b: 1, a: [2, { d: 1, c: undefined }] })).toBe('{"a":[2,{"d":1}],"b":1}');
  });
  it("sha256 matches a known vector", async () => {
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("evidence rules", () => {
  it("rejects a documented observation without a quote or provenance", () => {
    const base = { id: "e", claim: "c", kind: "documented_observation", origin: "source", stance: "supports" };
    expect(EvidenceSchema.safeParse({ ...base, provenance: [] }).success).toBe(false);
    expect(EvidenceSchema.safeParse({ ...base, provenance: [{ sourceId: "s", sourceName: "n", accessMethod: "user-import", retrievedAt: "x", contentHash: HASH }] }).success).toBe(false);
  });
  it("rejects a simulated interview posing as a documented observation", () => {
    const r = EvidenceSchema.safeParse({
      id: "e", claim: "c", quote: "q", kind: "documented_observation", origin: "simulation", stance: "supports",
      provenance: [{ sourceId: "s", sourceName: "n", accessMethod: "user-import", retrievedAt: "x", contentHash: HASH }],
    });
    expect(r.success).toBe(false);
  });
  it("rejects a hypothesis that claims origin 'source'", () => {
    expect(EvidenceSchema.safeParse({ id: "e", claim: "c", kind: "hypothesis", origin: "source", stance: "supports", provenance: [] }).success).toBe(false);
  });
  it("defaults the license note to 'unknown'", () => {
    expect(doc("e1").provenance[0]?.licenseNote).toBe("unknown");
  });
});

describe("assessment rules", () => {
  it("refuses a score on an unknown criterion", () => {
    const r = CriterionAssessmentSchema.safeParse({ status: "unknown", criterionId: "x", reason: "none", score: 7 });
    expect(r.success).toBe(false);
  });
  it("refuses a scored assessment with no evidence", () => {
    expect(CriterionAssessmentSchema.safeParse({ status: "scored", criterionId: "x", score: 5, evidenceIds: [], rationale: "r" }).success).toBe(false);
  });
});

describe("rubric", () => {
  it("the proposal rubric is valid and its weights sum to 100", () => {
    expect(RUBRIC.criteria.reduce((s, c) => s + c.weight, 0)).toBe(100);
    expect(RUBRIC.officialCriteria).toBe(false);
  });
  it("rejects weights that do not sum to totalWeight", () => {
    expect(() => parseRubric({ ...RUBRIC, criteria: RUBRIC.criteria.slice(1) })).toThrow(/weights sum/);
  });
  it("rejects a rule that points to a missing criterion", () => {
    expect(() =>
      parseRubric({ ...RUBRIC, mandatoryRejectionRules: [{ id: "r", criterionId: "nope", belowScore: 3, description: "d" }] }),
    ).toThrow(/unknown criterion/);
  });
  it("new versions get a new hash and the old rubric is untouched", async () => {
    const before = await rubricHash(RUBRIC);
    const v2 = nextRubricVersion(RUBRIC, { thresholds: { qualify: 75, reject: 40, minCoverage: 0.7 } });
    expect(v2.version).toBe(2);
    expect(RUBRIC.version).toBe(1);
    expect(await rubricHash(RUBRIC)).toBe(before);
    expect(await rubricHash(v2)).not.toBe(before);
  });
});

describe("evaluateRubric: unknown stays unknown", () => {
  it("with no assessments, nothing is scored and the verdict cannot be Qualified or Rejected", async () => {
    const r = await evaluateRubric(RUBRIC, [], []);
    expect(r.lowerBound).toBe(0);
    expect(r.upperBound).toBe(100);
    expect(r.coverage).toBe(0);
    expect(r.verdict).toBe("Requires further investigation");
    expect(r.criteria.every((c) => c.status === "unknown" && c.score === undefined && c.points === undefined)).toBe(true);
    expect(r.reconsider.filter((x) => x.type === "resolve_unknown")).toHaveLength(7);
  });

  it("many unknowns never cause a rejection", async () => {
    const e = doc("e1");
    const r = await evaluateRubric(RUBRIC, [scored("global-applicability", 0, ["e1"])], [e]);
    expect(r.verdict).toBe("Requires further investigation");
    expect(r.upperBound).toBe(95);
  });

  it("a hypothesis cannot back a score: it is downgraded to unknown with a warning", async () => {
    const r = await evaluateRubric(RUBRIC, [scored("problem-severity", 10, ["h1"])], [hyp("h1")]);
    const c = r.criteria.find((x) => x.criterionId === "problem-severity");
    expect(c?.status).toBe("unknown");
    expect(c?.downgraded).toBe(true);
    expect(r.lowerBound).toBe(0);
    expect(r.warnings.join(" ")).toMatch(/Hypotheses are not evidence/);
  });

  it("a hypothesis next to a documented observation is allowed but only the observation counts", async () => {
    const r = await evaluateRubric(RUBRIC, [scored("problem-severity", 10, ["h1", "e1"])], [hyp("h1"), doc("e1")]);
    expect(r.criteria.find((x) => x.criterionId === "problem-severity")?.status).toBe("scored");
    expect(r.lowerBound).toBe(20);
  });

  it("citing evidence that does not exist is an error", async () => {
    await expect(evaluateRubric(RUBRIC, [scored("problem-severity", 5, ["ghost"])], [])).rejects.toThrow(RubricEvaluationError);
  });

  it("two assessments for one criterion is an error", async () => {
    const e = doc("e1");
    await expect(
      evaluateRubric(RUBRIC, [scored("problem-severity", 5, ["e1"]), scored("problem-severity", 6, ["e1"])], [e]),
    ).rejects.toThrow(/More than one/);
  });
});

describe("evaluateRubric: verdicts", () => {
  const all = RUBRIC.criteria.map((c) => c.id);
  const ev = [doc("e1")];

  it("Qualified needs the LOWER bound to reach the threshold", async () => {
    const r = await evaluateRubric(RUBRIC, all.map((id) => scored(id, 9, ["e1"])), ev);
    expect(r.lowerBound).toBeCloseTo(90);
    expect(r.verdict).toBe("Qualified");
    expect(r.coverage).toBe(1);
    expect(r.reconsider.some((x) => x.type === "contradicting_evidence")).toBe(true);
  });

  it("good scores on part of the rubric are not enough: unknowns keep it open", async () => {
    const r = await evaluateRubric(RUBRIC, ["problem-severity", "software-solvability"].map((id) => scored(id, 10, ["e1"])), ev);
    expect(r.lowerBound).toBe(45);
    expect(r.upperBound).toBe(100);
    expect(r.verdict).toBe("Requires further investigation");
  });

  it("Rejected when even the upper bound is below the reject threshold", async () => {
    // Score everything except global-applicability (5) at 0. Upper bound = 5, below reject 40.
    const r = await evaluateRubric(
      RUBRIC,
      all.filter((id) => id !== "global-applicability").map((id) => scored(id, 0, ["e1"])),
      ev,
    );
    expect(r.upperBound).toBe(5);
    expect(r.verdict).toBe("Rejected");
  });

  it("a mandatory rule fires only on a scored criterion", async () => {
    const rubric = parseRubric({
      ...RUBRIC,
      mandatoryRejectionRules: [{ id: "needs-software", criterionId: "software-solvability", belowScore: 4, description: "Must be solvable with software" }],
    });
    const fired = await evaluateRubric(rubric, [scored("software-solvability", 2, ["e1"])], ev);
    expect(fired.verdict).toBe("Rejected");
    expect(fired.triggeredRules[0]?.ruleId).toBe("needs-software");

    const unknown = await evaluateRubric(rubric, [], ev);
    expect(unknown.triggeredRules).toHaveLength(0);
    expect(unknown.verdict).toBe("Requires further investigation");
  });

  it("an unknown criterion that carries a mandatory rule blocks Qualified", async () => {
    const rubric = parseRubric({
      ...RUBRIC,
      thresholds: { qualify: 60, reject: 40, minCoverage: 0.5 },
      mandatoryRejectionRules: [{ id: "needs-software", criterionId: "software-solvability", belowScore: 4, description: "d" }],
    });
    const others = all.filter((id) => id !== "software-solvability").map((id) => scored(id, 10, ["e1"]));
    const r = await evaluateRubric(rubric, others, ev);
    expect(r.lowerBound).toBe(75);
    expect(r.verdict).toBe("Requires further investigation");
    expect(r.reasoning.join(" ")).toMatch(/mandatory rejection rule/);
  });

  it("a criterion that needs independent evidence cannot be scored from the submission's own statements", async () => {
    const rubric = parseRubric({
      ...RUBRIC,
      criteria: RUBRIC.criteria.map((c) => (c.id === "unmet-market-need" ? { ...c, requiresIndependentEvidence: true } : c)),
    });
    const own = doc("own", { selfReported: true });
    const outside = doc("outside");
    const selfOnly = await evaluateRubric(rubric, [scored("unmet-market-need", 9, ["own"])], [own]);
    const c1 = selfOnly.criteria.find((x) => x.criterionId === "unmet-market-need");
    expect(c1?.status).toBe("unknown");
    expect(c1?.downgraded).toBe(true);
    expect(selfOnly.warnings.join(" ")).toMatch(/independent evidence/);
    const mixed = await evaluateRubric(rubric, [scored("unmet-market-need", 9, ["own", "outside"])], [own, outside]);
    expect(mixed.criteria.find((x) => x.criterionId === "unmet-market-need")?.status).toBe("scored");
    // A criterion that does not require independence can still use self-reported evidence.
    const free = await evaluateRubric(rubric, [scored("problem-severity", 5, ["own"])], [own]);
    expect(free.criteria.find((x) => x.criterionId === "problem-severity")?.status).toBe("scored");
  });

  it("the result records the exact rubric version and hash", async () => {
    const r = await evaluateRubric(RUBRIC, [], []);
    expect(r.rubricHash).toBe(await rubricHash(RUBRIC));
    expect(r.rubricVersion).toBe(1);
  });
});

function stageConfig(stage: keyof typeof STAGE_PRESETS, over: Partial<StageConfig> = {}): StageConfig {
  const p = STAGE_PRESETS[stage];
  return {
    id: "r1",
    roundName: "Round",
    stage,
    requiredArtifacts: p.required,
    permittedArtifacts: p.permitted,
    videoSubstitutesDeployment: false,
    mandatoryTechnologies: [],
    evidenceStandard: "",
    rubric: RUBRIC,
    ...over,
  };
}

describe("stage-aware evaluation", () => {
  it("problem-only round: no repo, no deployment and no video is never a gap", () => {
    const out = assessArtifacts(stageConfig("problem-only"), { present: ["problem_statement"] });
    expect(out.some((a) => a.eligibilityGap)).toBe(false);
    expect(out.find((a) => a.artifact === "github_repository")?.findingStatus).toBe("not_applicable");
    expect(out.find((a) => a.artifact === "deployed_application_url")?.outcome).toBe("not_applicable_absent");
  });

  it("a missing required artifact is a gap for human review, never a score change", () => {
    const out = assessArtifacts(stageConfig("prototype-submission"), { present: ["problem_statement", "proposed_solution"] });
    const gaps = out.filter((a) => a.eligibilityGap).map((a) => a.artifact);
    expect(gaps).toEqual(["github_repository"]);
    expect(out.find((a) => a.artifact === "github_repository")?.findingStatus).toBe("unverified");
  });

  it("an unrequested deployment is not penalised when absent", () => {
    const out = assessArtifacts(stageConfig("prototype-submission"), {
      present: ["problem_statement", "proposed_solution", "github_repository"],
    });
    expect(out.find((a) => a.artifact === "deployed_application_url")?.eligibilityGap).toBe(false);
    expect(out.find((a) => a.artifact === "deployed_application_url")?.outcome).toBe("permitted_absent");
  });

  it("a demo video can stand in for a required deployment when the organiser allows it", () => {
    const cfg = stageConfig("prototype-submission", {
      requiredArtifacts: ["problem_statement", "deployed_application_url"],
      videoSubstitutesDeployment: true,
    });
    const out = assessArtifacts(cfg, { present: ["problem_statement", "demo_video"] });
    const dep = out.find((a) => a.artifact === "deployed_application_url");
    expect(dep?.eligibilityGap).toBe(false);
    expect(dep?.outcome).toBe("required_satisfied_by_substitute");
    expect(dep?.findingStatus).toBe("partially_verified");
  });

  it("without the substitution rule the same submission has a gap", () => {
    const cfg = stageConfig("prototype-submission", { requiredArtifacts: ["problem_statement", "deployed_application_url"] });
    const out = assessArtifacts(cfg, { present: ["problem_statement", "demo_video"] });
    expect(out.find((a) => a.artifact === "deployed_application_url")?.eligibilityGap).toBe(true);
  });

  it("an artifact outside the round is ignored, and its evidence is excluded from scoring", () => {
    const cfg = stageConfig("problem-only");
    const out = assessArtifacts(cfg, { present: ["problem_statement", "github_repository"] });
    expect(out.find((a) => a.artifact === "github_repository")?.outcome).toBe("ignored_not_permitted");
    const { used, excluded } = filterEvidenceForStage(cfg, [doc("a", { artifactType: "problem_statement" }), doc("b", { artifactType: "github_repository" })]);
    expect(used.map((e) => e.id)).toEqual(["a"]);
    expect(excluded.map((e) => e.id)).toEqual(["b"]);
  });
});

describe("sponsor technology levels", () => {
  it("declaration alone is level 1 and dependency presence alone does not exceed 1", () => {
    expect(computeTechLevel([{ type: "participant_declaration", detail: "we use it" }]).level).toBe(1);
    expect(computeTechLevel([{ type: "dependency_presence", detail: "in package.json" }]).level).toBe(1);
    expect(computeTechLevel([]).level).toBe(0);
  });
  it("code integration is level 2, runtime evidence is level 3", () => {
    expect(computeTechLevel([{ type: "code_integration", detail: "calls API" }]).level).toBe(2);
    expect(computeTechLevel([{ type: "authorized_runtime_record", detail: "invocation log" }]).level).toBe(3);
  });
  it("material contribution without operational evidence is ignored with a warning", () => {
    const r = computeTechLevel([{ type: "code_integration", detail: "x" }, { type: "material_contribution_assessment", detail: "core" }]);
    expect(r.level).toBe(2);
    expect(r.warnings.join(" ")).toMatch(/needs level 3/);
    expect(computeTechLevel([{ type: "observed_operation", detail: "run" }, { type: "material_contribution_assessment", detail: "core" }]).level).toBe(4);
  });
  it("an outage is retried, not penalised", () => {
    const f = checkTechCompliance({ technology: "Bedrock", minimumLevel: 3, effect: "eligibility" }, [{ type: "service_outage", detail: "timeout" }]);
    expect(f.status).toBe("unverified");
    expect(f.requiresHumanReview).toBe(false);
    const after = checkTechCompliance({ technology: "Bedrock", minimumLevel: 3, effect: "eligibility" }, [{ type: "service_outage", detail: "timeout" }], { retriesExhausted: true });
    expect(after.status).toBe("unverified");
    expect(after.requiresHumanReview).toBe(true);
  });
  it("non-compliance needs positive evidence of absence", () => {
    const req = { technology: "Amplify", minimumLevel: 2 as const, effect: "both" as const };
    expect(checkTechCompliance(req, []).status).toBe("unverified");
    expect(checkTechCompliance(req, [{ type: "verified_absence", detail: "sponsor check" }]).status).toBe("confirmed_noncompliant");
    expect(checkTechCompliance(req, [{ type: "participant_declaration", detail: "d" }]).status).toBe("partially_verified");
    expect(checkTechCompliance(req, [{ type: "code_integration", detail: "c" }]).status).toBe("verified");
  });
});

describe("recommendations and human decisions", () => {
  const qualified = async () => evaluateRubric(RUBRIC, RUBRIC.criteria.map((c) => scored(c.id, 9, ["e1"])), [doc("e1")]);

  it("a clean submission is advanced, but still needs a human", async () => {
    const rec = composeRecommendation({ artifacts: [], rubric: await qualified(), technology: [], implementation: [] });
    expect(rec.recommendation).toBe("advance");
    expect(rec.humanDecisionRequired).toBe(true);
  });

  it("a missing required artifact holds for review and never declines", async () => {
    const artifacts = assessArtifacts(stageConfig("prototype-submission"), { present: ["problem_statement", "proposed_solution"] });
    const rec = composeRecommendation({ artifacts, rubric: await qualified(), technology: [], implementation: [] });
    expect(rec.recommendation).toBe("hold_for_review");
    expect(rec.reviewFlags.join(" ")).toMatch(/github_repository/);
  });

  it("an unverified required technology holds, a confirmed absence recommends decline", async () => {
    const req = { technology: "Amplify", minimumLevel: 2 as const, effect: "eligibility" as const };
    const hold = composeRecommendation({ artifacts: [], rubric: await qualified(), technology: [checkTechCompliance(req, [])], implementation: [] });
    expect(hold.recommendation).toBe("hold_for_review");
    const decline = composeRecommendation({
      artifacts: [], rubric: await qualified(),
      technology: [checkTechCompliance(req, [{ type: "verified_absence", detail: "check" }])], implementation: [],
    });
    expect(decline.recommendation).toBe("recommend_decline");
  });

  it("a recommendation is never final until a named human records a reason", async () => {
    const rubric = await qualified();
    const rec = composeRecommendation({ artifacts: [], rubric, technology: [], implementation: [] });
    let record = openDecisionRecord("d1", "sub1", rubric, rec);
    expect(isFinal(record)).toBe(false);
    expect(() => recordHumanDecision(record, { decidedBy: " ", decision: "advance", reason: "ok", decidedAt: "t" })).toThrow(/named/);
    expect(() => recordHumanDecision(record, { decidedBy: "Asha", decision: "advance", reason: "", decidedAt: "t" })).toThrow(/reason/);
    record = recordHumanDecision(record, { decidedBy: "Asha", decision: "decline", reason: "Repo is a stub", decidedAt: "t" });
    expect(isFinal(record)).toBe(true);
    expect(record.overridden).toBe(true);
    expect(record.rubricHash).toBe(rubric.rubricHash);
  });

  it("appeals need grounds", async () => {
    const rubric = await qualified();
    const record = openDecisionRecord("d1", "sub1", rubric, composeRecommendation({ artifacts: [], rubric, technology: [], implementation: [] }));
    expect(() => openAppeal(record, { id: "a1", openedBy: "x", openedAt: "t", grounds: " " })).toThrow(/grounds/);
    expect(openAppeal(record, { id: "a1", openedBy: "x", openedAt: "t", grounds: "Scored on wrong round" }).appeals).toHaveLength(1);
  });
});

describe("source independence and what evidence shows", () => {
  const web = (id: string, url: string, over: Partial<Evidence> = {}) => doc(id, { provenance: [{ sourceId: "web:" + id, sourceName: "page", sourceUrl: url, accessMethod: "public-fetch", retrievedAt: "2026-12-14T00:00:00Z", contentHash: HASH, licenseNote: "unknown" }], ...over });
  it("groups evidence by site, including subdomains and two-part country domains", () => {
    expect(registrableDomain("www.plutio.com")).toBe("plutio.com");
    expect(registrableDomain("blog.shop.example.co.uk")).toBe("example.co.uk");
    expect(independenceGroup(web("a", "https://www.plutio.com/x"))).toBe(independenceGroup(web("b", "https://help.plutio.com/y")));
    expect(independenceGroup(web("a", "https://a.example/x"))).not.toBe(independenceGroup(web("b", "https://b.example/y")));
  });
  it("labels the kind of site without scoring it", () => {
    expect(sourceCategory(web("a", "https://www.census.gov/x"))).toBe("institutional");
    expect(sourceCategory(web("a", "https://arxiv.org/abs/1"))).toBe("research");
    expect(sourceCategory(web("a", "https://news.ycombinator.com/item?id=1"))).toBe("community");
    expect(sourceCategory(web("a", "https://vendor.example/blog"))).toBe("other-web");
    expect(sourceCategory(doc("a"))).toBe("not-a-web-source");
  });
  const need = parseRubric({ id: "need", name: "Need", version: 1, totalWeight: 10, criteria: [{ id: "unmet-market-need", name: "Unmet market need", weight: 10, requiresShowing: ["existing_solutions_fall_short"], minIndependentSources: 2 }], thresholds: { qualify: 7, reject: 2, minCoverage: 0.5 }, mandatoryRejectionRules: [], officialCriteria: false });
  const scoreWith = (ids: string[]) => [{ status: "scored" as const, criterionId: "unmet-market-need", score: 8, evidenceIds: ids, rationale: "r" }];
  it("is Unknown when the evidence only shows that the problem exists, however much of it there is", async () => {
    const ev = [web("a", "https://a.example/1", { shows: "problem_exists" }), web("b", "https://b.example/1", { shows: "problem_exists" }), web("c", "https://c.example/1", { shows: "problem_exists" })];
    const r = await evaluateRubric(need, scoreWith(["a", "b", "c"]), ev);
    expect(r.criteria[0]?.status).toBe("unknown");
    expect(r.criteria[0]?.unknownReason).toMatch(/does not show that the need is unmet/);
  });
  it("is Unknown when every item comes from one site, and does not lower the score instead", async () => {
    const ev = [web("a", "https://www.vendor.example/1", { shows: "existing_solutions_fall_short" }), web("b", "https://help.vendor.example/2", { shows: "existing_solutions_fall_short" })];
    const r = await evaluateRubric(need, scoreWith(["a", "b"]), ev);
    expect(r.criteria[0]?.status).toBe("unknown");
    expect(r.criteria[0]?.unknownReason).toMatch(/1 independent source \(vendor\.example\)/);
    expect(r.criteria[0]?.points).toBeUndefined();
  });
  it("scores the full proposed value once two independent sites show the gap", async () => {
    const ev = [web("a", "https://a.example/1", { shows: "existing_solutions_fall_short" }), web("b", "https://b.example/1", { shows: "problem_exists" })];
    const r = await evaluateRubric(need, scoreWith(["a", "b"]), ev);
    expect(r.criteria[0]).toMatchObject({ status: "scored", score: 8, points: 8 });
  });
  it("does not count the submission's own statements as an independent source", async () => {
    const ev = [web("a", "https://a.example/1", { shows: "existing_solutions_fall_short" }), web("b", "https://b.example/1", { shows: "existing_solutions_fall_short", selfReported: true })];
    expect((await evaluateRubric(need, scoreWith(["a", "b"]), ev)).criteria[0]?.status).toBe("unknown");
  });
  it("the shipped rubric asks this of unmet market need, and is a new version", () => {
    const c = ZECODE_PROBLEM_DISCOVERY_RUBRIC.criteria.find((x) => x.id === "unmet-market-need");
    expect(c).toMatchObject({ requiresShowing: ["existing_solutions_fall_short"], minIndependentSources: 2 });
    expect(ZECODE_PROBLEM_DISCOVERY_RUBRIC.version).toBe(2);
  });
});
