import { CriterionAssessmentSchema, type CriterionAssessment } from "./assessment.js";
import { countsAsEvidence, independenceGroup, type Evidence } from "./evidence.js";
import { SCORE_MAX, rubricHash, validateRubric, type Rubric } from "./rubric.js";

export const VERDICTS = ["Qualified", "Rejected", "Requires further investigation"] as const;
export type Verdict = (typeof VERDICTS)[number];

export interface CriterionResult {
  criterionId: string;
  name: string;
  weight: number;
  status: "scored" | "unknown";
  /** Present only when status is "scored". */
  score?: number;
  /** Points contributed. Present only when status is "scored". */
  points?: number;
  evidenceIds: string[];
  rationale?: string;
  unknownReason?: string;
  neededEvidence?: string;
  /** True when a scored assessment was turned into unknown because no documented evidence backed it. */
  downgraded: boolean;
}

export interface TriggeredRule {
  ruleId: string;
  criterionId: string;
  description: string;
  score: number;
  belowScore: number;
  evidenceIds: string[];
}

export interface ReconsiderItem {
  type: "resolve_unknown" | "contradicting_evidence";
  criterionId: string;
  detail: string;
}

export interface RubricResult {
  rubricId: string;
  rubricVersion: number;
  rubricHash: string;
  verdict: Verdict;
  /** Points if every unknown criterion scored 0. */
  lowerBound: number;
  /** Points if every unknown criterion scored the maximum. */
  upperBound: number;
  totalWeight: number;
  /** The thresholds in force when this result was computed. */
  thresholds: { qualify: number; reject: number; minCoverage: number };
  /** Share of total weight backed by evidence, 0 to 1. */
  coverage: number;
  unknownWeight: number;
  criteria: CriterionResult[];
  triggeredRules: TriggeredRule[];
  reasoning: string[];
  reconsider: ReconsiderItem[];
  warnings: string[];
}

export class RubricEvaluationError extends Error {}

/**
 * Applies a rubric to assessments and evidence.
 *
 * Missing evidence is never converted to a number. The result carries a lower and an upper bound,
 * and the verdict only commits when the bounds allow it:
 * - Rejected: a mandatory rule fired on scored evidence, or even the upper bound is below the reject threshold.
 * - Qualified: the lower bound reaches the qualify threshold, coverage is sufficient, and no unknown criterion carries a mandatory rule.
 * - Otherwise: Requires further investigation.
 */
export async function evaluateRubric(
  rubric: Rubric,
  rawAssessments: unknown[],
  evidence: Evidence[],
): Promise<RubricResult> {
  const issues = validateRubric(rubric);
  if (issues.length > 0) {
    throw new RubricEvaluationError(`Invalid rubric: ${issues.map((i) => `${i.path}: ${i.message}`).join("; ")}`);
  }

  const assessments: CriterionAssessment[] = rawAssessments.map((a) => CriterionAssessmentSchema.parse(a));
  const byCriterion = new Map<string, CriterionAssessment>();
  const criterionIds = new Set(rubric.criteria.map((c) => c.id));
  for (const a of assessments) {
    if (!criterionIds.has(a.criterionId)) {
      throw new RubricEvaluationError(`Assessment for unknown criterion '${a.criterionId}'`);
    }
    if (byCriterion.has(a.criterionId)) {
      throw new RubricEvaluationError(`More than one assessment for criterion '${a.criterionId}'`);
    }
    byCriterion.set(a.criterionId, a);
  }

  const evidenceById = new Map(evidence.map((e) => [e.id, e]));
  const warnings: string[] = [];
  const criteria: CriterionResult[] = [];

  for (const c of rubric.criteria) {
    const a = byCriterion.get(c.id);
    if (!a) {
      criteria.push({
        criterionId: c.id,
        name: c.name,
        weight: c.weight,
        status: "unknown",
        evidenceIds: [],
        unknownReason: "Not assessed.",
        downgraded: false,
      });
      continue;
    }
    if (a.status === "unknown") {
      criteria.push({
        criterionId: c.id,
        name: c.name,
        weight: c.weight,
        status: "unknown",
        evidenceIds: a.evidenceIds,
        unknownReason: a.reason,
        ...(a.neededEvidence ? { neededEvidence: a.neededEvidence } : {}),
        downgraded: false,
      });
      continue;
    }

    const missing = a.evidenceIds.filter((id) => !evidenceById.has(id));
    if (missing.length > 0) {
      throw new RubricEvaluationError(`Assessment '${c.id}' cites unknown evidence: ${missing.join(", ")}`);
    }
    const cited = a.evidenceIds.map((id) => evidenceById.get(id) as Evidence);
    const documented = cited.filter(countsAsEvidence);
    if (documented.length === 0) {
      warnings.push(
        `Criterion '${c.id}' had a score but only hypotheses were cited. Treated as unknown. Hypotheses are not evidence.`,
      );
      criteria.push({
        criterionId: c.id,
        name: c.name,
        weight: c.weight,
        status: "unknown",
        evidenceIds: a.evidenceIds,
        unknownReason: "Only hypotheses were cited. No documented observation backs this criterion.",
        neededEvidence: "At least one documented observation from a source.",
        downgraded: true,
      });
      continue;
    }

    if (c.requiresIndependentEvidence && documented.every((e) => e.selfReported)) {
      warnings.push(`Criterion '${c.id}' needs independent evidence but only the submission's own statements were cited. Treated as unknown.`);
      criteria.push({
        criterionId: c.id,
        name: c.name,
        weight: c.weight,
        status: "unknown",
        evidenceIds: a.evidenceIds,
        unknownReason: "Only self-reported evidence (the submission's own statements) supports this criterion. It requires independent evidence.",
        neededEvidence: "At least one documented observation from a source outside the submission.",
        downgraded: true,
      });
      continue;
    }

    if (c.requiresShowing?.length) {
      const shown = new Set(documented.map((e) => e.shows).filter(Boolean));
      if (!c.requiresShowing.some((k) => shown.has(k))) {
        const need = c.requiresShowing.map((k) => (k === "existing_solutions_fall_short" ? "that existing solutions fall short" : k === "solution_would_help" ? "that a new solution would help" : "that the problem exists")).join(" or ");
        warnings.push(`Criterion '${c.id}' needs evidence ${need}, and none of the cited evidence shows that. Treated as unknown.`);
        criteria.push({ criterionId: c.id, name: c.name, weight: c.weight, status: "unknown", evidenceIds: a.evidenceIds, unknownReason: `The cited evidence does not show ${need}. Evidence that a problem exists or is common does not show that the need is unmet.`, neededEvidence: `A documented observation showing ${need}.`, downgraded: true });
        continue;
      }
    }
    if (c.minIndependentSources) {
      const groups = new Set(documented.filter((e) => !e.selfReported).map(independenceGroup));
      if (groups.size < c.minIndependentSources) {
        warnings.push(`Criterion '${c.id}' needs evidence from ${c.minIndependentSources} independent sources and the cited evidence comes from ${groups.size}. Treated as unknown.`);
        criteria.push({ criterionId: c.id, name: c.name, weight: c.weight, status: "unknown", evidenceIds: a.evidenceIds, unknownReason: `The cited evidence comes from ${groups.size} independent source${groups.size === 1 ? "" : "s"} (${[...groups].join(", ") || "none"}). The rubric needs ${c.minIndependentSources}, because repeated quotes from one site are not corroboration.`, neededEvidence: `Documented observations from at least ${c.minIndependentSources} different sites.`, downgraded: true });
        continue;
      }
    }
    criteria.push({
      criterionId: c.id,
      name: c.name,
      weight: c.weight,
      status: "scored",
      score: a.score,
      points: (c.weight * a.score) / SCORE_MAX,
      evidenceIds: a.evidenceIds,
      rationale: a.rationale,
      downgraded: false,
    });
  }

  const scored = criteria.filter((c) => c.status === "scored");
  const unknown = criteria.filter((c) => c.status === "unknown");
  const lowerBound = scored.reduce((s, c) => s + (c.points ?? 0), 0);
  const unknownWeight = unknown.reduce((s, c) => s + c.weight, 0);
  const upperBound = lowerBound + unknownWeight;
  const coverage = (rubric.totalWeight - unknownWeight) / rubric.totalWeight;

  const triggeredRules: TriggeredRule[] = [];
  for (const rule of rubric.mandatoryRejectionRules) {
    const r = scored.find((c) => c.criterionId === rule.criterionId);
    if (r && r.score !== undefined && r.score < rule.belowScore) {
      triggeredRules.push({
        ruleId: rule.id,
        criterionId: rule.criterionId,
        description: rule.description,
        score: r.score,
        belowScore: rule.belowScore,
        evidenceIds: r.evidenceIds,
      });
    }
  }
  const unknownWithRule = rubric.mandatoryRejectionRules.filter((rule) =>
    unknown.some((u) => u.criterionId === rule.criterionId),
  );

  const { qualify, reject, minCoverage } = rubric.thresholds;
  const reasoning: string[] = [];
  let verdict: Verdict;

  if (triggeredRules.length > 0) {
    verdict = "Rejected";
    for (const t of triggeredRules) {
      reasoning.push(`Mandatory rule '${t.ruleId}' fired: ${t.description} (score ${t.score} < ${t.belowScore}).`);
    }
  } else if (upperBound < reject) {
    verdict = "Rejected";
    reasoning.push(
      `Even if every unknown criterion scored the maximum, the total (${fmt(upperBound)}) stays below the reject threshold (${reject}).`,
    );
  } else if (lowerBound >= qualify && coverage >= minCoverage && unknownWithRule.length === 0) {
    verdict = "Qualified";
    reasoning.push(
      `Evidence-backed points (${fmt(lowerBound)}) reach the qualify threshold (${qualify}) with coverage ${fmt(coverage * 100)}%, even if every unknown criterion scored 0.`,
    );
  } else {
    verdict = "Requires further investigation";
    if (lowerBound < qualify) {
      reasoning.push(
        `Evidence-backed points (${fmt(lowerBound)}) are below the qualify threshold (${qualify}), and the unknown criteria could still change the outcome (upper bound ${fmt(upperBound)}).`,
      );
    }
    if (coverage < minCoverage) {
      reasoning.push(`Coverage ${fmt(coverage * 100)}% is below the required ${fmt(minCoverage * 100)}%.`);
    }
    if (unknownWithRule.length > 0) {
      reasoning.push(
        `A mandatory rejection rule applies to a criterion with no evidence yet: ${unknownWithRule.map((r) => r.id).join(", ")}.`,
      );
    }
  }

  const reconsider: ReconsiderItem[] = [];
  for (const u of [...unknown].sort((a, b) => b.weight - a.weight)) {
    reconsider.push({
      type: "resolve_unknown",
      criterionId: u.criterionId,
      detail: u.neededEvidence ?? `Evidence for '${u.name}' (weight ${u.weight}). Reason unknown: ${(u.unknownReason ?? "not assessed").replace(/[.\s]+$/, "")}.`,
    });
  }
  if (verdict === "Qualified") {
    const margin = lowerBound - qualify;
    for (const s of scored) {
      if ((s.points ?? 0) > margin) {
        reconsider.push({
          type: "contradicting_evidence",
          criterionId: s.criterionId,
          detail: `Evidence that lowers '${s.name}' by more than ${fmt(margin)} points would drop the total below the qualify threshold.`,
        });
      }
    }
  }
  for (const rule of rubric.mandatoryRejectionRules) {
    const s = scored.find((c) => c.criterionId === rule.criterionId);
    if (s && verdict !== "Rejected") {
      reconsider.push({
        type: "contradicting_evidence",
        criterionId: rule.criterionId,
        detail: `Evidence that lowers '${s.name}' below ${rule.belowScore} triggers rule '${rule.id}' and rejects the problem.`,
      });
    }
  }

  return {
    rubricId: rubric.id,
    rubricVersion: rubric.version,
    rubricHash: await rubricHash(rubric),
    verdict,
    lowerBound,
    upperBound,
    totalWeight: rubric.totalWeight,
    thresholds: { ...rubric.thresholds },
    coverage,
    unknownWeight,
    criteria,
    triggeredRules,
    reasoning,
    reconsider,
    warnings,
  };
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}
